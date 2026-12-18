import { posix } from 'node:path'
import { segments, writesFiles } from '../../engine/shell'

export const slash = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '')
export const absolute = (p: string, cwd: string) => {
  const f = slash(p)
  return posix.normalize(/^([A-Za-z]:)?\//.test(f) ? f : `${cwd}/${f}`)
}

const LOOKS = new Set(['ls', 'dir', 'cat', 'type', 'head', 'tail', 'less', 'more', 'pwd', 'echo', 'wc', 'which', 'where', 'rg', 'grep',
  'get-childitem', 'gci', 'get-content', 'gc', 'get-location', 'select-string', 'sls', 'get-command', 'test-path', 'write-output', 'get-item'])
const GIT_LOOKS = new Set(['status', 'log', 'diff', 'show', 'rev-parse', 'ls-files', 'blame', 'describe', 'grep'])
export function readOnly(command: string): boolean {
  if (writesFiles(command)) return false
  const segs = segments(command).map(s => s.trim()).filter(Boolean)
  return segs.length > 0 && segs.every(s => {
    const w = s.split(/\s+/)
    const prog = (w[0] ?? '').replace(/^.*[\\/]/, '').replace(/\.exe$/i, '').toLowerCase()
    if (prog === 'git') return GIT_LOOKS.has((w.find((x, i) => i > 0 && !x.startsWith('-')) ?? '').toLowerCase())
    return LOOKS.has(prog)
  })
}
