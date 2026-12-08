import { configFromFiles, type Config, type ConfigSource, type Finding } from '../../engine'
import { converterNamed } from '../../util/converters'
import type { Host } from './ports'

export const LINT_DIR = '.claude/lint'

function fold(path: string): string {
  const out: string[] = []
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..' && out.length && out[out.length - 1] !== '..') out.pop()
    else out.push(part)
  }
  return out.join('/')
}

export function hostConfig(): ConfigSource<Host> {
  const rootByCwd = new Map<string, { root: string; git: boolean }>()
  const gitTopByCwd = new Map<string, string | undefined>()
  let kept: { root: string; value: Config } | undefined

  async function rootOf(h: Host): Promise<{ root: string; git: boolean } | undefined> {
    let cwd = ''
    try { cwd = String(await h.cwd()).replace(/\\/g, '/').replace(/\/+$/, '') } catch {}
    if (rootByCwd.has(cwd)) return rootByCwd.get(cwd)
    const top = async (at?: string): Promise<string | undefined> => {
      try {
        const r = await (at ? h.run(['git', 'rev-parse', '--show-toplevel'], { cwd: at, timeoutMs: 10000 }) : h.run(['git', 'rev-parse', '--show-toplevel']))
        if (r.exitCode === 0) return String(r.stdout).trim().replace(/\\/g, '/')
      } catch {}
      return undefined
    }
    for (let dir = cwd; dir && dir.includes('/'); dir = dir.slice(0, dir.lastIndexOf('/'))) {
      if (await h.exists(`${dir}/${LINT_DIR}`)) {
        const t = await top(dir)
        const found = { root: dir, git: !!t && t.toLowerCase() === dir.toLowerCase() }
        rootByCwd.set(cwd, found)
        return found
      }
    }
    if (!gitTopByCwd.has(cwd)) gitTopByCwd.set(cwd, await top())
    const t = gitTopByCwd.get(cwd)
    return t ? { root: t, git: true } : undefined
  }

  async function scan(h: Host, base: string, problems: Finding[]): Promise<Map<string, string>> {
    const files = new Map<string, string>()
    const walk = async (dir: string, key: string) => {
      for (const entry of await h.list(dir)) {
        const name = String(entry.name)
        const k = key ? `${key}/${name}` : name
        if (entry.kind === 'dir') {
          if (!name.startsWith('.')) await walk(`${dir}/${name}`, k)
        } else if (entry.kind === 'file' && /\.(toml|json)$/i.test(name)) {
          try {
            files.set(k, String(await h.read(`${dir}/${name}`)))
          } catch (err) {
            problems.push({ id: name, severity: 'warn', text: `設定讀不懂：${k}：${(err as Error).message}` })
          }
        }
      }
    }
    await walk(base, '')
    return files
  }

  async function linksUnder(h: Host, root: string): Promise<{ at: string; real: string }[]> {
    const links: { at: string; real: string }[] = []
    const walk = async (dir: string, key: string, depth: number) => {
      let entries: any[]
      try {
        entries = await h.list(dir)
      } catch {
        return
      }
      for (const entry of entries) {
        const name = String(entry.name)
        if (name.startsWith('.') || name === 'node_modules') continue
        const at = key ? `${key}/${name}` : name
        if (entry.kind === 'other') {
          const s = await h.stat(`${dir}/${name}`, { resolve: true }).catch(() => undefined)
          const real = s?.isLink && s.kind === 'dir' && typeof s.realPath === 'string' ? s.realPath.replace(/\\/g, '/').replace(/\/+$/, '') : ''
          if (real && !(real.toLowerCase() + '/').startsWith(root.toLowerCase() + '/')) links.push({ at, real })
        } else if (entry.kind === 'dir' && depth < 2) await walk(`${dir}/${name}`, at, depth + 1)
      }
    }
    await walk(root, '', 1)
    return links
  }

  return {
    async load(h) {
      const found = await rootOf(h)
      if (!found || !(await h.exists(`${found.root}/${LINT_DIR}`))) return null
      const { root, git } = found
      if (kept && kept.root === root) return kept.value
      const problems: Finding[] = []
      const files = await scan(h, `${root}/${LINT_DIR}`, problems)
      const r = configFromFiles(files, converterNamed)
      let sgconfig = fold(`${LINT_DIR}/${r.settings.sgconfig}`)
      if (sgconfig === '..' || sgconfig.startsWith('../')) {
        problems.push({ id: 'config.toml', severity: 'warn', text: `設定讀不懂：config.toml：[settings] sgconfig 指到專案外面（${r.settings.sgconfig}），改用預設的 sgconfig.yml` })
        sgconfig = `${LINT_DIR}/sgconfig.yml`
      }
      const links = await linksUnder(h, root)
      const value: Config = { root, git, checks: r.checks, problems: [...problems, ...r.problems], sgconfig, ...(links.length ? { links } : {}) }
      kept = { root, value }
      return value
    },
    reload() {
      kept = undefined
    },
    edited(_$, file) {
      const f = file.replace(/\\/g, '/')
      const own = f.startsWith(`${LINT_DIR}/`) && !f.slice(LINT_DIR.length + 1).split('/').some(s => s.startsWith('.'))
      if (own) kept = undefined
      return own
    },
  }
}
