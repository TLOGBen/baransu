import { closeSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { posix } from 'node:path'
import { createEngine, type DoneSkillEvent, type Lint, type Outcome, type PendingCall, type ToolCallEvent } from '../../engine'
import { segments, writesFiles } from '../../engine/shell'
import { patchOps } from './patch'
import { codexPorts, nodeRunner, type Hook } from './ports'
import { pruneOld, SessionFile, type Saved } from './store'

const LOCK_WAIT_MS = 5000
const INTERRUPT_LOCK_WAIT_MS = 1500

type Input = {
  hook_event_name?: string
  session_id?: string
  turn_id?: string
  transcript_path?: string | null
  cwd?: string
  source?: string
  prompt?: string
  agent_id?: string | null
  agent_type?: string | null
  tool_name?: string
  tool_input?: { command?: unknown }
  tool_use_id?: string
  tool_response?: unknown
  last_assistant_message?: string | null
}

const slash = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '')
const absolute = (p: string, cwd: string) => {
  const f = slash(p)
  return posix.normalize(/^([A-Za-z]:)?\//.test(f) ? f : `${cwd}/${f}`)
}
const quote = (p: string) => `'${p.replace(/'/g, `'\\''`)}'`
const context = (event: string, parts: readonly string[]) =>
  (parts.length ? { hookSpecificOutput: { hookEventName: event, additionalContext: parts.join('\n\n') } } : {})

const LOOKS = new Set(['ls', 'dir', 'cat', 'type', 'head', 'tail', 'less', 'more', 'pwd', 'echo', 'wc', 'which', 'where', 'rg', 'grep',
  'get-childitem', 'gci', 'get-content', 'gc', 'get-location', 'select-string', 'sls', 'get-command', 'test-path', 'write-output', 'get-item'])
const GIT_LOOKS = new Set(['status', 'log', 'diff', 'show', 'rev-parse', 'ls-files', 'blame', 'describe', 'grep'])
function readOnly(command: string): boolean {
  if (writesFiles(command)) return false
  const segs = segments(command).map(s => s.trim()).filter(Boolean)
  return segs.length > 0 && segs.every(s => {
    const w = s.split(/\s+/)
    const prog = (w[0] ?? '').replace(/^.*[\\/]/, '').replace(/\.exe$/i, '').toLowerCase()
    if (prog === 'git') return GIT_LOOKS.has((w.find((x, i) => i > 0 && !x.startsWith('-')) ?? '').toLowerCase())
    return LOOKS.has(prog)
  })
}

function outcomeOf(i: Input): Outcome {
  const text = typeof i.tool_response === 'string' ? i.tool_response : JSON.stringify(i.tool_response ?? '')
  const code = /Exit code:\s*(-?\d+)/.exec(text)
  const command = typeof i.tool_input?.command === 'string' ? i.tool_input.command : ''
  return { ran: true, isError: !!code && code[1] !== '0', isReadOnly: i.tool_name === 'Bash' && readOnly(command), output: text }
}

function callsOf(i: Input, cwd: string): ToolCallEvent[] {
  const id = String(i.tool_use_id ?? '')
  const actor = i.agent_id ? { agent: String(i.agent_id) } : {}
  const command = typeof i.tool_input?.command === 'string' ? i.tool_input.command : ''
  const shell = (n: number, cmd: string, sh: 'sh' | 'ps'): ToolCallEvent => ({ ...actor, id: `${id}#${n}`, cwd, kind: 'shell', shell: sh, command: cmd, background: false })
  if (i.tool_name === 'apply_patch')
    return patchOps(command).map((op, n): ToolCallEvent =>
      op.kind === 'write' ? { ...actor, id: `${id}#${n}`, cwd, kind: 'edit', file: absolute(op.file, cwd), text: op.text }
      : op.kind === 'delete' ? shell(n, `rm ${quote(absolute(op.file, cwd))}`, 'sh')
      : shell(n, `mv ${quote(absolute(op.from, cwd))} ${quote(absolute(op.to, cwd))}`, 'sh'))
  if (i.tool_name === 'Bash') return [{ ...actor, id, cwd, kind: 'shell', shell: process.platform === 'win32' ? 'ps' : 'sh', command, background: false }]
  return []
}

