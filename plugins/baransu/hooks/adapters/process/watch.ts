import { readdirSync, statSync } from 'node:fs'
import type { Lint } from '../../engine'
import { nodeRunner, type Hook } from './ports'

const MAX_SCAN = 5000
async function changedFiles(h: Hook, root: string): Promise<Record<string, number>> {
  const out: Record<string, number> = {}
  const stamp = (file: string) => {
    try {
      out[file] = statSync(`${root}/${file}`).mtimeMs
    } catch {}
  }
  const r = await nodeRunner.run(h, ['git', 'ls-files', '--modified', '--others', '--exclude-standard', '-z'], { cwd: root, timeoutMs: 20000 })
  if (r.exitCode === 0) {
    for (const file of r.stdout.split('\0')) if (file) stamp(file)
    return out
  }
  let seen = 0
  const walk = (dir: string) => {
    let ents
    try {
      ents = readdirSync(`${root}/${dir}`, { withFileTypes: true })
    } catch {
      return
    }
    for (const ent of ents) {
      if (seen >= MAX_SCAN) return
      const rel = dir ? `${dir}/${ent.name}` : ent.name
      if (ent.isDirectory()) {
        if (!ent.name.startsWith('.') && ent.name !== 'node_modules') walk(rel)
      } else if (ent.isFile()) {
        seen++
        stamp(rel)
      }
    }
  }
  walk('')
  return out
}

export async function lookForChanges(h: Hook, lint: Lint<Hook>, saved: { files?: Record<string, number> }) {
  const roots = await lint.watchPaths()
  if (!roots.length) return void (saved.files = undefined)
  const now = await changedFiles(h, roots[0])
  const before = saved.files
  saved.files = now
  if (!before) return
  for (const [file, t] of Object.entries(now)) if (before[file] !== t) await lint.fileChanged({ file, change: file in before ? 'change' : 'add' })
}
