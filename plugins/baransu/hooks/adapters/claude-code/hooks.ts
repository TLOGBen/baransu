import type { Register } from 'claude-code'
import { engine } from './instance'
import { hostOf, type Dollar } from './ports'
import { registerView } from './view/hooks'
import {
  actorOf, agentStopEvent, appendedReply, compactSummary, droppedPrompt, fileChangedEvent, isLintTool, outcomeOf, promptEvent,
  skillEvent, stopEvent, stopResult, streamedText, tap, toolEvent, toolResult, turnEndEvent, turnStartEvent, withContext,
} from './translate'

async function cwdOf($: Dollar): Promise<string> {
  try { return String(await $.session.cwd()) } catch { return '' }
}

export async function* lintTurnStep($: any, e: any, next: any): any {
  const lint = await engine.ready(hostOf($))
  lint.stepBegan(actorOf(e))
  return yield* tap(next(e), chunk => {
    const said = streamedText(e, chunk)
    if (said) lint.textStreamed(said)
  })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await (await engine.ready(hostOf($))).sessionStarted()
    return result
  })

  on('prompt.compose', async ($, e, next) => {
    const result = await next(e)
    let add: { id: string; text: string; scope: 'session' }[] = []
    try {
      add = (await (await engine.ready(hostOf($))).systemNotes()).map(n => ({ ...n, scope: 'session' as const }))
    } catch {}
    return add.length ? { ...result, sections: [...result.sections, ...add] } : result
  })

  on('classic.SessionStart', async ($, e: any, next) => {
    const r: any = await next(e)
    let paths: readonly string[] = []
    try {
      paths = await (await engine.ready(hostOf($))).watchPaths()
    } catch {}
    return paths.length ? { ...r, watchPaths: [...(r?.watchPaths ?? []), ...paths] } : r
  })

  on('classic.Stop', async ($, e: any, next) => {
    const r: any = await next(e)
    const v = await (await engine.ready(hostOf($))).stopping(stopEvent(e))
    return stopResult(r, v)
  }).catch(($, e, next) => next(e))

  on('agent.spawn', async ($, e: any, next) => {
    const r: any = await next(e)
    if (r?.agentId) await (await engine.ready(hostOf($))).agentStarted({ agent: String(r.agentId), agentType: String(e.subagentType ?? ''), ...(e.tool_use_id ? { callId: String(e.tool_use_id) } : {}) })
    return r
  }).catch(($, e, next) => next(e))

  on('classic.SubagentStop', async ($, e: any, next) => {
    const r = await next(e)
    await (await engine.ready(hostOf($))).agentStopped(agentStopEvent(e))
    return r
  }).catch(($, e, next) => next(e))

  on('classic.FileChanged', async ($, e: any, next) => {
    const r = await next(e)
    const ev = fileChangedEvent(e)
    if (ev) await (await engine.ready(hostOf($))).fileChanged(ev)
    return r
  }).catch(($, e, next) => next(e))

  on('session.compact', async ($, e: any, next) => {
    if (e.agentId || e.trigger === 'precompute') return next(e)
    const lint = await engine.ready(hostOf($))
    return lint.compacting(
      { instructions: String(e.instructions ?? '') },
      instructions => next(instructions ? { ...e, instructions } : e),
      (r: any) => !!r?.skip,
      compactSummary,
    ) as any
  }).catch(($, e, next) => next(e))

  on('prompt.submit', async ($, e, next) => {
    const ev = promptEvent(e)
    if (!ev) return next(e)
    const lint = await engine.ready(hostOf($))
    return lint.promptSubmit(ev, notes => next(withContext(e, notes)), droppedPrompt)
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    await (await engine.ready(hostOf($))).turnCompleted(turnEndEvent(e))
    return result
  })

  on('turn.start', async ($, e, next) => {
    ;(await engine.ready(hostOf($))).turnStarted(turnStartEvent(e))
    return next(e)
  })

  on('session.end', async ($, e: any, next) => {
    if (e.reason === 'clear') (await engine.ready(hostOf($))).cleared()
    return next(e)
  })

  on('session.append', async ($, e, next) => {
    const reply = appendedReply(e)
    if (reply) await (await engine.ready(hostOf($))).replyAppended(reply)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('tool.call', async ($, e: any, next) => {
    if (e.tool === 'Skill' && e.tool_use_id && typeof e.skill === 'string') {
      const lint = await engine.ready(hostOf($))
      const name = e.skill.replace(/^\//, '')
      lint.skillCalling(name, String(e.tool_use_id))
      try {
        return await next(e)
      } finally {
        lint.skillCalling(name, undefined)
      }
    }
    if (!isLintTool(e)) return next(e)
    const ev = toolEvent(e, await cwdOf($))
    if (!ev) return next(e)
    const lint = await engine.ready(hostOf($))
    return toolResult(await lint.toolCall(ev, () => next(e), outcomeOf)) as any
  }).catch(($, e, next) => next(e))

  registerView(on)

  on('session.append', { door: 'command' }, async ($, e: any, next) => {
    const content = e.message?.content
    const text = typeof content === 'string' ? content : Array.isArray(content) ? content.map((b: any) => String(b?.text ?? '')).join('\n') : ''
    const m = /<command-name>\/?([\w.:-]+)<\/command-name>/.exec(text)
    if (m && !e.agentId && e.uuid) (await engine.ready(hostOf($))).typedRow(m[1], String(e.uuid))
    return next(e)
  }).catch(($, e, next) => next(e))

  on('skill.prompt', async ($, e, next) => {
    const result = await next(e)
    const ev = skillEvent(e)
    if (!ev) return result
    const preface = await (await engine.ready(hostOf($))).skillPrompt(ev)
    return preface ? { ...result, text: `${preface.text}\n\n${result.text}` } : result
  })
}
