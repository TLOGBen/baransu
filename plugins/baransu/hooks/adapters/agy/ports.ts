import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import type { Ports } from '../../engine'
import { slash } from '../process/calls'
import { nodePorts, type Hook } from '../process/ports'

export const AGY_SETTINGS = '.gemini/antigravity-cli/settings.json'

export function trustedWorkspaceCovers(workspace: string, root: string): boolean {
  return workspace === root
}

export function agyTrusts(root: string): boolean {
  let settings: { trustedWorkspaces?: unknown }
  try {
    settings = JSON.parse(readFileSync(`${slash(homedir())}/${AGY_SETTINGS}`, 'utf8'))
  } catch {
    return false
  }
  const listed = Array.isArray(settings?.trustedWorkspaces) ? settings.trustedWorkspaces : []
  const want = slash(root).toLowerCase()
  return listed.some(w => typeof w === 'string' && trustedWorkspaceCovers(slash(w).toLowerCase(), want))
}

export function agyPorts(): Ports<Hook> {
  return nodePorts({ host: 'Antigravity', trusts: agyTrusts })
}