const DONE: Record<string, DoneSkillEvent['skill']> = { wrap: 'wrap', review: 'review', lint: 'lint' }
const skillEvent = (name: string, args: string): DoneSkillEvent =>
  ({ skill: DONE[name.replace(/^baransu:/, '')] ?? 'other', name, args })

function mentioned(prompt: string): DoneSkillEvent[] {
  const out: DoneSkillEvent[] = []
  for (const m of prompt.matchAll(/(?<![\w$])\$([A-Za-z][\w-]*(?::[\w-]+)?)([^\n]*)/g)) out.push(skillEvent(m[1], m[2].replace(/\$[A-Za-z][\w:-]*.*$/, '').trim()))
  return out
}
function readsSkill(command: string): DoneSkillEvent | undefined {
  const m = /[\\/]skills[\\/]([\w.-]+)[\\/]SKILL\.md\b/i.exec(command)
  return m ? skillEvent(m[1], '') : undefined
}

async function skillStart(lint: Lint<Hook>, saved: Saved, turn: string, e: DoneSkillEvent): Promise<string | undefined> {
  const key = e.name.replace(/^baransu:/, '')
  if (saved.skills?.turn !== turn) saved.skills = { turn, names: [] }
  if (saved.skills.names.includes(key)) return undefined
  saved.skills.names.push(key)
  return (await lint.skillPrompt(e))?.text
}

function summaryOf(payload: any): string {
  if (typeof payload?.message === 'string' && payload.message.trim()) return payload.message
  const kept = Array.isArray(payload?.replacement_history) ? payload.replacement_history : []
  return kept
    .filter((m: any) => m?.type === 'message' && (m.role === 'user' || m.role === 'assistant'))
    .map((m: any) => (Array.isArray(m.content) ? m.content : []).map((c: any) => (typeof c?.text === 'string' ? c.text : '')).join('\n'))
    .filter((t: string) => t.trim())
    .join('\n\n')
    .slice(0, 200_000)
}

