import type {
  Config, DoneSkillEvent, LintState, Outcome, PromptEvent, RawCheck, ReplyEvent, SkillPreface,
  SpokenEvent, SystemNote, ToolCallEvent, ToolVerdict, TurnEndEvent, TurnStartEvent, Card, Actor,
  AgentStartEvent, AgentStopEvent, CompactEvent, FileChangedEvent, StopEvent, StopVerdict, CallStart, PendingCall, PendingCompact,
} from './types'

export interface ConfigSource<H> {
  load(h: H): Promise<Config | null>
  edited(h: H, file: string): boolean
  reload(): void
}

export type RunResult = { exitCode: number; stdout: string; stderr: string; missing?: true }
export type PathProbe =
  | { kind: 'missing' }
  | { kind: 'file' }
  | { kind: 'dir'; entries: number }
  | { kind: 'unreadable' }
export type Entry = { readonly name: string; readonly dir: boolean }

export interface Runner<H> {
  run(h: H, argv: readonly string[], opts: { cwd: string; timeoutMs?: number; env?: Readonly<Record<string, string>> }): Promise<RunResult>
  probe(h: H, path: string): Promise<PathProbe>
  list(h: H, path: string): Promise<readonly Entry[] | null>
  read(h: H, path: string): Promise<string | null>
}

export interface Clock<H> {
  now(h: H): Promise<number>
  after(h: H, ms: number, fn: () => void): void
}

export interface StateStore<H> {
  load(h: H): Promise<LintState | undefined>
  save(h: H, s: Readonly<LintState>): void
}

export interface View<H> {
  show(h: H, card: Card, at?: string): Promise<void>
}

export interface RuleConverter {
  readonly name: string
  parse(source: string): RawCheck
}

export type Ports<H> = {
  readonly config: ConfigSource<H>
  readonly runner: Runner<H>
  readonly state: StateStore<H>
  readonly view: View<H>
  readonly clock: Clock<H>
  readonly languageSetting: (h: H) => Promise<string | undefined>
  readonly whatNowSkill: (h: H) => string
  readonly machine: Machine<H>
  readonly languages: readonly Language[]
}

export interface Machine<H> {
  os(h: H): Promise<'windows' | 'linux' | 'mac' | undefined>
  env(h: H, name: string): Promise<string | undefined>
  onPath(h: H, command: string): Promise<boolean | undefined>
}

export type SourceFact =
  | { readonly kind: 'import'; readonly spec: string }
  | { readonly kind: 'declare'; readonly name: string }
  | { readonly kind: 'export'; readonly name: string }

export type TreeView = {
  readonly files: ReadonlySet<string>
  readonly declared: ReadonlyMap<string, readonly string[]>
}

export interface Language {
  readonly id: string
  readonly exts: readonly string[]
  readonly lines: string
  continues?(line: string): string | null
  read(path: string, line: string): readonly SourceFact[]
  resolve(spec: string, from: string, tree: TreeView): readonly string[]
  importerPattern(path: string, ownFacts: readonly SourceFact[]): string | null
}

export interface Engine<H> {
  ready(h: H): Promise<Lint<H>>
}

export interface Lint<H> {
  sessionStarted(): Promise<void>
  systemNotes(): Promise<SystemNote[]>
  watchPaths(): Promise<readonly string[]>

  promptSubmit<R>(e: PromptEvent, proceed: (notes: readonly string[]) => Promise<R>, dropped: (r: R) => boolean): Promise<R>

  turnStarted(e: TurnStartEvent): void
  turnCompleted(e: TurnEndEvent): Promise<void>
  cleared(): void

  stepBegan(actor: Actor): void
  textStreamed(e: SpokenEvent): void
  replyAppended(e: ReplyEvent): Promise<void>

  toolCall<R>(e: ToolCallEvent, proceed: () => Promise<R>, outcome: (r: R) => Outcome): Promise<ToolVerdict<R>>
  toolBefore(e: ToolCallEvent): Promise<CallStart>
  toolAfter(p: PendingCall, o: Outcome): Promise<readonly string[]>
  toolAbandoned(p: PendingCall): void
  toolRefused(p: PendingCall): readonly string[]

  skillPrompt(e: DoneSkillEvent): Promise<SkillPreface>
  skillCalling(name: string, callId: string | undefined): void
  typedRow(name: string, row: string): void
  cardFor(callId: string): Card | undefined
  agentCardsUnder(callId: string): readonly Card[]

  stopping(e: StopEvent): Promise<StopVerdict>
  agentStarted(e: AgentStartEvent): Promise<void>
  agentStopped(e: AgentStopEvent): Promise<void>
  compacting<R>(e: CompactEvent, proceed: (instructions: string) => Promise<R>, skipped: (r: R) => boolean, summary: (r: R) => string): Promise<R>
  compactBefore(e: CompactEvent): Promise<PendingCompact>
  compactAfter(p: PendingCompact, summary: string): Promise<void>
  compactAbandoned(p: PendingCompact): void
  fileChanged(e: FileChangedEvent): Promise<void>
  wake(): Promise<void>
}
