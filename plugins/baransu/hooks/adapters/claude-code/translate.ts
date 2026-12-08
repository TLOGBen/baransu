import type { Args, TurnStepChunk } from 'claude-code'
import type {
  Actor, AgentStopEvent, DoneSkillEvent, FileChangedEvent, Outcome, PromptEvent, ReplyEvent, SpokenEvent, StopEvent, StopVerdict,
  ToolCallEvent, ToolVerdict, TurnEndEvent, TurnStartEvent,
} from '../../engine'

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])
const SHELL_TOOLS = new Set(['Bash', 'PowerShell'])
const DONE_SKILLS: Record<string, DoneSkillEvent['skill']> = { wrap: 'wrap', 'baransu:wrap': 'wrap', review: 'review', 'baransu:review': 'review', lint: 'lint', 'baransu:lint': 'lint' }

export const actorOf = (e: { agentId?: string }): Actor => (e.agentId ? { agent: e.agentId } : {})

export const isLintTool = (e: Args<'tool.call'>): boolean => EDIT_TOOLS.has(e.tool) || SHELL_TOOLS.has(e.tool)

export function toolEvent(e: Args<'tool.call'>, cwd: string): ToolCallEvent | null {
  const a = e as any
  const base = { id: a.tool_use_id, ...actorOf(a), cwd: String(cwd).replace(/\\/g, '/').replace(/\/$/, '') }
  if (EDIT_TOOLS.has(a.tool)) return { ...base, kind: 'edit', file: String(a.file_path ?? a.notebook_path ?? ''), text: writtenText(a) }
  if (SHELL_TOOLS.has(a.tool)) return { ...base, kind: 'shell', shell: a.tool === 'PowerShell' ? 'ps' : 'sh', command: String(a.command ?? ''), background: !!a.run_in_background }
  return null
}

export function writtenText(a: any): string {
  if (typeof a.content === 'string') return a.content
  if (typeof a.new_string === 'string') return a.new_string
  if (Array.isArray(a.edits)) return a.edits.map((x: any) => String(x?.new_string ?? '')).join('\n')
  if (typeof a.new_source === 'string') return a.new_source
  return ''
}

export function outcomeOf(r: any): Outcome {
  const res = r?.result
  const output = res && typeof res === 'object' ? [res.stdout, res.stderr].filter((x: unknown) => typeof x === 'string' && x).join('\n') : typeof res === 'string' ? res : ''
  return { ran: !!r && !r.deny, isError: r?.isError === true, isReadOnly: r?.isReadOnly === true, output }
}

export const stopEvent = (e: any): StopEvent => ({ text: String(e?.last_assistant_message ?? '') })
export const stopResult = (r: any, v: StopVerdict) => (v.kind === 'hold' ? { ...r, block: v.reason } : r)
export const agentStopEvent = (e: any): AgentStopEvent => ({ agent: String(e?.agent_id ?? ''), agentType: String(e?.agent_type ?? ''), text: String(e?.last_assistant_message ?? '') })
export const fileChangedEvent = (e: any): FileChangedEvent | null =>
  typeof e?.file_path === 'string' && e.file_path ? { file: e.file_path.replace(/\\/g, '/'), change: e.event === 'add' || e.event === 'unlink' ? e.event : 'change' } : null
export function compactSummary(r: any): string {
  const ms = Array.isArray(r?.messages) ? r.messages : []
  return ms.map((m: any) => (typeof m?.text === 'string' ? m.text : Array.isArray(m?.content) ? m.content.map((b: any) => String(b?.text ?? '')).join('\n') : '')).join('\n').slice(0, 200_000)
}

export function toolResult<R extends { context?: readonly string[] }>(v: ToolVerdict<R>): R | { deny: string } {
  if (v.kind === 'deny') return { deny: v.reason }
  return v.notes.length ? { ...v.result, context: [...(v.result.context ?? []), ...v.notes] } : v.result
}

export function promptEvent(e: Args<'prompt.submit'>): PromptEvent | null {
  const a = e as any
  if (a.isMeta || !String(a.text ?? '').trim()) return null
  const typed = String(a.text)
    .replace(/<([a-z][\w-]*)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[a-z][\w-]*\b[^>]*\/>/gi, ' ')
    .replace(/^\s*\/\S+/, ' ')
  return { typed, opensTurnNow: !a.command || !!a.turnId }
}
export const withContext = (e: Args<'prompt.submit'>, notes: readonly string[]): Args<'prompt.submit'> =>
  (notes.length ? { ...e, context: [...((e as any).context ?? []), ...notes] } : e)
export const droppedPrompt = (r: any): boolean => !!r && 'drop' in r && !!r.drop

export function streamedText(e: Pick<Args<'turn.step'>, 'turnId' | 'index'> & { agentId?: string }, chunk: TurnStepChunk | unknown): SpokenEvent | null {
  const c = chunk as any
  if (c?.kind !== 'text' && !(c?.kind === 'thinking' && c.text)) return null
  return { ...actorOf(e), text: String(c.text ?? '') }
}

export function appendedReply(e: Args<'session.append'>): ReplyEvent | null {
  const a = e as any
  if (a.message?.type !== 'assistant' || !Array.isArray(a.message.content)) return null
  const blocks = a.message.content as any[]
  const text = blocks.filter(b => b.type === 'text').map(b => String(b.text)).join('\n')
  const visible = blocks
    .map(b => (b.type === 'text' ? String(b.text ?? '') : b.type === 'thinking' ? String(b.thinking ?? b.text ?? '') : ''))
    .filter(t => t.trim())
    .join('\n')
  return { ...actorOf(a), text, visible }
}

export const turnStartEvent = (e: Args<'turn.start'>): TurnStartEvent => ({ ...actorOf(e as any), text: (e as any).text })
export const turnEndEvent = (e: Args<'turn.complete'>): TurnEndEvent => ({ ...actorOf(e as any), answered: (e as any).reason === 'answer' })
export const skillEvent = (e: Args<'skill.prompt'>): DoneSkillEvent | null => {
  const name = (e as any).skill
  if (typeof name !== 'string' || !name) return null
  const args = /\nARGUMENTS:[ \t]*([^\n]*)\s*$/.exec(String((e as any).text ?? ''))?.[1].trim() ?? ''
  return { skill: Object.hasOwn(DONE_SKILLS, name) ? DONE_SKILLS[name] : 'other', name, args }
}

export async function* tap<T, R>(source: AsyncIterable<T> & AsyncIterator<T, R>, see: (chunk: T) => void): AsyncGenerator<T, R> {
  const it = source[Symbol.asyncIterator]()
  for (;;) {
    const { value, done } = await it.next()
    if (done) return value as R
    see(value as T)
    yield value as T
  }
}

export { EDIT_TOOLS, SHELL_TOOLS }
