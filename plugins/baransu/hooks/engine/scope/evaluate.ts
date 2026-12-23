import { namesSkill } from '../check'
import { globRe } from './glob'
import type { Check } from '../types'
import type { Lens } from './lens'
import { FACTS } from './lens'
import { TIMING_OF, toRegExp } from './parse'
import type { TimingKey } from '../timing'
import { fixedFiles } from './lens'
import type { ActionKind, Gate, Matcher, Occurrence, PathFilter, Scope, Subject, Targets } from './types'
import { MAX_TARGETS } from './types'

export function actionsOf(at: Occurrence): readonly ActionKind[] {
  if (at.key !== 'pre:bash') return []
  return [
    ...(at.deletes && at.deletes.length ? (['delete'] as const) : []),
    ...(at.worktrees && at.worktrees.length ? (['worktree-remove'] as const) : []),
  ]
}

export function keysOf(at: Occurrence): readonly (TimingKey | 'manual')[] {
  if (at.key === 'pre:commit' && at.push) return ['pre:commit', 'pre:push']
  if (at.key === 'post:commit' && at.push) return ['post:commit', 'post:push']
  return [at.key]
}

const TEXT_ONLY: ReadonlySet<string> = new Set([
  'pre:bash', 'post:bash', 'around:bash', 'post:commit', 'post:push', 'around:commit', 'pre:stop', 'post:agent', 'around:agent',
  'pre:compact', 'post:compact', 'post:retry',
])

function dueKeys(c: Check): readonly (TimingKey | 'manual')[] {
  if (c.on.length) return c.on.map(t => t.key)
  return [...new Set(c.scope.actions.map(a => TIMING_OF[a]))]
}

export function runsAt(c: Check, at: Occurrence): boolean {
  if (c.action.kind === 'builtin') return true
  const acts = c.scope.actions
  if (at.key === 'manual') return acts.length === 0 && c.on.some(t => t.key === 'manual' || !TEXT_ONLY.has(t.key))
  if (at.key === 'pre:skill') return acts.length === 0 && namesSkill(c, at.skill)
  const due = dueKeys(c)
  const keys = keysOf(at)
  if (!due.some(k => keys.includes(k))) return false
  if (c.scope.command && 'command' in at && !toRegExp(c.scope.command).test(at.command)) return false
  if (acts.length === 0) return true
  const is = actionsOf(at)
  return acts.some(a => is.includes(a))
}

export async function admitted(scope: Scope, lens: Lens): Promise<Gate> {
  for (const g of scope.when) {
    const v = await lens.fact(g.name, g.arg)
    const fact = FACTS[g.name]
    if (v === undefined) return { kind: 'skip', say: fact?.missing?.(g.arg) ?? `讀不到「${g.written}」，這條沒檢查` }
    if ((g.negate ? !v : v) === false) {
      return !g.negate && fact?.missing ? { kind: 'skip', say: fact.missing(g.arg) } : { kind: 'skip' }
    }
  }
  return { kind: 'run' }
}

export async function targets(scope: Scope, lens: Lens): Promise<Targets> {
  const edit = fixedFiles(lens.at) !== undefined
  let listed: readonly string[]
  const b = scope.base
  if (b.kind === 'all') {
    if (!edit) {
      const specs = asPathspecs(scope.where, scope.ignores)
      if (specs) return { kind: 'tree', specs }
    }
    listed = await lens.universe()
  } else if (b.kind === 'diff') listed = await lens.changed()
  else listed = edit ? await lens.related(b.via, 1, 'oneHop') : await lens.related(b.via, b.depth, 'full')
  const paths = await keep(scope, lens, listed)
  if (!paths.length) return { kind: 'none' }
  return paths.length > MAX_TARGETS
    ? { kind: 'paths', paths: paths.slice(0, MAX_TARGETS), dropped: paths.length - MAX_TARGETS }
    : { kind: 'paths', paths, dropped: 0 }
}

async function keep(scope: Scope, lens: Lens, listed: readonly string[]): Promise<string[]> {
  const out = listed.filter(p => passes(p, scope.where, scope.ignores))
  if (scope.where.trees.includes('@tla')) {
    for (const p of listed) {
      if (!/\.cfg$/i.test(p) || out.includes(p) || isIgnored(p, scope.ignores)) continue
      const tla = p.replace(/\.cfg$/i, '.tla')
      if (listed.includes(tla) || (await lens.exists(tla))) {
        if (passes(tla, scope.where, scope.ignores)) out.push(p)
      }
    }
  }
  return out
}

