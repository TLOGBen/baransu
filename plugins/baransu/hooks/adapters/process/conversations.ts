import type { Lint, LintState, PendingCall } from '../../engine'

export type Own = { calls: Record<string, PendingCall[]> }

export type Ledger<WholeSession extends object, PerConversation extends Own> = {
  lint?: LintState
  session: {} extends WholeSession ? WholeSession : never
  conversations: Record<string, PerConversation>
}

export type AnyLedger = { lint?: LintState; session: object; conversations: Record<string, Own> }

export const MAIN = 'main'

const ABANDONED_AFTER_STEPS = 2

export function hold<H>(lint: Lint<H>, mine: Own, callId: string, calls: PendingCall[]): void {
  for (const p of mine.calls[callId] ?? []) lint.toolAbandoned(p)
  if (calls.length) mine.calls[callId] = calls
  else delete mine.calls[callId]
}

export function take(mine: Own, callId: string): PendingCall[] {
  const calls = mine.calls[callId] ?? []
  delete mine.calls[callId]
  return calls
}

export function releaseStale<H>(lint: Lint<H>, ledger: AnyLedger, steps: Readonly<Record<string, number>>): void {
  for (const mine of Object.values(ledger.conversations)) {
    for (const [callId, calls] of Object.entries(mine.calls)) {
      const stale = calls.filter(p => (steps[p.e.agent ?? 'main'] ?? 0) - p.at.step >= ABANDONED_AFTER_STEPS)
      if (!stale.length) continue
      for (const p of stale) lint.toolAbandoned(p)
      const left = calls.filter(p => !stale.includes(p))
      if (left.length) mine.calls[callId] = left
      else delete mine.calls[callId]
    }
  }
}

export function settle<H>(lint: Lint<H>, mine: Own): void {
  const calls = Object.values(mine.calls).flat()
  mine.calls = {}
  for (const p of calls) lint.toolAbandoned(p)
}

export function end<H>(lint: Lint<H>, ledger: AnyLedger, conversation: string): void {
  const mine = ledger.conversations[conversation]
  if (!mine) return
  delete ledger.conversations[conversation]
  settle(lint, mine)
}
