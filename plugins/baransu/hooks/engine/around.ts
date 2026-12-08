import type { Look } from './moments'
import type { Check } from './types'
import { MAX_TARGETS } from './scope/types'

export const MAX_SPANS = 8
export const MAX_EDIT_BYTES = 1 << 20

export type AroundAct = 'edit' | 'bash' | 'commit' | 'agent'

export type Store = { readonly dir: string }

export type EditSnap =
  | { readonly kind: 'edit'; readonly file: string; readonly text: string | null; readonly hash: string | null }
  | { readonly kind: 'too-big'; readonly file: string }
export type TreeSnap = { readonly kind: 'tree'; readonly entries: Readonly<Record<string, string>> }
export type HeadSnap = { readonly kind: 'head'; readonly sha: string }

export type TreeDiff = { readonly changed: readonly string[]; readonly removed: readonly string[] }
export type HeadDiff = { readonly from: string; readonly to: string; readonly commits: readonly string[]; readonly changed: readonly string[] }

export function wantsAround(checks: readonly Check[], act: AroundAct): boolean {
  const key = `around:${act}`
  return checks.some(c => c.on.some(t => t.key === key))
}

const abs = <H>(look: Look<H>, file: string) => (/^([A-Za-z]:)?\//.test(file) ? file : `${look.config.root}/${file}`)
const git = <H>(look: Look<H>, argv: readonly string[]) => look.runner.run(look.h, ['git', ...argv], { cwd: look.config.root, timeoutMs: 30000 })
const lines = (s: string) => String(s).trim().split(/\r?\n/).filter(Boolean)

async function keep<H>(look: Look<H>, store: Store | undefined, paths: readonly string[]): Promise<string[]> {
  if (!paths.length) return []
  if (store) {
    const r = await git(look, [`--git-dir=${store.dir}`, 'hash-object', '-w', '--', ...paths])
    const out = r.exitCode === 0 ? lines(r.stdout) : []
    if (out.length === paths.length) return out
  }
  const r = await git(look, ['hash-object', '--', ...paths])
  const out = r.exitCode === 0 ? lines(r.stdout) : []
  return paths.map((_, i) => (out[i] ? `?${out[i]}` : ''))
}
const unknown = (hash: string) => hash === '' || hash.startsWith('?')

export async function snapEdit<H>(look: Look<H>, file: string, store: Store | undefined): Promise<EditSnap> {
  const text = await look.runner.read(look.h, abs(look, file))
  if (text !== null && text.length > MAX_EDIT_BYTES) return { kind: 'too-big', file }
  const [hash] = text === null ? [''] : await keep(look, store, [abs(look, file)])
  return { kind: 'edit', file, text, hash: text === null ? '' : unknown(hash) ? null : hash }
}

export async function snapTree<H>(look: Look<H>, store: Store | undefined): Promise<TreeSnap> {
  if (!look.config.git) return { kind: 'tree', entries: {} }
  const st = await git(look, ['status', '--porcelain', '-z', '--untracked-files=all'])
  if (st.exitCode !== 0) return { kind: 'tree', entries: {} }
  const paths: string[] = []
  const parts = String(st.stdout).split('\0')
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]
    if (p.length < 4) continue
    const code = p.slice(0, 2)
    paths.push(p.slice(3))
    if (code[0] === 'R' || code[0] === 'C') i++
  }
  const entries: Record<string, string> = {}
  const present: string[] = []
  for (const p of paths.slice(0, MAX_TARGETS)) {
    if ((await look.runner.probe(look.h, abs(look, p))).kind === 'file') present.push(p)
    else entries[p] = 'missing'
  }
  const hashes = await keep(look, store, present)
  present.forEach((p, i) => (entries[p] = hashes[i] || '?'))
  return { kind: 'tree', entries }
}

export async function snapHead<H>(look: Look<H>): Promise<HeadSnap> {
  const r = await git(look, ['rev-parse', 'HEAD'])
  return { kind: 'head', sha: r.exitCode === 0 ? String(r.stdout).trim() : '' }
}

export function addedLines(before: string | null, after: string | null): string[] {
  const count = new Map<string, number>()
  for (const l of (before ?? '').split(/\r?\n/)) count.set(l, (count.get(l) ?? 0) + 1)
  const out: string[] = []
  for (const l of (after ?? '').split(/\r?\n/)) {
    const n = count.get(l) ?? 0
    if (n > 0) count.set(l, n - 1)
    else if (l !== '') out.push(l)
  }
  return out
}

export async function diffTree<H>(look: Look<H>, before: TreeSnap, store: Store | undefined): Promise<TreeDiff> {
  const after = await snapTree(look, store)
  const changed: string[] = []
  const removed: string[] = []
  for (const [p, hash] of Object.entries(after.entries)) {
    if (before.entries[p] === hash) continue
    if (hash === 'missing') removed.push(p)
    else changed.push(p)
  }
  for (const p of Object.keys(before.entries)) {
    if (p in after.entries) continue
    if ((await look.runner.probe(look.h, abs(look, p))).kind === 'missing') removed.push(p)
    else changed.push(p)
  }
  return { changed, removed }
}

export async function diffHead<H>(look: Look<H>, before: HeadSnap): Promise<HeadDiff> {
  const now = await snapHead(look)
  if (!before.sha || !now.sha || before.sha === now.sha) return { from: before.sha, to: now.sha, commits: [], changed: [] }
  const range = `${before.sha}..${now.sha}`
  const commits = lines((await git(look, ['log', '--format=%s', range])).stdout)
  const changed = lines((await git(look, ['diff', '--name-only', before.sha, now.sha])).stdout)
  return { from: before.sha, to: now.sha, commits, changed }
}

async function blobAt<H>(look: Look<H>, rev: string, path: string): Promise<string> {
  const r = await git(look, ['rev-parse', '--verify', '--quiet', `${rev}:${path}`])
  return r.exitCode === 0 ? String(r.stdout).trim() : ''
}

export const treeBefore = <H>(look: Look<H>, snap: TreeSnap) => async (path: string): Promise<string | null> => {
  const h = snap.entries[path]
  if (h === 'missing') return ''
  if (h === '?' || h?.startsWith('?')) return null
  return h || blobAt(look, 'HEAD', path)
}
export const headBefore = <H>(look: Look<H>, snap: HeadSnap) => (path: string): Promise<string> => blobAt(look, snap.sha, path)

export async function aroundEnv<H>(look: Look<H>, changed: readonly string[], before: (path: string) => Promise<string | null>, wanted: boolean, store: Store | undefined): Promise<Record<string, string>> {
  const env: Record<string, string> = { LINT_CHANGED: changed.join('\n') }
  if (!wanted) return env
  const rows: string[] = []
  let known = true
  for (const p of changed.slice(0, MAX_TARGETS)) {
    const b = await before(p)
    if (b === null) known = false
    rows.push(`${p}\t${b ?? ''}`)
  }
  let project = ''
  if (look.config.git) {
    const r = await git(look, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
    if (r.exitCode === 0) project = String(r.stdout).trim()
  }
  const dir = store?.dir ?? project
  if (known && dir) env.LINT_BEFORE = rows.join('\n')
  if (dir) env.LINT_GIT_DIR = dir
  if (store && project) env.GIT_ALTERNATE_OBJECT_DIRECTORIES = `${project}/objects`
  return env
}
