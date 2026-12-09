import { lintOf } from '../instance'
import { drawCard } from './card'

type On = Parameters<import('claude-code').Register>[0]

export function registerView(on: On) {
  on('ui.render', { component: 'ToolUse' }, async ($, e: any, next) => {
    const lint = await lintOf($)
    const id = e.props?.tool_use_id
    const d = lint.cardFor(id)
    const answer = lint.cardFor(`${id}#answer`)
    const agents = id ? lint.agentCardsUnder(id) : []
    if ((!d && !answer && !agents.length) || e.props?.isRunning) return next(e)
    const row = await next(d?.replace ? { ...e, props: { ...e.props, output: '' } } : e)
    const { Box } = $.ui.resolve(e) as any
    return h(Box, { flexDirection: 'column', gap: 1 },
      ...(answer ? [drawCard($, e, answer)] : []), row, ...(d ? [drawCard($, e, d)] : []), ...agents.map(a => drawCard($, e, a))) as any
  })

  on('ui.render', { component: 'ToolResult' }, async ($, e: any, next) => {
    const d = (await lintOf($)).cardFor(e.props?.tool_use_id)
    if (!d?.replace) return next(e)
    const { Box } = $.ui.resolve(e) as any
    return h(Box, null) as any
  })

  on('ui.render', { component: 'UserMessage' }, async ($, e: any, next) => {
    const m = /^\s*\/(?:[\w.-]+:)?([\w.-]+)(\s|$)/.exec(String(e.props?.text ?? ''))
    const lint = await lintOf($)
    const d = lint.cardFor(`typed:#${e.requestId}`) ?? (m ? lint.cardFor(`typed:${m[1]}`) : undefined)
    if (!d) return next(e)
    const row = await next(e)
    const { Box } = $.ui.resolve(e) as any
    return h(Box, { flexDirection: 'column', gap: 1 }, row, drawCard($, e, d)) as any
  })
}
