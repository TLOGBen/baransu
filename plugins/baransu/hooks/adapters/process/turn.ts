import { createEngine, type Lint, type Ports } from '../../engine'
import type { AnyLedger } from './conversations'
import { stillListening, type Listening } from './listen'
import type { Hook } from './ports'
import { pruneOld, SessionFile } from './store'

export type Turn<L extends AnyLedger> = {
  readonly dataDir: string
  readonly session: string
  readonly listening: Listening
  readonly pruneFirst: boolean
  readonly writeFirst: boolean
  readonly hook: Hook
  readonly ports: Ports<Hook>
  readonly pass: string
  respond(lint: Lint<Hook>, saved: L): Promise<string>
}

let answered = false
export function answerOnce(text: string): void {
  if (answered) return
  answered = true
  process.stdout.write(text)
}

export async function underLock<L extends AnyLedger>(turn: Turn<L>): Promise<void> {
  if (!(await turn.ports.config.load(turn.hook).catch(() => null))) return answerOnce(turn.pass)
  const file = new SessionFile<L>(turn.dataDir, turn.session)
  if (turn.pruneFirst) pruneOld(turn.dataDir)
  if (!(await file.lock(turn.listening.lockWaitMs))) return answerOnce(turn.pass)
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
    if (!stillListening(turn.listening) || !file.owns()) return answerOnce(turn.pass)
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
