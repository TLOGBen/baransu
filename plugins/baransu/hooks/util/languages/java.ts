import type { Language, SourceFact, TreeView } from '../../engine/ports'
import { escapeRe, stemOf } from './paths'

const IMPORT = /^\s*import\s+(static\s+)?([\w.]+?)(\.\*)?\s*;/
const PACKAGE = /^\s*package\s+([\w.]+)\s*;/
const TYPE = /^\s*public\s+(?:(?:final|abstract|sealed)\s+)*(?:class|interface|enum|record)\s+(\w+)/

export const java: Language = {
  id: 'java',
  exts: ['java'],
  lines: String.raw`^\s*(import\s+(static\s+)?[\w.]+(\.\*)?\s*;|package\s+[\w.]+\s*;|public\s+(final\s+|abstract\s+|sealed\s+)*(class|interface|enum|record)\s+\w)`,
  read(_path: string, line: string): readonly SourceFact[] {
    const i = IMPORT.exec(line)
    if (i) {
      if (i[3]) return [{ kind: 'import', spec: `${i[2]}.*` }]
      const spec = i[1] ? i[2].slice(0, Math.max(0, i[2].lastIndexOf('.'))) : i[2]
      return spec ? [{ kind: 'import', spec }] : []
    }
    const p = PACKAGE.exec(line)
    if (p) return [{ kind: 'declare', name: p[1] }]
    const t = TYPE.exec(line)
    return t ? [{ kind: 'export', name: t[1] }] : []
  },
  resolve(spec: string, from: string, tree: TreeView): readonly string[] {
    if (spec.endsWith('.*')) return (tree.declared.get(spec.slice(0, -2)) ?? []).filter(f => f !== from)
    const segs = spec.split('.')
    for (let k = segs.length - 1; k >= 1; k--) {
      const pkg = segs.slice(0, k).join('.')
      const hit = (tree.declared.get(pkg) ?? []).filter(f => f !== from && stemOf(f) === segs[k])
      if (hit.length) return hit
    }
    return []
  },
  importerPattern(path: string, ownFacts: readonly SourceFact[]): string | null {
    const pkg = ownFacts.find(f => f.kind === 'declare')
    if (!pkg || pkg.kind !== 'declare') return null
    return String.raw`^\s*import\s+(static\s+)?` + escapeRe(pkg.name) + String.raw`\.(` + escapeRe(stemOf(path)) + String.raw`\b|\*)`
  },
}
