import { closeSync, openSync, readFileSync, readSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import type { Actor, DoneSkillEvent, Lint, Outcome, ToolCallEvent } from '../../engine'
import { absolute, readOnly, slash } from '../process/calls'
import { end, hold, releaseStale, settle, take, type Ledger, type Own } from '../process/conversations'
import { listening } from '../process/listen'
import type { Hook } from '../process/ports'
import { answerOnce, underLock } from '../process/turn'
import { lookForChanges } from '../process/watch'
import { agyPorts } from './ports'
import { encode, inject, parseInput, PASS, type EventName, type Got, type Inputs, type Replies, type ToolCall } from './wire'

const REGISTRATION_BESIDE_BUNDLE = '../hooks.json'

type WholeSession = {
  notes?: string
  skills?: { turn: string; names: string[] }
  files?: Record<string, number>
  userStep?: number
  promptedStep?: number
}

type PerConversation = Own & {
  outbox: string[]
  reply: string
  transcript?: { path: string; read: number }
}

export type Saved = Ledger<WholeSession, PerConversation>

type Run = {
  readonly lint: Lint<Hook>
  readonly saved: Saved
  readonly session: WholeSession
  readonly mine: PerConversation
  readonly conversation: string
  readonly sub: boolean
  readonly actor: Actor
  readonly cwd: string
}

type Handler<E extends EventName> = (i: Inputs[E], r: Run) => Promise<Replies[E]>

const on: { readonly [E in EventName]: Handler<E> } = {
  async SessionStart(_i, r) {
    if (!r.sub) await r.lint.sessionStarted()
    return PASS
  },
  async PreInvocation(i, r) {
    const notes: string[] = []
    const s = r.session
    if (!r.sub && s.userStep !== undefined && s.promptedStep !== s.userStep) {
      s.promptedStep = s.userStep
      const prompt = String(i.lastUserInput ?? '')
      const said: string[] = []
      if (prompt.trim()) await r.lint.promptSubmit({ typed: prompt.replace(SKILL_HEAD, ' '), opensTurnNow: true }, async n => void said.push(...n), () => false)
      const system = (await r.lint.systemNotes()).map(n => n.text).join('\n\n')
      if (system && system !== s.notes) notes.push(system)
      s.notes = system
      notes.push(...said)
      for (const e of typedSkills(prompt)) {
        const preface = await skillStart(r.lint, s, e)
        if (preface) notes.push(preface)
      }
    }
    notes.push(...r.mine.outbox.splice(0))
    return inject(notes)
  },
  async PreToolUse(i, r) {
    const e = callOf(i.toolCall, r.cwd, r.actor)
    if (!e) return PASS
    const v = await r.lint.toolBefore(e)
    if (v.kind === 'deny') return { decision: 'deny', reason: v.reason }
    hold(r.lint, r.mine, i.toolCall.id, [v.pending])
    return PASS
  },
  async PostToolUse(i, r) {
    const [p] = take(r.mine, i.toolCall.id)
    const o = outcomeOf(i)
    const notes = !p ? [] : o === 'unfinished' ? (r.lint.toolAbandoned(p), []) : [...(await r.lint.toolAfter(p, o))]
    const skill = r.sub || o === 'unfinished' || o.isError ? undefined : skillRead(i)
    const preface = skill && (await skillStart(r.lint, r.session, skill))
    if (preface) notes.push(preface)
    r.mine.outbox.push(...notes)
    return PASS
  },
  async Stop(i, r) {
    if (r.sub) {
      await endSubagent(r.lint, r.saved, r.conversation)
      return PASS
    }
    if (i.fullyIdle === false) return PASS
    for (const other of Object.keys(r.saved.conversations)) if (other !== r.conversation) await endSubagent(r.lint, r.saved, other)
    settle(r.lint, r.mine)
    if (i.terminationReason !== 'NO_TOOL_CALL') {
      await r.lint.turnCompleted({ answered: false })
      return PASS
    }
    const v = await r.lint.stopping({ text: r.mine.reply })
    if (v.kind === 'hold') return { decision: 'continue', reason: v.reason }
    await r.lint.turnCompleted({ answered: true })
    return PASS
  },
}

async function endSubagent(lint: Lint<Hook>, saved: Saved, conversation: string): Promise<void> {
  const mine = saved.conversations[conversation]
  if (!mine) return
  end(lint, saved, conversation)
  await lint.agentStopped({ agent: conversation, agentType: 'subagent', text: mine.reply })
}

function sizeOf(path: string): number {
  try {
    return statSync(path).size
  } catch {
    return 0
  }
}

function opened(path: string | undefined, fromEnd: boolean): PerConversation {
  return { calls: {}, outbox: [], reply: '', ...(path ? { transcript: { path, read: fromEnd ? sizeOf(path) : 0 } } : {}) }
}

async function prelude(got: Got, lint: Lint<Hook>, saved: Saved, hook: Hook): Promise<Run | undefined> {
  const conversation = got.input.conversationId
  const sub = (got.input.rootConversationId ?? conversation) !== conversation
  const actor: Actor = sub ? { agent: conversation } : {}
  let mine = saved.conversations[conversation]
  if (!mine) {
    if (sub && got.event === 'Stop') return undefined
    mine = saved.conversations[conversation] = opened(got.input.transcriptPath, sub && got.event !== 'SessionStart')
    if (sub) await lint.agentStarted({ agent: conversation, agentType: 'subagent' })
  }
  await follow(got.input.transcriptPath, lint, mine, sub ? undefined : saved.session, actor)
  releaseStale(lint, saved, hook.saved?.steps ?? {})
  if (!sub) await lookForChanges(hook, lint, saved.session)
  await lint.wake()
  return { lint, saved, session: saved.session, mine, conversation, sub, actor, cwd: hook.cwd }
}

async function follow(path: string | undefined, lint: Lint<Hook>, mine: PerConversation, rootSession: WholeSession | undefined, actor: Actor): Promise<void> {
  if (!path) return
  let fd: number
  try {
    fd = openSync(path, 'r')
  } catch {
    return
  }
  let lines: string[]
  try {
    const size = statSync(path).size
    const from = mine.transcript?.path === path && mine.transcript.read <= size ? mine.transcript.read : 0
    const buf = Buffer.alloc(size - from)
    readSync(fd, buf, 0, buf.length, from)
    const last = buf.lastIndexOf(0x0a) + 1
    lines = buf.subarray(0, last).toString('utf8').split('\n')
    mine.transcript = { path, read: from + last }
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
      if (!rootSession || typeof step.step_index !== 'number' || step.step_index <= (rootSession.userStep ?? -1)) continue
      rootSession.userStep = step.step_index
      mine.reply = ''
      lint.turnStarted({})
    } else if (step?.type === 'PLANNER_RESPONSE') {
      lint.stepBegan(actor)
      const text = typeof step.content === 'string' ? step.content : ''
      if (!text.trim()) continue
      mine.reply = text
      lint.textStreamed({ ...actor, text })
      await lint.replyAppended({ ...actor, text, visible: text })
    }
  }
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

async function skillStart(lint: Lint<Hook>, session: WholeSession, e: DoneSkillEvent): Promise<string | undefined> {
  const key = e.name.replace(/^baransu:/, '')
  const turn = String(session.userStep ?? '')
  if (session.skills?.turn !== turn) session.skills = { turn, names: [] }
  if (session.skills.names.includes(key)) return undefined
  session.skills.names.push(key)
  return (await lint.skillPrompt(e))?.text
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
  const pass = encode(got.event, PASS)
  const heard = listening(import.meta.url, REGISTRATION_BESIDE_BUNDLE, got.event)
  if (!heard) {
    if (process.env.BARANSU_LINT_DEBUG) process.stderr.write(`baransu lint: ${REGISTRATION_BESIDE_BUNDLE} registers no timeout for ${got.event}\n`)
    return answerOnce(pass)
  }
  const root = got.input.rootConversationId ?? got.input.conversationId
  const hook: Hook = { cwd: slash(String(got.input.cwd ?? got.input.workspacePaths?.[0] ?? process.cwd())), pluginRoot: slash(process.env.PLUGIN_ROOT ?? '') }
  await underLock<Saved>({
    dataDir: dataDir(),
    session: root,
    listening: heard,
    pruneFirst: got.event === 'SessionStart' && root === got.input.conversationId,
    writeFirst: got.event === 'PostToolUse',
    hook,
    ports: agyPorts(),
    pass,
    async respond(lint, saved) {
      const run = await prelude(got, lint, saved, hook)
      return run ? respond(got.event, got.input, run) : pass
    },
  })
}

main(readFileSync(0, 'utf8')).catch(() => answerOnce('{}'))