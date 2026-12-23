import type { Clock, LintState, PathProbe, Runner, RunResult, StateStore } from '../../engine'

export type Dollar = any

export type Host = {
  readonly stateGet: () => Promise<any>
  readonly stateSet: (value: unknown) => unknown
  readonly run: (argv: readonly string[], opts?: { cwd: string; timeoutMs: number; env?: Readonly<Record<string, string>> }) => Promise<any>
  readonly exists: (path: string) => Promise<any>
  readonly stat: (path: string, options?: { resolve: boolean }) => Promise<any>
  readonly list: (path: string) => Promise<any>
  readonly read: (path: string) => Promise<any>
  readonly now: () => Promise<number>
  readonly after: (ms: number, fn: () => void) => unknown
  readonly cwd: () => Promise<any>
  readonly append: (text: string) => Promise<any>
  readonly language: () => Promise<string | undefined>
  readonly invalidate: () => void
  readonly pluginRoot: () => string
}

const STATE_REF = { plugin: 'baransu', key: 'lint' } as const

export function hostOf($: Dollar): Host {
  return {
    stateGet: () => $.state.get(STATE_REF),
    stateSet: value => $.state.set(STATE_REF, value),
    run: (argv, opts) => (opts ? $.process.run(argv, opts) : $.process.run(argv)),
    exists: path => $.fs.exists(path),
    stat: (path, options) => (options ? $.fs.stat(path, options) : $.fs.stat(path)),
    list: path => $.fs.list(path),
    read: path => $.fs.read(path),
    now: () => $.clock.now(),
    after: (ms, fn) => $.clock.after(ms, fn),
    cwd: () => $.session.cwd(),
    append: text => $.session.append({ message: { type: 'system', content: [{ type: 'text', text }] } }),
    language: async () => {
      const v = await $.settings.read({ key: 'language' })
      return typeof v === 'string' && v.trim() ? v.trim() : undefined
    },
    invalidate: () => $.ui.invalidate('ui.render'),
    pluginRoot: () => String($.plugin.root),
  }
}

export const hostState: StateStore<Host> = {
  async load(h) {
    try {
      return (await h.stateGet())?.value as LintState | undefined
    } catch {
      return undefined
    }
  },
  save(h, s) {
    try {
      Promise.resolve(h.stateSet(JSON.parse(JSON.stringify(s)))).catch(() => {})
    } catch {}
  },
}

export const hostRunner: Runner<Host> = {
  async run(h, argv, { cwd, timeoutMs = 120000, env }): Promise<RunResult> {
    try {
      return await h.run(argv, { cwd, timeoutMs, ...(env ? { env } : {}) })
    } catch (err) {
      const message = (err as Error).message
      const missing = (err as any)?.code === 'ENOENT' || /\bENOENT\b/.test(message)
      return { exitCode: -1, stdout: '', stderr: `無法執行：${message}`, ...(missing ? { missing: true as const } : {}) }
    }
  },
  async probe(h, path): Promise<PathProbe> {
    try {
      if (!(await h.exists(path))) return { kind: 'missing' }
      const s = await h.stat(path)
      if (s.kind === 'dir') return { kind: 'dir', entries: (await h.list(path)).length }
      return { kind: 'file' }
    } catch {
      return { kind: 'unreadable' }
    }
  },
  async list(h, path) {
    try {
      return (await h.list(path)).map((e: any) => ({ name: String(e.name), dir: e.kind === 'dir' }))
    } catch {
      return null
    }
  },
  async read(h, path) {
    try {
      if (!(await h.exists(path))) return null
      const r = await h.read(path)
      return typeof r === 'string' ? r : typeof r?.text === 'string' ? r.text : null
    } catch {
      return null
    }
  },
}

export const hostClock: Clock<Host> = {
  async now(h) {
    try {
      return Number(await h.now())
    } catch {
      return Date.now()
    }
  },
  after(h, ms, fn) {
    try {
      h.after(ms, () => {
        try {
          fn()
        } catch {}
      })
    } catch {}
  },
}

export const whatNowSkill = (h: Host): string => `${h.pluginRoot()}/skills/what-now/SKILL.md`