async function followTranscript(i: Input, lint: Lint<Hook>, saved: Saved): Promise<boolean> {
  const path = i.transcript_path
  if (!path) return false
  let fd: number
  try {
    fd = openSync(path, 'r')
  } catch {
    return false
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
  const actor = i.agent_id ? { agent: String(i.agent_id) } : {}
  for (const line of lines) {
    if (!line) continue
    let r: any
    try {
      r = JSON.parse(line)
    } catch {
      continue
    }
    if (r?.type === 'turn_context') {
      lint.turnStarted(actor)
      lint.stepBegan(actor)
    } else if (r?.type === 'token_usage_record') lint.stepBegan(actor)
    else if (r?.type === 'compacted') saved.summary = summaryOf(r.payload)
    else if (r?.type === 'response_item' && r.payload?.type === 'message' && r.payload?.role === 'assistant') {
      const text = (Array.isArray(r.payload.content) ? r.payload.content : []).map((c: any) => (typeof c?.text === 'string' ? c.text : '')).join('\n')
      if (!text.trim()) continue
      lint.textStreamed({ ...actor, text })
      await lint.replyAppended({ ...actor, text, visible: text })
    }
  }
  return true
}

const MAX_SCAN = 5000
async function changedFiles(h: Hook, root: string): Promise<Record<string, number>> {
  const out: Record<string, number> = {}
  const stamp = (file: string) => {
    try {
      out[file] = statSync(`${root}/${file}`).mtimeMs
    } catch {}
  }
  const r = await nodeRunner.run(h, ['git', 'ls-files', '--modified', '--others', '--exclude-standard', '-z'], { cwd: root, timeoutMs: 20000 })
  if (r.exitCode === 0) {
    for (const file of r.stdout.split('\0')) if (file) stamp(file)
    return out
  }
  let seen = 0
  const walk = (dir: string) => {
    let ents
    try {
      ents = readdirSync(`${root}/${dir}`, { withFileTypes: true })
    } catch {
      return
    }
    for (const ent of ents) {
      if (seen >= MAX_SCAN) return
      const rel = dir ? `${dir}/${ent.name}` : ent.name
      if (ent.isDirectory()) {
        if (!ent.name.startsWith('.') && ent.name !== 'node_modules') walk(rel)
      } else if (ent.isFile()) {
        seen++
        stamp(rel)
      }
    }
  }
  walk('')
  return out
}

async function lookForChanges(h: Hook, lint: Lint<Hook>, saved: Saved) {
  const roots = await lint.watchPaths()
  if (!roots.length) return void (saved.files = undefined)
  const now = await changedFiles(h, roots[0])
  const before = saved.files
  saved.files = now
  if (!before) return
  for (const [file, t] of Object.entries(now)) if (before[file] !== t) await lint.fileChanged({ file, change: file in before ? 'change' : 'add' })
}

function reclaim(lint: Lint<Hook>, saved: Saved, hook: Hook, all: boolean, only?: (p: PendingCall) => boolean) {
  const steps = hook.saved?.steps ?? {}
  for (const [key, ps] of Object.entries(saved.pending)) {
    const gone = ps.filter(p => (!only || only(p)) && (all || (steps[p.e.agent ?? 'main'] ?? 0) - p.at.step >= 2))
    if (!gone.length) continue
    for (const p of gone) lint.toolAbandoned(p)
    const left = ps.filter(p => !gone.includes(p))
    if (left.length) saved.pending[key] = left
    else delete saved.pending[key]
  }
}
const mainLoop = (p: PendingCall) => !p.e.agent

const carried = (carry: string) => `壓縮前還沒做完的要求（baransu lint），照做：\n${carry.slice(carry.indexOf('\n- ') + 1)}`

async function systemNotes(lint: Lint<Hook>): Promise<string> {
  return (await lint.systemNotes()).map(n => n.text).join('\n\n')
}

async function handle(i: Input, lint: Lint<Hook>, saved: Saved, hook: Hook, cwd: string, turn: string): Promise<object> {
  switch (i.hook_event_name) {
    case 'SessionStart': {
      const parts: string[] = []
      if (i.source === 'clear') lint.cleared()
      if (i.source !== 'compact') await lint.sessionStarted()
      saved.notes = await systemNotes(lint)
      if (saved.notes) parts.push(saved.notes)
      if (i.source === 'compact') {
        if (saved.carry) parts.push(carried(saved.carry))
        saved.carry = undefined
        if (saved.compact) {
          const p = saved.compact
          saved.compact = undefined
          await lint.compactAfter(p, saved.summary ?? '')
        }
      }
      return context('SessionStart', parts)
    }
    case 'UserPromptSubmit': {
      if (i.agent_id) return {}
      const prompt = String(i.prompt ?? '')
      const parts: string[] = []
      const said: string[] = []
      if (prompt.trim()) {
        const typed = prompt.replace(/\[([^\]\n]*)\]\([^)\n]*\)/g, ' $1 ').replace(/(?<![\w$])\$[A-Za-z][\w:-]*/g, ' ')
        await lint.promptSubmit({ typed, opensTurnNow: true }, async n => void said.push(...n), () => false)
      }
      const notes = await systemNotes(lint)
      if (notes && notes !== saved.notes) parts.push(notes)
      saved.notes = notes
      parts.push(...said)
      for (const e of mentioned(prompt)) {
        const preface = await skillStart(lint, saved, turn, e)
        if (preface) parts.push(preface)
      }
      return context('UserPromptSubmit', parts)
    }
    case 'PreToolUse': {
      const goes: PendingCall[] = []
      const denied: string[] = []
      try {
        for (const e of callsOf(i, cwd)) {
          const r = await lint.toolBefore(e)
          if (r.kind === 'deny') denied.push(r.reason)
          else goes.push(r.pending)
        }
      } catch (err) {
        for (const p of goes) lint.toolAbandoned(p)
        throw err
      }
      if (denied.length) {
        const carried = goes.flatMap(p => lint.toolRefused(p))
        return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: [...denied, ...carried].join('\n\n') } }
      }
      if (goes.length) saved.pending[String(i.tool_use_id ?? '')] = goes
      return {}
    }
    case 'PostToolUse': {
      const key = String(i.tool_use_id ?? '')
      const ps = saved.pending[key] ?? []
      delete saved.pending[key]
      const o = outcomeOf(i)
      const notes: string[] = []
      for (const p of ps) notes.push(...(await lint.toolAfter(p, o)))
      const command = typeof i.tool_input?.command === 'string' ? i.tool_input.command : ''
      const skill = i.tool_name === 'Bash' && !i.agent_id && !o.isError ? readsSkill(command) : undefined
      if (skill) {
        const preface = await skillStart(lint, saved, turn, skill)
        if (preface) notes.push(preface)
      }
      return context('PostToolUse', notes)
    }
    case 'Stop': {
      reclaim(lint, saved, hook, true, mainLoop)
      if (saved.compact) {
        if (saved.carry) lint.compactAbandoned(saved.compact)
        else await lint.compactAfter(saved.compact, saved.summary ?? '')
        saved.compact = saved.carry = undefined
      }
      const v = await lint.stopping({ text: String(i.last_assistant_message ?? '') })
      if (v.kind === 'hold') return { decision: 'block', reason: v.reason }
      await lint.turnCompleted({ answered: true })
      return {}
    }
    case 'Interrupt': {
      reclaim(lint, saved, hook, true, mainLoop)
      await lint.turnCompleted({ answered: false })
      return {}
    }
    case 'SubagentStart':
      await lint.agentStarted({ agent: String(i.agent_id ?? ''), agentType: String(i.agent_type ?? '') })
      return {}
    case 'SubagentStop':
      await lint.agentStopped({ agent: String(i.agent_id ?? ''), agentType: String(i.agent_type ?? ''), text: String(i.last_assistant_message ?? '') })
      return {}
    case 'PreCompact': {
      if (i.agent_id) return {}
      if (saved.compact) lint.compactAbandoned(saved.compact)
      saved.compact = await lint.compactBefore({ instructions: '' })
      saved.carry = saved.compact.carry || undefined
      saved.summary = undefined
      return {}
    }
    case 'PostCompact': {
      if (i.agent_id || !saved.compact || saved.carry) return {}
      const p = saved.compact
      saved.compact = undefined
      await lint.compactAfter(p, saved.summary ?? '')
      return {}
    }
    default:
      return {}
  }
}

