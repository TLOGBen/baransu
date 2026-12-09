export type LintFinding = { id: string; severity: 'error' | 'check' | 'warn' | 'retry' | 'note'; text: string; quiet?: boolean }
export type LintPathRow = { verb: string; kind: 'file' | 'folder' | 'missing' | 'unknown'; path: string; to?: string; meta?: string; warn?: boolean }
export type LintCard = { kind: 'check' | 'error' | 'edited' | 'warn' | 'retry' | 'note' | 'stop' | 'record' | 'scan' | 'scanWarn' | 'scanError'; title?: string; meta: string; lines: LintFinding[]; paths?: LintPathRow[]; footer?: string; replace?: boolean }
export type LintState = {
  editSeq: number
  reviewedAt: number
  reviewPending?: number
  commands: { cmd: string; ok: boolean; seq: number }[]
  spoke: boolean
  userLanguage?: string
  held: { key: string; step: number }[]
  steps: Record<string, number>
  slips: string[]
  offered?: { slips: string[] }
  tools: number
  textAfterTools: string
  stopFrom?: number
  gitFacts?: string
  cards: Record<string, LintCard>
  languageFrom?: 'check' | 'setting' | 'guess'
  skillCalls?: Record<string, string>
  typedRows?: Record<string, string>
  typedWaiting?: Record<string, boolean>
  agentCalls?: Record<string, string>
  answering?: { id: number; kinds: ('restate' | 'explain' | 'report' | 'retry')[]; step: number }[]
  answerSeq?: number
  answerCard?: LintCard
  queued?: string[]
  touched?: string[]
  stopHolds?: number
  spans?: Record<string, { agentType: string; entries: Record<string, string> }>
  objects?: string
  lintTurn?: boolean
  timers?: Record<string, { key: 'after:edit' | 'after:bash' | 'after:commit' | 'after:push'; due: number }>
}

declare module 'claude-code' {
  interface PluginState {
    baransu: { lint: LintState }
  }
}
