import { FACTS } from './scope/lens'
import { SCOPE_FIELDS, scopeFrom, TIMING_OF } from './scope/parse'
import { INVALID, parseTiming, timingText, verdictOf, type Timing, type TimingKey } from './timing'
import type { Builtin, Check, CheckAction, Config, RawCheck, Severity } from './types'

export type CheckRead =
  | { readonly kind: 'check'; readonly check: Check }
  | { readonly kind: 'off' }
  | { readonly kind: 'problems'; readonly problems: readonly string[] }

export const BUILTIN_AT: Readonly<Record<Builtin, readonly TimingKey[]>> = {
  'git-facts': ['pre:commit', 'pre:push'],
  'secret-files': ['pre:commit'],
  'built-before-commit': ['pre:commit', 'pre:push'],
  'up-to-date': ['pre:commit', 'pre:push'],
  'session-record': ['pre:skill'],
  'worktree-cleanup': [],
  'destructive-preview': ['pre:bash'],
  'explain-before-edit': ['pre:edit', 'pre:bash'],
  'report-before-stop': ['pre:stop'],
  'correction-to-lint': [],
  'user-language': [],
}

const SEVERITIES: readonly Severity[] = ['error', 'check', 'retry', 'warn', 'info']

const FIELDS: ReadonlySet<string> = new Set([
  'on', 'severity', 'remind', 'forbid', 'run', 'builtin', 'message', 'changed', 'origin', 'action', 'redo', 'language', 'files',
  ...SCOPE_FIELDS,
])

export function readCheck(id: string, raw: RawCheck, factNames: readonly string[] = Object.keys(FACTS)): CheckRead {
  const t = raw as Record<string, unknown>
  if (t.severity === 'off') return { kind: 'off' }
  const list = (v: unknown): string[] =>
    (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : typeof v === 'string' ? [v] : [])
  const str = (v: unknown) => (typeof v === 'string' ? v : undefined)
  const problems: string[] = []
  const unknown = Object.keys(t).filter(k => !FIELDS.has(k))
  if (unknown.length) problems.push(`不認得的欄位「${unknown.join('、')}」：名稱打錯，或這份設定比裝著的 baransu 新，更新外掛才讀得懂`)
  const scope = scopeFrom(t, factNames)
  if (!scope.ok) problems.push(...scope.problems)
  const builtin = str(t.builtin)
  const forbid = str(t.forbid)
  const action: CheckAction = builtin
    ? { kind: 'builtin', name: builtin }
    : forbid
      ? { kind: 'forbid', pattern: forbid }
      : Array.isArray(t.run)
        ? { kind: 'run', argv: list(t.run) }
        : { kind: 'none' }
  const severity: Severity = SEVERITIES.find(s => s === t.severity) ?? 'warn'

  const on: Timing[] = []
  for (const w of list(t.on)) {
    const p = parseTiming(w)
    if (!p.ok) problems.push(p.problem)
    else if (action.kind === 'builtin' && !p.timing.key.startsWith('after:')) problems.push(`內建檢查的時機是固定的：「${w}」拿掉，只能另外加 after:<動作>:<多久>`)
    else on.push(p.timing)
  }
  const keys: (TimingKey | 'manual')[] =
    action.kind === 'builtin'
      ? [...(BUILTIN_AT[action.name as Builtin] ?? []), ...on.map(x => x.key)]
      : on.length
        ? on.map(x => x.key)
        : scope.ok ? [...new Set(scope.scope.actions.map(a => TIMING_OF[a]))] : []
  for (const k of keys) {
    if (verdictOf(k, severity) === INVALID) {
      const said = on.find(x => x.key === k)
      problems.push(`${severity} 不能用在 ${said ? timingText(said) : k}：${WHY[k] ?? '這個時機沒有東西可以擋或重做'}`)
    }
  }

  if (scope.ok && scope.scope.command) {
    const acts = keys.filter(k => k !== 'manual')
    if (action.kind === 'builtin') problems.push('內建檢查自己決定看哪些指令，不讀 command：把它拿掉')
    else if (!acts.length || !acts.every(k => /^(pre|post|around):(bash|commit|push)$/.test(k)))
      problems.push('command 只能用在 pre／post 的 bash、commit、push 和 around 的 bash、commit，可以再加 manual：其他時機沒有指令可以比對')
  }

  const remind = t.remind === true || t.remind === 'true'
  if (remind && scope.ok) {
    const w = scope.scope.where
    if (w.folders.length || w.files.length || w.trees.length || w.exts.length || scope.scope.base.kind !== 'all')
      problems.push('remind 只能用在沒有檔案範圍的檢查：有 folder／file／ext／scope 的提醒，放進系統提示會對每個檔都說')
  }

  if (problems.length || !scope.ok) return { kind: 'problems', problems }
  return {
    kind: 'check',
    check: {
      id,
      on,
      severity,
      scope: scope.scope,
      action,
      message: str(t.message) ?? '',
      changed: str(t.changed),
      language: str(t.language),
      redo: str(t.redo),
      ...(remind ? { remind: true } : {}),
    },
  }
}

const WHY: Partial<Record<TimingKey | 'manual', string>> = {
  'post:edit': '改完了才檢查，沒有東西可以擋；要擋一次請用 pre:edit',
  'post:bash': '指令跑完了才檢查，沒有東西可以擋；要擋一次請用 pre:bash',
  'post:commit': 'commit 完了才檢查；要擋請用 pre:commit',
  'post:push': 'push 完了才檢查；要擋請用 pre:push',
  'post:agent': 'subagent 結束後擋不住它，也沒辦法要它重做，只能 warn 或 info',
  'around:agent': 'subagent 結束後擋不住它，也沒辦法要它重做，只能 warn 或 info',
  'pre:compact': '擋下壓縮會讓對話塞滿，也沒有一步可以重做，只能 warn 或 info',
  'post:compact': '壓縮後沒有一步可以重做',
  'post:file': '檔案是在對話之外改的，只能 warn 或 info',
  'post:retry': '回答「重新」之後再要它重做，會一直要下去；用 error 或 warn',
  'pre:skill': 'skill 只叫一次，沒有「下一次同樣的動作」可以放行或重做；要它先停下就用 error',
  'after:edit': '時間到了只能提醒，只能 warn 或 info',
  'after:bash': '時間到了只能提醒，只能 warn 或 info',
  'after:commit': '時間到了只能提醒，只能 warn 或 info',
  'after:push': '時間到了只能提醒，只能 warn 或 info',
}

export const BUILTINS: readonly Builtin[] = Object.keys(BUILTIN_AT) as Builtin[]

export const namesSkill = (c: Check, name: string): boolean =>
  c.on.some(t => t.key === 'pre:skill' && (t.skill === name || name.endsWith(`:${t.skill}`)))

export const builtinOf = (c: Check): string | undefined => (c.action.kind === 'builtin' ? c.action.name : undefined)

export function relTo(root: string, file: string): string {
  const f = file.replace(/\\/g, '/')
  return f.toLowerCase().startsWith(root.toLowerCase() + '/') ? f.slice(root.length + 1) : f
}

export function fileIn(config: Pick<Config, 'root' | 'links'>, file: string): string {
  const f = relTo(config.root, file)
  if (!/^([A-Za-z]:)?\//.test(f)) return f
  for (const l of config.links ?? []) {
    const inner = relTo(l.real, f)
    if (inner !== f) return `${l.at}/${inner}`
  }
  return f
}
