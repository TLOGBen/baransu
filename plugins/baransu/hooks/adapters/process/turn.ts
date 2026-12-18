import { createEngine, type Lint, type Ports } from '../../engine'
import type { Hook } from './ports'
import { pruneOld, SessionFile, type Kept } from './store'

export type Turn<S extends Kept> = {
  readonly dataDir: string
  readonly session: string
  readonly lockWaitMs: number
  readonly pruneFirst: boolean
  readonly writeFirst: boolean
  readonly deadlineMs: number
  readonly hook: Hook
  readonly ports: Ports<Hook>
  readonly pass: string
  respond(lint: Lint<Hook>, saved: S): Promise<string>
}

let answered = false
export function answerOnce(text: string): void {
  if (answered) return
  answered = true
  process.stdout.write(text)
}

export async function underLock<S extends Kept>(turn: Turn<S>): Promise<void> {
  const started = Date.now()
  if (!(await turn.ports.config.load(turn.hook).catch(() => null))) return answerOnce(turn.pass)
  const file = new SessionFile<S>(turn.dataDir, turn.session)
  if (turn.pruneFirst) pruneOld(turn.dataDir)
  if (!(await file.lock(turn.lockWaitMs))) return answerOnce(turn.pass)
  try {
    const saved = file.read()
    if (saved.lint) turn.hook.saved = saved.lint
    let reply = turn.pass
    try {
      reply = await turn.respond(await createEngine(turn.ports).ready(turn.hook), saved)
    } catch (err) {
      if (process.env.BARANSU_LINT_DEBUG) process.stderr.write(String((err as Error)?.stack ?? err))
      reply = turn.pass
    }
    if (Date.now() - started > turn.deadlineMs || !file.owns()) return answerOnce(turn.pass)
    if (turn.hook.saved) saved.lint = turn.hook.saved
    const write = () => {
      try {
        if (file.owns()) file.write(saved)
      } catch {}
    }
    if (turn.writeFirst) write()
    answerOnce(reply)
    if (!turn.writeFirst) write()
  } finally {
    file.unlock()
  }
}
