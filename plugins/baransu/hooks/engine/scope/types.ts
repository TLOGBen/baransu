export type Matcher =
  | { readonly kind: 'prefix'; readonly prefix: string }
  | { readonly kind: 'glob'; readonly glob: string }
  | { readonly kind: 'regex'; readonly source: string }

export type PathFilter = {
  readonly folders: readonly Matcher[]
  readonly files: readonly Matcher[]
  readonly trees: readonly ('@tla')[]
  readonly exts: readonly string[]
}

export type RelationKind = 'imports' | 'mentions'

export type Base =
  | { readonly kind: 'all' }
  | { readonly kind: 'diff' }
  | { readonly kind: 'related'; readonly via: readonly RelationKind[]; readonly depth: number }

export type ActionKind = 'delete' | 'worktree-remove'

export type RedoKind = 'restate' | 'explain' | 'report' | 'retry'

export type Answering = { readonly id: number; readonly kinds: readonly RedoKind[]; readonly step: number }

export type Guard = { readonly name: string; readonly arg?: string; readonly negate: boolean; readonly written: string }

export type Scope = {
  readonly base: Base
  readonly where: PathFilter
  readonly ignores: readonly Matcher[]
  readonly actions: readonly ActionKind[]
  readonly command?: string
  readonly when: readonly Guard[]
}

export type Targets =
  | { readonly kind: 'tree'; readonly specs: readonly string[] }
  | { readonly kind: 'paths'; readonly paths: readonly string[]; readonly dropped: number }
  | { readonly kind: 'none' }

export const MAX_TARGETS = 500

export type Subject = { readonly lines: readonly string[] }

export type Gate = { readonly kind: 'run' } | { readonly kind: 'skip'; readonly say?: string }

export type ScopeRead =
  | { readonly ok: true; readonly scope: Scope }
  | { readonly ok: false; readonly problems: readonly string[] }

export type PushRef = { readonly remote: string; readonly src: string; readonly dst: string }

type Git = {
  readonly command: string
  readonly push: { readonly refs: readonly PushRef[] | null } | null
}

export type Occurrence =
  | { readonly key: 'pre:edit'; readonly file: string; readonly text: string }
  | { readonly key: 'post:edit'; readonly file: string }
  | { readonly key: 'around:edit'; readonly file: string; readonly added: readonly string[] }
  | { readonly key: 'pre:bash'; readonly command: string; readonly deletes: readonly string[] | null; readonly worktrees: readonly string[] | null }
  | { readonly key: 'post:bash'; readonly command: string; readonly output: string; readonly failed: boolean }
  | { readonly key: 'around:bash'; readonly command: string; readonly changed: readonly string[] }
  | ({ readonly key: 'pre:commit' | 'pre:push' } & Git)
  | ({ readonly key: 'post:commit' | 'post:push'; readonly record: string } & Git)
  | ({ readonly key: 'around:commit'; readonly commits: readonly string[]; readonly changed: readonly string[] } & Git)
  | { readonly key: 'pre:skill'; readonly skill: string }
  | { readonly key: 'pre:stop'; readonly text: string }
  | { readonly key: 'post:agent'; readonly agentType: string; readonly text: string }
  | { readonly key: 'around:agent'; readonly agentType: string; readonly changed: readonly string[] }
  | { readonly key: 'pre:compact' | 'post:compact'; readonly text: string }
  | { readonly key: 'post:file'; readonly files: readonly string[] }
  | { readonly key: 'post:retry'; readonly redo: readonly RedoKind[]; readonly text: string }
  | { readonly key: 'after:edit' | 'after:bash' | 'after:commit' | 'after:push' }
  | { readonly key: 'manual' }

export type OccurrenceAt<K extends Occurrence['key']> = Extract<Occurrence, { key: K }>
