import type { Register } from 'claude-code'
import { lintTurnStep, register as lint } from './adapters/claude-code/hooks'

export const register: Register = (on, options) => {
  lint(on, options)
  on('turn.step', async function* ($: any, e: any, next: any) {
    return yield* lintTurnStep($, e, next)
  } as any)
}
