import { closeSync, openSync, readFileSync, readSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import type { Actor, DoneSkillEvent, Lint, LintState, Outcome, PendingCall, Ports, ToolCallEvent } from '../../engine'
import { absolute, readOnly, slash } from '../process/calls'
import { nodePorts, type Hook } from '../process/ports'
import { answerOnce, underLock } from '../process/turn'
import { lookForChanges } from '../process/watch'
import { encode, inject, parseInput, PASS, type EventName, type Got, type Inputs, type Replies, type ToolCall } from './wire'

const LOCK_WAIT_MS = 5000
const DEADLINE_MS = 100_000

export type Saved = {
  lint?: LintState
  pending: Record<string, PendingCall>
  reads?: Record<string, number>
  notes?: string
  skills?: { turn: string; names: string[] }
  files?: Record<string, number>
  outbox?: Record<string, string[]>
  replies?: Record<string, string>
  userStep?: number
  promptedStep?: number
  agents?: string[]
}

type Run = {
  readonly lint: Lint<Hook>
  readonly saved: Saved
  readonly hook: Hook
  readonly conversation: string
  readonly sub: boolean
  readonly actor: Actor
  readonly cwd: string
  readonly lastReply: string
}

type Handler<E extends EventName> = (i: Inputs[E], r: Run) => Promise<Replies[E]>

const on: { readonly [E in EventName]: Handler<E> } = {
  async SessionStart(_i, r) {
    if (!r.sub) await r.lint.sessionStarted()
    return PASS
  },
  async PreInvocation(i, r) {
    const notes: string[] = []
    if (!r.sub && r.saved.userStep !== undefined && r.saved.promptedStep !== r.saved.userStep) {
      r.saved.promptedStep = r.saved.userStep
      const prompt = String(i.lastUserInput ?? '')
      const said: string[] = []
      if (prompt.trim()) await r.lint.promptSubmit({ typed: prompt.replace(SKILL_HEAD, ' '), opensTurnNow: true }, async n => void said.push(...n), () => false)
      const system = (await r.lint.systemNotes()).map(n => n.text).join('\n\n')
      if (system && system !== r.saved.notes) notes.push(system)
      r.saved.notes = system
      notes.push(...said)
      for (const e of typedSkills(prompt)) {
        const preface = await skillStart(r.lint, r.saved, e)
        if (preface) notes.push(preface)
      }
    }
    const box = r.saved.outbox?.[r.conversation]
    if (box?.length) notes.push(...box)
    if (r.saved.outbox) delete r.saved.outbox[r.conversation]
    return inject(notes)
  },
  async PreToolUse(i, r) {
    const e = callOf(i.toolCall, r.cwd, r.actor)
    if (!e) return PASS
    const v = await r.lint.toolBefore(e)
    if (v.kind === 'deny') return { decision: 'deny', reason: v.reason }
    r.saved.pending[i.toolCall.id] = v.pending
    return PASS
  },
  async PostToolUse(i, r) {
    const p = r.saved.pending[i.toolCall.id]
    delete r.saved.pending[i.toolCall.id]
    const o = outcomeOf(i)
    const notes = !p ? [] : o === 'unfinished' ? (r.lint.toolAbandoned(p), []) : [...(await r.lint.toolAfter(p, o))]
    const skill = r.sub || i.error ? undefined : skillRead(i)
    const preface = skill && (await skillStart(r.lint, r.saved, skill))
    if (preface) notes.push(preface)
    if (notes.length) ((r.saved.outbox ??= {})[r.conversation] ??= []).push(...notes)
    return PASS
  },
  async Stop(i, r) {
    if (r.sub) {
      await r.lint.agentStopped({ agent: r.conversation, agentType: 'subagent', text: r.lastReply })
      forget(r.saved, r.conversation)
      return PASS
    }
    if (i.fullyIdle === false) return PASS
    reclaim(r.lint, r.saved, r.hook, true, p => !p.e.agent)
    for (const conversation of Object.keys(r.saved.outbox ?? {})) if (conversation !== r.conversation && !r.saved.agents?.includes(conversation)) forget(r.saved, conversation)
    if (i.terminationReason !== 'NO_TOOL_CALL') {
      await r.lint.turnCompleted({ answered: false })
      return PASS
    }
    const v = await r.lint.stopping({ text: r.lastReply })
    if (v.kind === 'hold') return { decision: 'continue', reason: v.reason }
    await r.lint.turnCompleted({ answered: true })
    return PASS
  },
}

function forget(saved: Saved, conversation: string): void {
  if (saved.outbox) delete saved.outbox[conversation]
  if (saved.replies) delete saved.replies[conversation]
  if (saved.agents) saved.agents = saved.agents.filter(a => a !== conversation)
}

async function prelude(got: Got, lint: Lint<Hook>, saved: Saved, hook: Hook): Promise<Run> {
  const conversation = got.input.conversationId
  const sub = (got.input.rootConversationId ?? conversation) !== conversation
  const actor: Actor = sub ? { agent: conversation } : {}
  if (sub && !saved.agents?.includes(conversation)) {
    ;(saved.agents ??= []).push(conversation)
    await lint.agentStarted({ agent: conversation, agentType: 'subagent' })
  }
  const lastReply = await follow(got.input.transcriptPath, lint, saved, conversation, actor)
  reclaim(lint, saved, hook, false)
  if (!sub) await lookForChanges(hook, lint, saved)
  await lint.wake()
  return { lint, saved, hook, conversation, sub, actor, cwd: hook.cwd, lastReply }
}

async function follow(path: string | undefined, lint: Lint<Hook>, saved: Saved, conversation: string, actor: Actor): Promise<string> {
  const replies = (saved.replies ??= {})
  if (!path) return replies[conversation] ?? ''
  let fd: number
  try {
    fd = openSync(path, 'r')
  } catch {
    return replies[conversation] ?? ''
  }
  let lines: string[]
  const reads = (saved.reads ??= {})
  try {
    const size = statSync(path).size
    const from = reads[path] !== undefined && reads[path] <= size ? reads[path] : 0
    const buf = Buffer.alloc(size - from)
    readSync(fd, buf, 0, buf.length, from)
    const end = buf.lastIndexOf(0x0a) + 1
    lines = buf.subarray(0, end).toString('utf8').split('\n')
    reads[path] = from + end
  } finally {
    closeSync(fd)
  }
  for (const line of lines) {
    if (!line) continue
    let step: any
    try {
      step = JSON.parse(line)
    } catch {
      continue
    }
    if (step?.type === 'USER_INPUT') {
      if (actor.agent || typeof step.step_index !== 'number' || step.step_index <= (saved.userStep ?? -1)) continue
      saved.userStep = step.step_index
      replies[conversation] = ''
      lint.turnStarted({})
    } else if (step?.type === 'PLANNER_RESPONSE') {
      lint.stepBegan(actor)
      const text = typeof step.content === 'string' ? step.content : ''
      if (!text.trim()) continue
      replies[conversation] = text
      lint.textStreamed({ ...actor, text })
      await lint.replyAppended({ ...actor, text, visible: text })
    }
  }
  return replies[conversation] ?? ''
}

function callOf(call: ToolCall, cwd: string, actor: Actor): ToolCallEvent | undefined {
  const text = (key: string) => (typeof call.args[key] === 'string' ? (call.args[key] as string) : '')
  if (call.name === 'write_file') return { ...actor, id: call.id, cwd, kind: 'edit', file: absolute(text('Path'), cwd), text: text('Content') }
  if (call.name === 'edit_file') return { ...actor, id: call.id, cwd, kind: 'edit', file: absolute(text('Path'), cwd), text: text('Replacement') }
  if (call.name === 'run_command')
    return { ...actor, id: call.id, cwd, kind: 'shell', shell: process.platform === 'win32' ? 'ps' : 'sh', command: text('CommandLine'), background: false }
  return undefined
}

function outcomeOf(i: Inputs['PostToolUse']): Outcome | 'unfinished' {
  const output = String(i.result ?? '')
  if (i.error) return { ran: true, isError: true, isReadOnly: false, output: `${i.error}\n${output}` }
  if (i.toolCall.name !== 'run_command') return { ran: true, isError: false, isReadOnly: i.toolCall.name === 'read_file', output }
  const code = /Command exited with code (-?\d+)/.exec(output)
  if (!code) return 'unfinished'
  const command = typeof i.toolCall.args.CommandLine === 'string' ? i.toolCall.args.CommandLine : ''
  return { ran: true, isError: code[1] !== '0', isReadOnly: readOnly(command), output }
}

const DONE: Record<string, DoneSkillEvent['skill']> = { wrap: 'wrap', review: 'review', lint: 'lint' }
const skillEvent = (name: string, args: string): DoneSkillEvent => ({ skill: DONE[name.replace(/^baransu:/, '')] ?? 'other', name, args })
const SKILL_HEAD = /^\s*\/([A-Za-z][\w-]*(?::[\w-]+)?)(?=\s|$)/
const SKILL_FILE = /[\\/]skills[\\/]([\w.-]+)[\\/]SKILL\.md\b/i

function typedSkills(text: string): DoneSkillEvent[] {
  const m = SKILL_HEAD.exec(text)
  return m ? [skillEvent(m[1], text.slice(m[0].length).split('\n')[0].trim())] : []
}

function skillRead(i: Inputs['PostToolUse']): DoneSkillEvent | undefined {
  const where = i.toolCall.name === 'read_file' ? i.toolCall.args.Path : i.toolCall.name === 'run_command' ? i.toolCall.args.CommandLine : undefined
  const m = typeof where === 'string' ? SKILL_FILE.exec(where) : null
  return m ? skillEvent(m[1], '') : undefined
}

async function skillStart(lint: Lint<Hook>, saved: Saved, e: DoneSkillEvent): Promise<string | undefined> {
  const key = e.name.replace(/^baransu:/, '')
  const turn = String(saved.userStep ?? '')
  if (saved.skills?.turn !== turn) saved.skills = { turn, names: [] }
  if (saved.skills.names.includes(key)) return undefined
  saved.skills.names.push(key)
  return (await lint.skillPrompt(e))?.text
}

function reclaim(lint: Lint<Hook>, saved: Saved, hook: Hook, all: boolean, only?: (p: PendingCall) => boolean): void {
  const steps = hook.saved?.steps ?? {}
  for (const [id, p] of Object.entries(saved.pending)) {
    if (only && !only(p)) continue
    if (!all && (steps[p.e.agent ?? 'main'] ?? 0) - p.at.step < 2) continue
    lint.toolAbandoned(p)
    delete saved.pending[id]
  }
}

function agyTrusts(root: string): boolean {
  let folders: Record<string, unknown>
  try {
    folders = JSON.parse(readFileSync(`${slash(homedir())}/.gemini/trustedFolders.json`, 'utf8'))
  } catch {
    return false
  }
  const want = slash(root).toLowerCase()
  const under = (dir: string) => want === dir || want.startsWith(`${dir}/`)
  let trusted = false
  for (const [path, level] of Object.entries(folders ?? {})) {
    const dir = slash(path).toLowerCase()
    if (level === 'DO_NOT_TRUST' && under(dir)) return false
    if (level === 'TRUST_FOLDER' && under(dir)) trusted = true
    if (level === 'TRUST_PARENT' && under(dir.slice(0, Math.max(dir.lastIndexOf('/'), 0)))) trusted = true
  }
  return trusted
}

function agyPorts(): Ports<Hook> {
  return nodePorts({ host: 'Antigravity', trusts: agyTrusts })
}

function dataDir(): string {
  return `${slash(process.env.PLUGIN_DATA || `${homedir()}/.gemini/baransu`)}/lint`
}

async function respond<E extends EventName>(event: E, input: Inputs[E], run: Run): Promise<string> {
  return encode(event, await on[event](input, run))
}

async function main(raw: string): Promise<void> {
  const got = parseInput(raw)
  if (!got) return answerOnce(encode('Stop', PASS))
  const root = got.input.rootConversationId ?? got.input.conversationId
  const hook: Hook = { cwd: slash(String(got.input.cwd ?? got.input.workspacePaths?.[0] ?? process.cwd())), pluginRoot: slash(process.env.PLUGIN_ROOT ?? '') }
  await underLock<Saved>({
    dataDir: dataDir(),
    session: root,
    lockWaitMs: LOCK_WAIT_MS,
    pruneFirst: got.event === 'SessionStart' && root === got.input.conversationId,
    writeFirst: got.event === 'PostToolUse',
    deadlineMs: DEADLINE_MS,
    hook,
    ports: agyPorts(),
    pass: encode(got.event, PASS),
    async respond(lint, saved) {
      return respond(got.event, got.input, await prelude(got, lint, saved, hook))
    },
  })
}

main(readFileSync(0, 'utf8')).catch(() => answerOnce('{}'))
