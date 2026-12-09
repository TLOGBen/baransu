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

const row = ($: any, uuid: string, name: string) =>
  $.session.append({
    message: { type: 'user', role: 'user', content: [{ type: 'text', text: `<command-message>${name}</command-message>\n<command-name>/${name}</command-name>\n<command-args></command-args>` }] },
    door: 'command', origin: { kind: 'person' }, uuid,
  })
const prompt = ($: any, name: string) => $.skill.prompt({ skill: name, text: 'body', frontmatter: {}, source: 'plugin' })

async function drawn($: any, uuid: string, text: string): Promise<string[]> {
  const ui = await $.ui.mount({ plugin: 'baransu', surface: 'terminal', component: 'UserMessage', requestId: uuid, props: { text, origin: { kind: 'person' }, isExpanded: true } })
  const all = (await ui.findAll({ type: 'Text' })).map((t: any) => String(t.text))
  await ui.unmount()
  return all
}

for (const order of ['row-first', 'prompt-first'] as const) {
  test(`two typed /lint, ${order}: each message keeps its own card`, async ($, on) => {
    kit(on)
    const once = async (uuid: string) => {
      if (order === 'row-first') { await row($, uuid, 'baransu:lint'); await prompt($, 'baransu:lint') }
      else { await prompt($, 'baransu:lint'); await row($, uuid, 'baransu:lint') }
    }
    HIT = 'a.md:1:TODO one\n'
    await once('u1')
    const first = await drawn($, 'u1', '/baransu:lint')
    delete FILES[`${ROOT}/.claude/lint/checks/no-todo.toml`]
    FILES[`${ROOT}/.claude/lint/config.toml`] = ''
    await once('u2')
    const again = await drawn($, 'u1', '/baransu:lint')
    const second = await drawn($, 'u2', '/baransu:lint')
    console.log('SIT', order, JSON.stringify({ keys: Object.keys(STATE.cards), first, again, second }))
    expect(first.some(t => /^lint · /.test(t))).toBe(true)
    expect(second.some(t => /^lint · /.test(t))).toBe(true)
    expect(again.join('|')).toBe(first.join('|'))
    expect(second.join('|') === first.join('|')).toBe(false)
  })
}

test('a typed skill that leaves no card draws none', async ($, on) => {
  kit(on)
  await row($, 'u9', 'help')
  expect((await drawn($, 'u9', '/help')).join('|')).toBe('engine row')
})
