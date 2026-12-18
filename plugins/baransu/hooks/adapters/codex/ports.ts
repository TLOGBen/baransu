import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import type { Ports } from '../../engine'
import { nodePorts, type Hook } from '../process/ports'

const slash = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '')

export function codexTrusts(root: string): boolean {
  const home = slash(process.env.CODEX_HOME || `${homedir()}/.codex`)
  let text: string
  try {
    text = readFileSync(`${home}/config.toml`, 'utf8')
  } catch {
    return false
  }
  const want = slash(root).toLowerCase()
  let table: string | undefined
  for (const line of text.split(/\r?\n/)) {
    const head = /^\s*\[projects\.(?:'([^']*)'|"((?:[^"\\]|\\.)*)")\]\s*$/.exec(line)
    if (head) table = slash(head[1] ?? head[2].replace(/\\\\/g, '\\')).toLowerCase()
    else if (/^\s*\[/.test(line)) table = undefined
    else if (table && /^\s*trust_level\s*=\s*"trusted"/.test(line) && (want === table || want.startsWith(`${table}/`))) return true
  }
  return false
}

export function codexPorts(): Ports<Hook> {
  return nodePorts({ host: 'Codex', trusts: codexTrusts })
}
