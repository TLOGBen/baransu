import { linkSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs'
import type { AnyLedger } from './conversations'

const MAX_HOLD_MS = 150_000
const BEAT_MS = 10_000
const MAX_REAP_MS = 10_000

const KEEP_MS = 14 * 24 * 3600_000

export function pruneOld(dir: string) {
  const now = Date.now()
  let names: string[]
  try {
    names = readdirSync(dir)
  } catch {
    return
  }
  for (const n of names) {
    const age = (() => {
      try {
        return now - statSync(`${dir}/${n}`).mtimeMs
      } catch {
        return 0
      }
    })()
    if (n.endsWith('.json') && age > KEEP_MS && !names.includes(`${n.slice(0, -5)}.lock`)) tryUnlink(`${dir}/${n}`)
    else if (/\.\d+(\.\w+)?\.tmp$|\.lock\.\d+\.\w+$/.test(n) && age > 24 * 3600_000) tryUnlink(`${dir}/${n}`)
  }
}

export class SessionFile<L extends AnyLedger> {
  readonly #path: string
  readonly #lock: string
  readonly #token = `${process.pid}:${Math.random().toString(36).slice(2)}`
  #held = false
  #beat: ReturnType<typeof setInterval> | undefined

  constructor(dir: string, session: string) {
    mkdirSync(dir, { recursive: true })
    const safe = session.replace(/[^\w.-]/g, '_') || 'none'
    this.#path = `${dir}/${safe}.json`
    this.#lock = `${dir}/${safe}.lock`
  }

  async lock(waitMs: number): Promise<boolean> {
    const until = Date.now() + waitMs
    for (;;) {
      if (this.#create(this.#lock)) {
        this.#beat = setInterval(() => {
          if (this.owns()) {
            const now = new Date()
            try {
              utimesSync(this.#lock, now, now)
            } catch {}
          }
        }, BEAT_MS)
        this.#beat.unref()
        return (this.#held = true)
      }
      if (this.#stale(this.#lock, MAX_HOLD_MS)) this.#reap()
      else if (Date.now() >= until) return false
      else await new Promise(r => setTimeout(r, 25))
    }
  }

  owns(): boolean {
    return this.#held && readText(this.#lock) === this.#token
  }

  unlock() {
    if (this.#beat) clearInterval(this.#beat)
    if (!this.#held) return
    this.#held = false
    if (readText(this.#lock) === this.#token) tryUnlink(this.#lock)
  }

  read(): L {
    try {
      const { lint, session, conversations } = JSON.parse(readFileSync(this.#path, 'utf8'))
      if (isRecord(session) && isRecord(conversations) && Object.values(conversations).every(c => isRecord(c) && isRecord(c.calls)))
        return { lint, session, conversations } as L
    } catch {}
    return { session: {}, conversations: {} } as L
  }

  write(v: L) {
    const tmp = `${this.#path}.${process.pid}.tmp`
    writeFileSync(tmp, JSON.stringify(v))
    renameSync(tmp, this.#path)
  }

  #create(path: string): boolean {
    const tmp = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}`
    try {
      writeFileSync(tmp, this.#token)
      linkSync(tmp, path)
      return true
    } catch {
      return false
    } finally {
      tryUnlink(tmp)
    }
  }

  #stale(path: string, maxAge: number): boolean {
    let age: number
    try {
      age = Date.now() - statSync(path).mtimeMs
    } catch {
      return false
    }
    if (age > maxAge) return true
    const pid = Number(readText(path).split(':')[0])
    return Number.isInteger(pid) && pid > 0 && !alive(pid)
  }

  #reap() {
    const reap = `${this.#lock}.reap`
    if (!this.#create(reap)) {
      if (this.#stale(reap, MAX_REAP_MS)) tryUnlink(reap)
      return
    }
    try {
      if (this.#stale(this.#lock, MAX_HOLD_MS)) tryUnlink(this.#lock)
    } finally {
      if (readText(reap) === this.#token) tryUnlink(reap)
    }
  }
}

function readText(path: string): string {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return ''
  }
}

function tryUnlink(path: string) {
  try {
    unlinkSync(path)
  } catch {}
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (err: any) {
    return err?.code === 'EPERM'
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}
