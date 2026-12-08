import type { Language, SourceFact, TreeView } from '../../engine/ports'
import { escapeRe, stemOf } from './paths'

const USING = /^\s*(?:global\s+)?using\s+(?:static\s+)?(?:\w+\s*=\s*)?([\w.]+)\s*;/
const NAMESPACE = /^\s*namespace\s+([\w.]+)/
const TYPE = /^\s*(?:public|internal)\s+(?:(?:sealed|static|abstract|partial)\s+)*(?:class|record|interface|enum|struct)\s+(\w+)/

export const csharp: Language = {
  id: 'csharp',
  exts: ['cs'],
  lines: String.raw`^\s*((global\s+)?using\s+(static\s+)?[\w.=\s]+;|namespace\s+[\w.]+|(public|internal)\s+(sealed\s+|static\s+|abstract\s+|partial\s+)*(class|record|interface|enum|struct)\s+\w)`,
  read(_path: string, line: string): readonly SourceFact[] {
    const u = USING.exec(line)
    if (u) return [{ kind: 'import', spec: u[1] }]
    const n = NAMESPACE.exec(line)
    if (n) return [{ kind: 'declare', name: n[1] }]
    const t = TYPE.exec(line)
    return t ? [{ kind: 'export', name: t[1] }] : []
  },
  resolve(spec: string, from: string, tree: TreeView): readonly string[] {
    const files = tree.declared.get(spec)
    if (files) return files.filter(f => f !== from)
    const dot = spec.lastIndexOf('.')
    if (dot < 0) return []
    const type = spec.slice(dot + 1)
    return (tree.declared.get(spec.slice(0, dot)) ?? []).filter(f => f !== from && stemOf(f) === type)
  },
  importerPattern(_path: string, ownFacts: readonly SourceFact[]): string | null {
    const ns = ownFacts.find(f => f.kind === 'declare')
    if (!ns || ns.kind !== 'declare') return null
    return String.raw`^\s*(global\s+)?using\s+(static\s+)?(\w+\s*=\s*)?` + escapeRe(ns.name) + String.raw`(\.\w+)?\s*;`
  },
}
