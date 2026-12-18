export type Common = {
  readonly hookEventName: string
  readonly conversationId: string
  readonly rootConversationId?: string
  readonly transcriptPath?: string
  readonly lastUserInput?: string
  readonly cwd?: string
  readonly workspacePaths?: readonly string[]
}

export type ToolCall = {
  readonly id: string
  readonly name: string
  readonly args: Readonly<Record<string, unknown>>
}

export type Inputs = {
  readonly SessionStart: Common
  readonly PreInvocation: Common & { readonly invocationNum: number; readonly initialNumSteps: number }
  readonly PreToolUse: Common & { readonly toolCall: ToolCall; readonly stepIdx: number }
  readonly PostToolUse: Common & { readonly toolCall: ToolCall; readonly stepIdx: number; readonly result?: string; readonly error?: string }
  readonly Stop: Common & {
    readonly executionNum: number
    readonly terminationReason: string
    readonly fullyIdle: boolean
    readonly continuationActive: boolean
  }
}

export type EventName = keyof Inputs

export type Got = { readonly [E in EventName]: { readonly event: E; readonly input: Inputs[E] } }[EventName]

export type Empty = { readonly [key: string]: never }
export type InjectStep = { readonly systemMessage: { readonly systemMessage: string } }
export type Inject = { readonly injectSteps: readonly InjectStep[] }

export type Replies = {
  readonly SessionStart: Empty | Inject
  readonly PreInvocation: Empty | Inject
  readonly PreToolUse: Empty | { readonly decision: 'deny'; readonly reason: string }
  readonly PostToolUse: Empty
  readonly Stop: Empty | { readonly decision: 'continue'; readonly reason: string }
}

export const PASS: Empty = {}

const EVENTS: readonly string[] = ['SessionStart', 'PreInvocation', 'PreToolUse', 'PostToolUse', 'Stop'] satisfies readonly EventName[]

export function parseInput(raw: string): Got | undefined {
  let v: any
  try {
    v = JSON.parse(raw)
  } catch {
    return undefined
  }
  if (typeof v?.conversationId !== 'string' || !v.conversationId || !EVENTS.includes(v.hookEventName)) return undefined
  if (v.hookEventName === 'PreToolUse' || v.hookEventName === 'PostToolUse') {
    if (typeof v.toolCall?.id !== 'string' || typeof v.toolCall?.name !== 'string') return undefined
    if (!v.toolCall.args || typeof v.toolCall.args !== 'object') v.toolCall.args = {}
  }
  return { event: v.hookEventName, input: v } as Got
}

export function inject(notes: readonly string[]): Empty | Inject {
  const kept = notes.filter(n => n.trim())
  return kept.length ? { injectSteps: kept.map(n => ({ systemMessage: { systemMessage: n } })) } : PASS
}

export function encode<E extends EventName>(event: E, reply: Replies[E]): string {
  return JSON.stringify(reply)
}
