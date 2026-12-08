import type { Look } from '../moments'
import type { Machine } from '../ports'
import type { GraphCache, Relations } from './relations'
import { graphCache } from './relations'
import { toRegExp } from './parse'
import type { Occurrence, PushRef, RelationKind } from './types'

export function fixedFiles(at: Occurrence): readonly string[] | undefined {
  switch (at.key) {
    case 'pre:edit': case 'post:edit': case 'around:edit': return [at.file]
    case 'post:file': return at.files
    case 'around:bash': case 'around:agent': case 'around:commit': return at.changed
    default: return undefined
  }
}

export interface Lens {
  readonly at: Occurrence
  universe(): Promise<readonly string[]>
  changed(): Promise<readonly string[]>
  related(via: readonly RelationKind[], depth: number, mode: 'full' | 'oneHop'): Promise<readonly string[]>
  fact(name: string, arg: string | undefined): Promise<boolean | undefined>
  exists(path: string): Promise<boolean>
}

export interface ChangeSource<H> {
  changed(look: Look<H>): Promise<readonly string[]>
}

const gitIn = <H>(look: Look<H>, argv: readonly string[], timeoutMs = 120000) =>
  look.runner.run(look.h, argv, { cwd: look.repo?.top ?? look.config.root, timeoutMs })

function toRoot<H>(look: Look<H>, p: string): string[] {
  const repo = look.repo
  if (!repo) return [p]
  if (repo.rel) return [`${repo.rel}/${p}`]
  const inner = `${repo.inner ?? ''}/`
  return p.toLowerCase().startsWith(inner.toLowerCase()) ? [p.slice(inner.length)] : []
}
const lines = (s: unknown) => String(s ?? '').split(/\0|\r?\n/).filter(Boolean)

export function statusPaths(out: string): string[] {
  const fields = out.split('\0')
  const paths: string[] = []
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i]
    if (f.length < 4) continue
    paths.push(f.slice(3))
    if (/[RC]/.test(f.slice(0, 2))) i++
  }
  return paths
}
const unique = (xs: readonly string[]) => [...new Set(xs)]

export const workingTree: ChangeSource<any> = {
  async changed(look) {
    const r = await gitIn(look, ['git', 'status', '--porcelain', '-z', '--untracked-files=all'])
    if (r.exitCode !== 0) return []
    return unique(statusPaths(String(r.stdout)).flatMap(p => toRoot(look, p)))
  },
}

export const noChange: ChangeSource<any> = {
  changed: async () => [],
}

export const pushRange = (at: { readonly push: { readonly refs: readonly PushRef[] | null } | null }): ChangeSource<any> => ({
  async changed(look) {
    const refs = at.push?.refs
    const ranges = refs ? refs.filter(r => r.src).map(r => `${r.remote}/${r.dst}...${r.src}`) : ['@{u}...HEAD']
    const out: string[] = []
    for (const range of ranges) {
      let r = await gitIn(look, ['git', 'diff', '--name-only', '-z', range])
      if (r.exitCode !== 0) {
        const head = String((await gitIn(look, ['git', 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])).stdout).trim()
        const base = head || 'main'
        r = await gitIn(look, ['git', 'diff', '--name-only', '-z', `${base}...${refs ? range.split('...')[1] : 'HEAD'}`])
      }
      if (r.exitCode === 0) out.push(...lines(r.stdout).flatMap(p => toRoot(look, p)))
    }
    return unique(out)
  },
})

export const editedFile = (files: readonly string[]): ChangeSource<any> => ({ changed: async () => [...files] })

export function changeSourceFor<H>(look: Look<H>, at: Occurrence): ChangeSource<H> {
  const fixed = fixedFiles(at)
  if (fixed) return editedFile(fixed)
  if ('push' in at && at.push) return pushRange(at)
  if (!look.config.git && !look.repo) return noChange
  return workingTree
}

export type FactContext<H> = { readonly look: Look<H>; readonly machine: Machine<H> }

