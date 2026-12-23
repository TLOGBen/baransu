import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { registerHooks } from 'node:module'

registerHooks({ resolve: (name, from, next) => next(/^\.\.?\/[\w./-]+$/.test(name) && !/\.\w+$/.test(name) ? `${name}.ts` : name, from) })
const ENGINE = new URL('../../../../plugins/baransu/hooks/engine/', import.meta.url)
const { readActs } = await import(new URL('reading.ts', ENGINE).href)
const { destructivePreview } = await import(new URL('shell.ts', ENGINE).href)

const env = new Map(Object.entries(process.env).map(([k, v]) => [process.platform === 'win32' ? k.toUpperCase() : k, v]))
const on = {
  h: null,
  machine: { env: async (_, n) => env.get(process.platform === 'win32' ? n.toUpperCase() : n), os: async () => (process.platform === 'win32' ? 'windows' : process.platform) },
  runner: {
    probe: async (_, p) => (!existsSync(p) ? { kind: 'missing' } : statSync(p).isDirectory() ? { kind: 'dir', entries: readdirSync(p).length } : { kind: 'file' }),
    list: async (_, p) => (existsSync(p) ? readdirSync(p, { withFileTypes: true }).map(e => ({ name: e.name, dir: e.isDirectory() })) : null),
    run: async (_, argv, o) => {
      const r = spawnSync(argv[0], argv.slice(1), { cwd: o.cwd, encoding: 'utf8', env: { ...process.env, ...o.env } })
      return { exitCode: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' }
    },
  },
}
const out = []
for (const [text, cwd, shell] of JSON.parse(readFileSync(process.argv[2], 'utf8'))) {
  const acts = await readActs(on, text, { path: cwd }, shell)
  const places = acts.flatMap(a => a.places ?? []).filter(p => p.path)
  out.push({
    paths: places.filter(p => !p.hole).flatMap(p => (p.found?.length || (p.found && shell === 'ps') ? p.found.map(f => f.name) : [p.path])),
    unknown: places.filter(p => p.hole).map(p => p.hole.text),
    lines: (await destructivePreview(on, cwd, acts)).map(l => l.text),
  })
}
process.stdout.write(JSON.stringify(out))
