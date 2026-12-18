import { readFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export type Listening = { readonly writeUntilMs: number; readonly lockWaitMs: number }

const MAX_LOCK_WAIT_MS = 5000
const MIN_MARGIN_MS = 500

function timeouts(node: unknown, bundleName: string, found: number[]): number[] {
  if (Array.isArray(node)) for (const n of node) timeouts(n, bundleName, found)
  else if (node && typeof node === 'object') {
    const o = node as Record<string, unknown>
    if (typeof o.command === 'string') {
      if (o.command.includes(bundleName) && typeof o.timeout === 'number' && o.timeout > 0) found.push(o.timeout)
    } else for (const v of Object.values(o)) timeouts(v, bundleName, found)
  }
  return found
}

export function registeredSeconds(registration: unknown, event: string, bundleName: string): number | undefined {
  if (!registration || typeof registration !== 'object') return undefined
  const found = Object.values(registration).flatMap(group => timeouts((group as Record<string, unknown> | null)?.[event], bundleName, []))
  return found.length ? Math.min(...found) : undefined
}

export function listening(bundleUrl: string, registrationBesideBundle: string, event: string): Listening | undefined {
  let seconds: number | undefined
  try {
    const bundle = fileURLToPath(bundleUrl)
    seconds = registeredSeconds(JSON.parse(readFileSync(resolve(dirname(bundle), registrationBesideBundle), 'utf8')), event, basename(bundle))
  } catch {
    return undefined
  }
  if (!seconds) return undefined
  const ms = seconds * 1000
  return { writeUntilMs: ms - Math.max(MIN_MARGIN_MS, ms / 6), lockWaitMs: Math.min(MAX_LOCK_WAIT_MS, ms / 2) }
}

export function stillListening(l: Listening): boolean {
  return performance.now() <= l.writeUntilMs
}
