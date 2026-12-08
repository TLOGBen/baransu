import type { Language, SourceFact, TreeView } from '../../engine/ports'
import { escapeRe, joinPath, stemOf } from './paths'

const EXTS = ['ts', 'tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs']
const SPEC = /(?:\bfrom\s*|^\s*import\s*|\brequire\(\s*|\bimport\(\s*)['"]([^'"]+)['"]/g
const EXPORT = /^\s*export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|interface|type|enum)\s+([A-Za-z_$][\w$]*)/

export const typescript: Language = {
  id: 'typescript',
  exts: EXTS,
  lines: String.raw`(\bfrom\s*['"]|^\s*import\s*['"]|\brequire\(\s*['"]|\bimport\(\s*['"]|^\s*export\s+(default\s+)?(async\s+)?(function|class|const|let|interface|type|enum)\s)`,
  read(_path: string, line: string): readonly SourceFact[] {
    const out: SourceFact[] = []
    for (const m of line.matchAll(SPEC)) out.push({ kind: 'import', spec: m[1] })
    const e = EXPORT.exec(line)
    if (e) out.push({ kind: 'export', name: e[1] })
    return out
  },
  resolve(spec: string, from: string, tree: TreeView): readonly string[] {
    if (!spec.startsWith('.')) return []
    const base = joinPath(from, spec)
    const tries = [base, ...EXTS.map(e => `${base}.${e}`), ...EXTS.map(e => `${base}/index.${e}`)]
    const js = /\.(m|c)?jsx?$/.exec(base)
    if (js) {
      const bare = base.slice(0, -js[0].length)
      tries.push(...['ts', 'tsx', 'mts', 'cts'].map(e => `${bare}.${e}`))
    }
    const hit = tries.find(t => tree.files.has(t))
    return hit ? [hit] : []
  },
  importerPattern(path: string): string | null {
    const stem = stemOf(path)
    const name = stem === 'index' ? (path.split('/').slice(-2, -1)[0] ?? '') : stem
    if (!name) return null
    return String.raw`(\bfrom\s*|^\s*import\s*|\brequire\(\s*|\bimport\(\s*)['"][^'"]*\b` + escapeRe(name) + String.raw`(\.[a-z]+)?(/index(\.[a-z]+)?)?['"]`
  },
}
