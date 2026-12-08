import type { Finding, Severity } from './types'

export type Side = 'pre' | 'post' | 'around' | 'after'
export type Act = 'edit' | 'bash' | 'commit' | 'push' | 'skill' | 'stop' | 'agent' | 'compact' | 'file' | 'retry'

export type Verdict = { readonly gate: 'pass' | 'hold' | 'hold-once'; readonly tell: 'fix' | 'redo' | 'line' | 'card' }
export const INVALID = 'invalid' as const
export type Row = { readonly [S in Severity]: Verdict | typeof INVALID }

const v = (gate: Verdict['gate'], tell: Verdict['tell']): Verdict => ({ gate, tell })

const PRE: Row = { error: v('hold', 'line'), check: v('hold-once', 'line'), retry: v('pass', 'redo'), warn: v('pass', 'line'), info: v('pass', 'card') }
const POST: Row = { error: v('pass', 'fix'), check: INVALID, retry: v('pass', 'redo'), warn: v('pass', 'line'), info: v('pass', 'card') }
const TELL: Row = { error: INVALID, check: INVALID, retry: INVALID, warn: v('pass', 'line'), info: v('pass', 'card') }

export const TABLE = {
  'pre:edit': PRE,
  'post:edit': POST,
  'around:edit': POST,
  'pre:bash': PRE,
  'post:bash': POST,
  'around:bash': POST,
  'pre:commit': PRE,
  'post:commit': POST,
  'around:commit': POST,
  'pre:push': PRE,
  'post:push': POST,
  'pre:skill': { ...PRE, check: INVALID, retry: INVALID },
  'pre:stop': { ...PRE, retry: v('hold-once', 'redo') },
  'post:agent': TELL,
  'around:agent': TELL,
  'pre:compact': TELL,
  'post:compact': { ...POST, retry: INVALID },
  'post:file': { ...TELL, error: v('pass', 'line') },
  'post:retry': { ...POST, retry: INVALID, warn: v('pass', 'card') },
  'after:edit': TELL,
  'after:bash': TELL,
  'after:commit': TELL,
  'after:push': TELL,
} as const satisfies Record<string, Row>

export type TimingKey = keyof typeof TABLE
export type AfterKey = Extract<TimingKey, `after:${string}`>

export const STOP_HOLDS = 3
export const MIN_AFTER_MS = 60_000

export type Timing = { readonly written: string } & (
  | { readonly key: Exclude<TimingKey, 'pre:skill' | AfterKey> }
  | { readonly key: 'pre:skill'; readonly skill: string }
  | { readonly key: AfterKey; readonly ms: number }
  | { readonly key: 'manual' }
)

const OLD = new Set(['edit', 'bash', 'commit', 'done', 'reply'])
const UNIT: Record<string, number> = { s: 1000, m: 60_000, h: 3_600_000 }

export function parseTiming(written: string): { ok: true; timing: Timing } | { ok: false; problem: string } {
  const w = written.trim()
  if (w === 'manual') return { ok: true, timing: { key: 'manual', written: w } }
  if (OLD.has(w) || /^skill:/.test(w)) return { ok: false, problem: `舊寫法「${w}」：跑 /lint sync 換成 pre／post／around` }
  if (!w.includes(':')) return { ok: false, problem: `「${w}」看不懂：要寫成 pre／post／around／after:<動作>，例如 pre:bash` }
  const [side, act, ...rest] = w.split(':')
  const key = `${side}:${act}`
  if (!Object.hasOwn(TABLE, key)) return { ok: false, problem: `沒有「${key}」這個時機` }
  const arg = rest.join(':')
  if (key === 'pre:skill') {
    if (!arg) return { ok: false, problem: 'pre:skill 要寫 skill 名字，例如 pre:skill:wrap' }
    return { ok: true, timing: { key, skill: arg, written: w } }
  }
  if (side === 'after') {
    const m = /^(\d+)(s|m|h)$/.exec(arg)
    if (!m) return { ok: false, problem: `${key} 要寫等多久，例如 ${key}:10m` }
    const ms = Number(m[1]) * UNIT[m[2]]
    if (ms < MIN_AFTER_MS) return { ok: false, problem: `${key} 至少要等 1 分鐘` }
    return { ok: true, timing: { key: key as AfterKey, ms, written: w } }
  }
  if (arg) return { ok: false, problem: `${key} 後面不接參數：「${w}」` }
  return { ok: true, timing: { key, written: w } as Timing }
}

export function verdictOf(key: TimingKey | 'manual', severity: Severity): Verdict | typeof INVALID {
  return key === 'manual' ? PRE[severity] : TABLE[key][severity]
}

export const timingText = (t: Timing): string => t.written

const severityOf = (f: Finding): Severity => (f.severity === 'note' ? (f.quiet ? 'info' : 'warn') : f.severity)

export type Settled = {
  readonly gate: Verdict['gate']
  readonly fix: readonly Finding[]
  readonly redo: readonly Finding[]
  readonly line: readonly Finding[]
  readonly card: readonly Finding[]
}

const RANK: Record<Verdict['gate'], number> = { pass: 0, 'hold-once': 1, hold: 2 }

export function settle(key: TimingKey | 'manual', findings: readonly Finding[]): Settled {
  let gate: Verdict['gate'] = 'pass'
  const out = { fix: [] as Finding[], redo: [] as Finding[], line: [] as Finding[], card: [] as Finding[] }
  for (const f of findings) {
    const cell = verdictOf(key, severityOf(f))
    const c = cell === INVALID ? v('pass', 'line') : cell
    if (RANK[c.gate] > RANK[gate]) gate = c.gate
    if (c.tell !== 'card') out[c.tell].push(f)
    out.card.push(f)
  }
  return { gate, ...out }
}
