import { expect, test } from 'claude-code/testing'

const ROOT = 'C:/repo'
let FILES: Record<string, string> = {}
let STATE: any
let HIT = ''

const under = (dir: string) => {
  const d = dir.replace(/\\/g, '/').replace(/\/$/, '') + '/'
  const names = new Map<string, 'file' | 'dir'>()
  for (const f of Object.keys(FILES)) if (f.startsWith(d)) {
    const rest = f.slice(d.length).split('/')
    names.set(rest[0], rest.length > 1 ? 'dir' : 'file')
  }
  return names
}
const kindOf = (p: string): 'file' | 'dir' | undefined => {
  const q = p.replace(/\\/g, '/').replace(/\/$/, '')
  if (q in FILES) return 'file'
  return under(q).size ? 'dir' : undefined
}

function kit(on: any) {
  STATE = undefined
  HIT = ''
  FILES = {
    [`${ROOT}/.claude/lint/checks/no-todo.toml`]: `severity = "warn"\nforbid = 'TODO'\nmessage = "no TODO"\nfile = ["*.md"]\n`,
    [`${ROOT}/a.md`]: 'x\n',
  }
  on('fs.exists', (_: any, e: any) => ({ value: kindOf(e.path) !== undefined }))
  on('fs.stat', (_: any, e: any) => {
    const k = kindOf(e.path)
    if (!k) throw new Error('ENOENT')
    return { value: { kind: k, size: 1, mtimeMs: 1 } }
  })
  on('fs.list', (_: any, e: any) => ({ value: [...under(e.path)].map(([name, kind]) => ({ name, kind, size: 1 })) }))
  on('fs.read', (_: any, e: any) => {
    const q = e.path.replace(/\\/g, '/')
    if (!(q in FILES)) throw new Error('ENOENT')
    return { value: FILES[q] }
  })
  on('state.get', () => ({ value: STATE === undefined ? undefined : { value: STATE, version: 1 } }))
  on('state.set', (_: any, e: any) => {
    if (e.key === 'lint') STATE = e.value
    return { value: undefined }
  })
  on('clock.now', () => ({ value: 1000 }))
  on('clock.after', () => ({ value: undefined }))
  on('session.cwd', () => ({ value: ROOT }))
  on('settings.read', () => ({ value: undefined }))
  on('ui.invalidate', () => ({ value: undefined }))
  on('process.run', (_: any, e: any) => {
    const line = e.argv.join(' ')
    if (line === 'git rev-parse --show-toplevel') return { value: { exitCode: 0, stdout: ROOT + '\n', stderr: '' } }
    if (e.argv[0] === 'git' && e.argv[1] === 'grep') return { value: { exitCode: HIT ? 0 : 1, stdout: HIT, stderr: '' } }
    if (e.argv[0] === 'git' && e.argv[1] === 'ls-files') return { value: { exitCode: 0, stdout: 'a.md\n', stderr: '' } }
    return { value: { exitCode: 0, stdout: '', stderr: '' } }
  })
  on('ui.render', ($$: any, e: any) => h($$.ui.resolve(e).Text, null, 'engine row') as any)
  on('skill.prompt', (_: any, e: any) => ({ text: e.text }))
  on('session.append', (_: any, e: any, next: any) => next(e))
}

const CARD = { kind: 'scanWarn', title: 'ran, 1 warn', meta: 'lint · after · Bash · 0 error、1 warn', lines: [{ id: 'x', severity: 'warn', text: 'a finding' }] }
const BASE = { editSeq: 0, reviewedAt: -1, commands: [], spoke: true, held: [], steps: {}, slips: [], tools: 0, textAfterTools: '' }
const OUTCOMES = {
  card: { cards: { c1: CARD }, isRunning: false, isErrored: false },
  held: { cards: { c1: { ...CARD, replace: true } }, isRunning: false, isErrored: true },
  plain: { cards: {}, isRunning: false, isErrored: false },
  running: { cards: { c1: CARD }, isRunning: true, isErrored: false },
} as const

async function texts($: any, surface: string, component: string, props: Record<string, unknown>): Promise<string[]> {
  const ui = await $.ui.mount({ plugin: 'baransu', surface, component, requestId: 'c1', props })
  const all = (await ui.findAll({ type: 'Text' })).map((t: any) => String(t.text))
  await ui.unmount()
  return all
}

for (const surface of ['desktop', 'terminal'] as const)
  for (const display of ['own', 'open', 'folded'] as const)
    for (const outcome of ['card', 'held', 'plain', 'running'] as const)
      test(`${surface} · ${display} · ${outcome}`, async ($, on) => {
        kit(on)
        const o = OUTCOMES[outcome]
        STATE = { ...BASE, cards: o.cards }
        const call = { tool_use_id: 'c1', tool: 'Bash', input: { command: 'ls' }, isRunning: o.isRunning, isErrored: o.isErrored, isInterrupted: false }
        const group = display === 'own' ? [] : await texts($, surface, 'ToolGroup', { calls: [call], isActive: false, isExpanded: display === 'open' })
        const row = display === 'folded' ? [] : await texts($, surface, 'ToolUse', { ...call, output: 'out' })
        const result = display === 'folded' || o.isRunning ? [] : await texts($, surface, 'ToolResult', { tool_use_id: 'c1', tool: 'Bash', output: 'out', isErrored: o.isErrored })
        console.log('SIT', surface, display, outcome, JSON.stringify({ group, row, result }))
        const shows = row.some(t => /^lint · /.test(t))
        if (display !== 'own') expect(group.join('|')).toBe('engine row')
        if (display === 'folded') return
        expect(shows).toBe(outcome === 'card' || outcome === 'held')
        expect(row.includes('engine row')).toBe(true)
        if (outcome === 'held') expect(result.length).toBe(0)
        if (outcome === 'card' || outcome === 'plain') expect(result.join('|')).toBe('engine row')
      })
