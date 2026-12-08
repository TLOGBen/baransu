import type { LintCard, LintFinding, LintPathRow, LintState } from '../../types'
import type { EditSnap, HeadSnap, Store, TreeSnap } from './around'
import type { RedoKind } from './scope/types'
import type { PreviewLine } from './shell'

export type { LintState }

export type Severity = 'error' | 'check' | 'retry' | 'warn' | 'info'
export type { Timing } from './timing'
export type Builtin =
  | 'git-facts' | 'secret-files' | 'built-before-commit' | 'up-to-date' | 'session-record' | 'worktree-cleanup'
  | 'destructive-preview' | 'explain-before-edit' | 'report-before-stop' | 'correction-to-lint' | 'user-language'

export type CheckAction =
  | { kind: 'forbid'; pattern: string }
  | { kind: 'run'; argv: readonly string[] }
  | { kind: 'builtin'; name: Builtin | (string & {}) }
  | { kind: 'none' }

export type Check = {
  readonly id: string
  readonly on: readonly import('./timing').Timing[]
  readonly severity: Severity
  readonly remind?: boolean
  readonly scope: import('./scope/types').Scope
  readonly action: CheckAction
  readonly message: string
  readonly changed?: string
  readonly language?: string
  readonly redo?: string
}

export type RawValue = string | readonly string[] | RawTable | readonly RawTable[]
export type RawTable = { readonly [key: string]: RawValue }
export type RawCheck = RawTable

export type Config = {
  readonly root: string
  readonly git: boolean
  readonly checks: readonly Check[]
  readonly problems: readonly Finding[]
  readonly sgconfig?: string
  readonly links?: readonly { readonly at: string; readonly real: string }[]
}

export type Finding = LintFinding

export type Card = LintCard
export type PathRow = LintPathRow

export type Actor = { readonly agent?: string }

export type ToolCallEvent = Actor & {
  readonly id: string
  readonly cwd: string
} & (
  | { readonly kind: 'edit'; readonly file: string; readonly text: string }
  | { readonly kind: 'shell'; readonly shell: 'sh' | 'ps'; readonly command: string; readonly background: boolean }
)

export type Outcome = { readonly ran: boolean; readonly isError: boolean; readonly isReadOnly: boolean; readonly output?: string }

export type PromptEvent = {
  readonly typed: string
  readonly opensTurnNow: boolean
}

export type TurnStartEvent = Actor & { readonly text?: string }
export type TurnEndEvent = Actor & { readonly answered: boolean }
export type SpokenEvent = Actor & { readonly text: string }
export type ReplyEvent = Actor & {
  readonly text: string
  readonly visible: string
}
export type DoneSkillEvent = { readonly skill: 'wrap' | 'review' | 'lint' | 'other'; readonly name: string; readonly args: string }

export type StopEvent = { readonly text: string }
export type AgentStartEvent = { readonly agent: string; readonly agentType: string; readonly callId?: string }
export type AgentStopEvent = { readonly agent: string; readonly agentType: string; readonly text: string }
export type CompactEvent = { readonly instructions: string }
export type FileChangedEvent = { readonly file: string; readonly change: 'change' | 'add' | 'unlink' }

export type StopVerdict = { readonly kind: 'stop' } | { readonly kind: 'hold'; readonly reason: string }

export type PendingCall = {
  readonly e: ToolCallEvent
  readonly slips: readonly string[]
  readonly queued: readonly string[]
  readonly at: { readonly editSeq: number; readonly step: number }
  readonly context: string[]
  readonly inline: Finding[]
  readonly redo: RedoKind[]
  readonly gitWrite: boolean
  readonly file: string
  readonly editSnap?: EditSnap
  readonly treeSnap?: TreeSnap
  readonly headSnap?: HeadSnap
  readonly store?: Store
  readonly touchedFile?: string
  readonly preview: readonly PreviewLine[]
  readonly noConfig?: boolean
}

export type PendingCompact = { readonly slips: readonly string[]; readonly queued: readonly string[]; readonly carry: string }

export type CallStart = { readonly kind: 'deny'; readonly reason: string } | { readonly kind: 'go'; readonly pending: PendingCall }

export type ToolVerdict<R> =
  | { readonly kind: 'deny'; readonly reason: string }
  | { readonly kind: 'ran'; readonly result: R; readonly notes: readonly string[] }

export type SystemNote = { readonly id: string; readonly text: string }

export type SkillPreface = { readonly text: string } | null