export async function selectsAny(scope: Scope, lens: Lens): Promise<boolean> {
  const w = scope.where
  if (!w.folders.length && !w.files.length && !w.exts.length && !w.trees.length) return true
  return (await keep(scope, lens, await lens.universe())).length > 0
}

export async function touches(scope: Scope, lens: Lens): Promise<boolean> {
  return (await keep(scope, lens, await lens.changed())).length > 0
}

export function subjectOf(scope: Scope, at: Occurrence): Subject | undefined {
  const inScope = (p: string) => passes(p, scope.where, scope.ignores)
  switch (at.key) {
    case 'pre:bash': {
      const lines: string[] = []
      if (scope.actions.includes('delete')) lines.push(...(at.deletes ?? []).filter(p => coversScope(p, scope.where, scope.ignores)))
      if (scope.actions.includes('worktree-remove')) lines.push(...(at.worktrees ?? []))
      return { lines: scope.actions.length ? lines : [at.command] }
    }
    case 'post:bash': return { lines: [at.command, at.output] }
    case 'pre:edit': return { lines: inScope(at.file) ? [at.text] : [] }
    case 'around:edit': return { lines: inScope(at.file) ? at.added : [] }
    case 'around:bash': case 'around:agent': return { lines: at.changed.filter(inScope) }
    case 'post:commit': case 'post:push': return { lines: [at.record] }
    case 'around:commit': return { lines: at.commits }
    case 'pre:stop': case 'post:agent': case 'pre:compact': case 'post:compact': case 'post:retry': return { lines: [at.text] }
    default: return undefined
  }
}

const norm = (p: string) => p.replace(/\\/g, '/').replace(/^\.\//, '')
const dirOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '')
const extOf = (p: string) => {
  const base = p.slice(p.lastIndexOf('/') + 1)
  return base.includes('.') ? base.slice(base.lastIndexOf('.') + 1).toLowerCase() : ''
}

function hit(path: string, m: Matcher, as: 'folder' | 'file'): boolean {
  if (m.kind === 'prefix') return (path + (as === 'folder' ? '/' : '')).toLowerCase().startsWith(m.prefix.toLowerCase())
  if (m.kind === 'regex') return toRegExp(m.source).test(as === 'folder' ? dirOf(path) : path)
  const base = path.slice(path.lastIndexOf('/') + 1)
  return globRe(m.glob).test(m.glob.includes('/') ? path : base)
}

function isIgnored(path: string, ignores: readonly Matcher[]): boolean {
  const p = norm(path)
  return ignores.some(m => hit(p, m, m.kind === 'prefix' ? 'folder' : 'file'))
}

export function coversScope(path: string, where: PathFilter, ignores: readonly Matcher[]): boolean {
  const p = norm(path).replace(/\/+$/, '')
  if (passes(p, where, ignores)) return true
  const unscoped = !where.folders.length && !where.files.length && !where.trees.length && !where.exts.length
  if (unscoped) return !isIgnored(p, ignores)
  return where.folders.some(m => m.kind === 'prefix' && (p === '' || p === '.' || m.prefix.toLowerCase().startsWith(`${p.toLowerCase()}/`)))
}

export function passes(path: string, where: PathFilter, ignores: readonly Matcher[]): boolean {
  const p = norm(path)
  if (where.folders.length && !where.folders.some(m => hit(p, m, 'folder'))) return false
  if ((where.files.length || where.trees.length) && !(where.files.some(m => hit(p, m, 'file')) || (where.trees.includes('@tla') && extOf(p) === 'tla')))
    return false
  if (where.exts.length && !where.exts.includes(extOf(p))) return false
  return !isIgnored(p, ignores)
}

export function asPathspecs(where: PathFilter, ignores: readonly Matcher[]): string[] | undefined {
  if (where.trees.length) return undefined
  const kinds = [where.folders.length, where.files.length, where.exts.length].filter(n => n > 0).length
  if (kinds > 1) return undefined
  if ([...where.folders, ...where.files, ...ignores].some(m => m.kind === 'regex')) return undefined
  const glob = (g: string) => (g.includes('/') ? g : `**/${g}`)
  const spec = (m: Matcher) => (m.kind === 'prefix' ? `${m.prefix}**` : m.kind === 'glob' ? glob(m.glob) : '')
  const inc = where.folders.length
    ? where.folders.map(m => `:(glob,icase)${spec(m)}`)
    : where.files.length
      ? where.files.map(m => `:(glob)${spec(m)}`)
      : where.exts.length
        ? where.exts.map(e => `:(glob,icase)**/*.${e}`)
        : ['.']
  return [...inc, ...ignores.map(m => `:(exclude,glob)${spec(m)}`)]
}