export type Fact = {
  readonly read: <H>(ctx: FactContext<H>, arg: string | undefined) => Promise<boolean | undefined>
  readonly missing?: (arg: string | undefined) => string
}

export const FACTS: Readonly<Record<string, Fact>> = {
  os: {
    async read(ctx, arg) {
      const os = await ctx.machine.os(ctx.look.h)
      return os === undefined ? undefined : os === (arg ?? '').toLowerCase()
    },
  },
  tool: {
    read: (ctx, arg) => (arg ? ctx.machine.onPath(ctx.look.h, arg) : Promise.resolve(undefined)),
    missing: arg => `沒有 ${arg}，這條沒檢查`,
  },
  env: {
    async read(ctx, arg) {
      if (!arg) return undefined
      const eq = arg.indexOf('=')
      const name = eq < 0 ? arg : arg.slice(0, eq)
      const v = await ctx.machine.env(ctx.look.h, name)
      return eq < 0 ? v !== undefined && v !== '' : v === arg.slice(eq + 1)
    },
  },
  branch: {
    async read(ctx, arg) {
      if (!ctx.look.config.git && !ctx.look.repo) return false
      const r = await gitIn(ctx.look, ['git', 'rev-parse', '--abbrev-ref', 'HEAD'], 10000)
      if (r.exitCode !== 0) return undefined
      const b = String(r.stdout).trim()
      if (!arg) return b !== ''
      return arg.startsWith('re:') ? toRegExp(arg.slice(3)).test(b) : b === arg
    },
  },
  git: { read: async ctx => ctx.look.config.git || !!ctx.look.repo },
  exists: {
    async read(ctx, arg) {
      if (!arg) return undefined
      const at = await ctx.look.runner.probe(ctx.look.h, `${ctx.look.config.root}/${arg}`)
      return at.kind === 'unreadable' ? undefined : at.kind !== 'missing'
    },
  },
}

export function openLens<H>(look: Look<H>, at: Occurrence, deps: { machine: Machine<H>; relations: (graphs: GraphCache) => Relations<H> }): Lens {
  const memo = new Map<string, Promise<any>>()
  const once = <T>(key: string, make: () => Promise<T>): Promise<T> => {
    const had = memo.get(key)
    if (had) return had
    const p = make()
    memo.set(key, p)
    p.catch(() => memo.delete(key))
    return p
  }
  const relations = deps.relations(graphCache())
  const lens: Lens = {
    at,
    universe: () =>
      once('universe', async () => {
        const fixed = fixedFiles(at)
        if (fixed) return fixed
        const scope = look.config.git ? ['--untracked'] : ['--no-index', '--exclude-standard']
        const r = await look.runner.run(look.h, ['git', 'grep', '-lIz', ...scope, '-e', '', '--', '.'], { cwd: look.config.root, timeoutMs: 120000 })
        return r.exitCode === 0 || r.exitCode === 1 ? lines(r.stdout).map(p => p.replace(/\\/g, '/')) : []
      }),
    changed: () => once('changed', () => changeSourceFor(look, at).changed(look)),
    related: (via, depth, mode) =>
      once(`related:${[...via].sort().join(',')}:${depth}:${mode}`, async () => {
        const seeds = await lens.changed()
        if (!seeds.length) return []
        const hops = new Map<string, number>()
        for (const kind of via) {
          const found = await relations[kind].expand(look, seeds, depth, mode)
          for (const [p, h] of found) hops.set(p, Math.min(h, hops.get(p) ?? Infinity))
        }
        return [...hops.entries()].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([p]) => p)
      }),
    fact: (name, arg) =>
      once(`fact:${name}:${arg ?? ''}`, async () => {
        const f = FACTS[name]
        return f ? f.read({ look, machine: deps.machine }, arg) : undefined
      }),
    exists: path =>
      once(`exists:${path}`, async () => (await look.runner.probe(look.h, `${look.config.root}/${path}`)).kind !== 'missing'),
  }
  return lens
}