let answered = false
function answer(v: object) {
  if (answered) return
  answered = true
  process.stdout.write(JSON.stringify(v))
}

async function main() {
  let input: Input
  try {
    input = JSON.parse(readFileSync(0, 'utf8'))
  } catch {
    return answer({})
  }
  const cwd = slash(String(input.cwd ?? process.cwd()))
  const hook: Hook = { cwd, pluginRoot: slash(process.env.PLUGIN_ROOT ?? '') }
  const ports = codexPorts()
  if (!(await ports.config.load(hook).catch(() => null))) return answer({})
  const data = slash(process.env.PLUGIN_DATA || `${homedir()}/.codex/plugins/data/baransu`)
  const file = new SessionFile(`${data}/lint`, String(input.session_id ?? 'none'))
  if (input.hook_event_name === 'SessionStart' && input.source === 'startup') pruneOld(`${data}/lint`)
  if (!(await file.lock(input.hook_event_name === 'Interrupt' ? INTERRUPT_LOCK_WAIT_MS : LOCK_WAIT_MS))) return answer({})
  try {
    const saved = file.read()
    if (saved.lint) hook.saved = saved.lint
    let reply: object = {}
    try {
      const lint = await createEngine(ports).ready(hook)
      const turn = String(input.turn_id ?? saved.turn ?? '')
      if (!(await followTranscript(input, lint, saved)) && input.turn_id && input.turn_id !== saved.turn) lint.turnStarted({})
      if (input.turn_id) saved.turn = input.turn_id
      reclaim(lint, saved, hook, false)
      await lookForChanges(hook, lint, saved)
      await lint.wake()
      reply = await handle(input, lint, saved, hook, cwd, turn)
    } catch (err) {
      if (process.env.BARANSU_LINT_DEBUG) process.stderr.write(String((err as Error)?.stack ?? err))
      reply = {}
    }
    if (!file.owns()) return answer({})
    answer(reply)
    if (hook.saved) saved.lint = hook.saved
    try {
      if (file.owns()) file.write(saved)
    } catch {}
  } finally {
    file.unlock()
  }
}

main().catch(() => answer({}))
