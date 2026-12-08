import { relTo } from './check'
import type { Runner } from './ports'
import type { PathRow } from './types'

const GIT_WRITE = /\bgit\b[^|;&\n]*\b(commit|push)\b/

function program(word: string | undefined): string {
  return (word ?? '').replace(/^\(+/, '').toLowerCase().replace(/\.exe$/, '')
}

export function withoutBodies(command: string): string {
  let out = ''
  let quote = ''
  let arith = 0
  const bodies: { end: string; tabs: boolean }[] = []
  for (let i = 0; i < command.length; i++) {
    const ch = command[i]
    if (quote) {
      if (ch === quote) quote = ''
      out += ch
    } else if ((ch === '(' && command[i + 1] === '(') || (ch === ')' && command[i + 1] === ')' && arith > 0)) {
      arith += ch === '(' ? 1 : -1
      out += ch + ch
      i++
    } else if (ch === '@' && (command[i + 1] === "'" || command[i + 1] === '"') && /^[ \t]*\r?\n/.test(command.slice(i + 2))) {
      const close = command.slice(i + 2).search(command[i + 1] === "'" ? /\n'@/ : /\n"@/)
      out += "''"
      i = close === -1 ? command.length : i + 2 + close + 2
    } else if (ch === '"' || ch === "'") {
      quote = ch
      out += ch
    } else if (arith === 0 && ch === '<' && command[i + 1] === '<' && command[i + 2] !== '<' && command[i - 1] !== '<') {
      const m = /^<<(-?)[ \t]*(?:'([^'\n]*)'|"([^"\n]*)"|\\?([^\s;&|<>()'"`]+))/.exec(command.slice(i))
      if (m) bodies.push({ end: m[2] ?? m[3] ?? m[4], tabs: m[1] === '-' })
      const taken = m ? m[0] : ch
      out += taken
      i += taken.length - 1
    } else if (ch === '\n' && bodies.length) {
      let j = i + 1
      for (const { end, tabs } of bodies.splice(0)) {
        while (j < command.length) {
          const nl = command.indexOf('\n', j)
          const line = command.slice(j, nl === -1 ? command.length : nl).replace(/\r$/, '')
          j = nl === -1 ? command.length : nl + 1
          if ((tabs ? line.replace(/^\t+/, '') : line) === end) break
        }
      }
      out += '\n'
      i = j - 1
    } else out += ch
  }
  return out
}

export function segments(command: string): string[] {
  const text = withoutBodies(command)
  const out: string[] = []
  let cur = ''
  let quote = ''
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quote) {
      if (ch === quote) quote = ''
      cur += ch
    } else if (ch === '"' || ch === "'") {
      quote = ch
      cur += ch
    } else if (ch === ';' || ch === '\n' || ch === '|' || (ch === '&' && text[i + 1] === '&')) {
      if (ch === '&' || (ch === '|' && text[i + 1] === '|')) i++
      out.push(cur)
      cur = ''
    } else cur += ch
  }
  out.push(cur)
  return out
}

export function writesFiles(command: string): boolean {
  const unquoted = withoutBodies(command).replace(/"[^"]*"|'[^']*'/g, '""')
  return /\bsed\s+(-[a-zA-Z]*i|--in-place)|\btee\b|\b(Set-Content|Add-Content|Out-File)\b|\bgit\s+apply\b|\bpatch\s/i.test(unquoted) ||
    /(^|[^0-9&>])>>?\s*(?!&|\/dev\/null|\$null\b|nul\b)[^\s|;&]/i.test(unquoted)
}

export function isGitWrite(command: string): boolean {
  return gitWrites(command).length > 0
}

export function gitWrites(command: string): ('commit' | 'push')[] {
  if (!GIT_WRITE.test(command)) return []
  const out = new Set<'commit' | 'push'>()
  for (const seg of segments(command)) {
    let w = bare(words(seg.trim()))
    while (w.length && /^(do|then|else|elif|\{|!|\(+)$/.test(w[0])) w = bare(w.slice(1))
    if (!w.length) continue
    const cmd = program(w[0])
    const flag = w.findIndex(x => /^(-c|-command|\/c)$/i.test(x))
    if (['bash', 'sh', 'zsh', 'pwsh', 'powershell', 'cmd'].includes(cmd) && flag > 0 && w[flag + 1]) {
      for (const x of gitWrites(w[flag + 1])) out.add(x)
      continue
    }
    if (cmd !== 'git') continue
    let i = 1
    while (i < w.length && (w[i] === '-C' || w[i] === '-c' || w[i] === '--git-dir' || w[i] === '--work-tree')) i += 2
    while (i < w.length && w[i].startsWith('-')) i++
    if (w[i] === 'commit' || w[i] === 'push') out.add(w[i] as 'commit' | 'push')
  }
  return (['commit', 'push'] as const).filter(x => out.has(x))
}

export function pushRefs(command: string): { remote: string; src: string; dst: string }[] | null {
  const m = /\bgit(?:\s+-C\s+\S+)?\s+push\b([^\n|;&]*)/.exec(withoutBodies(command))
  if (!m) return null
  const args = m[1].trim().split(/\s+/).filter(t => t && !t.startsWith('-')).map(t => t.replace(/^["']|["']$/g, ''))
  if (args.length < 2) return null
  const [remote, ...specs] = args
  const out: { remote: string; src: string; dst: string }[] = []
  for (const spec of specs) {
    const s = spec.replace(/^\+/, '')
    const [src, dst = src] = s.includes(':') ? s.split(':', 2) : [s, s]
    if (!src) continue
    out.push({ remote, src, dst: dst.replace(/^refs\/heads\//, '') })
  }
  return out
}

export function commitDirs(command: string, cwd: string): (string | null)[] {
  let dir: string | null = cwd.replace(/\\/g, '/').replace(/\/+$/, '')
  const resolve = (from: string | null, to: string): string | null => {
    let t = to.replace(/\\/g, '/')
    if (from === null || t === '-' || /[~$%]/.test(t)) return null
    t = t.replace(/^\/([A-Za-z])(\/|$)/, (_, d, s) => `${d.toUpperCase()}:${s || '/'}`)
    const out: string[] = []
    for (const p of (/^([A-Za-z]:)?\//.test(t) ? t : `${from}/${t}`).split('/')) {
      if (p === '..') { if (out.length > 1) out.pop() } else if (p !== '.' && (p !== '' || out.length === 0)) out.push(p)
    }
    return out.join('/').replace(/\/+$/, '') || '/'
  }
  const target = (w: string[]): string | undefined => {
    for (let i = 1; i < w.length; i++) {
      if (/^-(Path|LiteralPath)$/i.test(w[i])) return w[i + 1]
      if (!w[i].startsWith('-') || w[i] === '-') return w[i]
    }
    return undefined
  }
  const dirs: (string | null)[] = []
  let outside: string | null = dir
  let depth = 0
  for (const seg of segments(command)) {
    const opens = (seg.match(/^\s*\(+/)?.[0].match(/\(/g) ?? []).length
    const closes = (seg.match(/\)+\s*$/)?.[0].match(/\)/g) ?? []).length
    if (opens && depth === 0) outside = dir
    depth += opens
    let w = bare(words(seg))
    while (w.length && /^(do|then|else|elif|\{|!)$/.test(w[0])) w = bare(w.slice(1))
    if (/^(cd|pushd|Set-Location|Push-Location|sl|chdir)$/i.test(w[0] ?? '')) {
      const to = target(w)
      dir = to === undefined ? null : resolve(dir, to)
    } else if (/^(popd|Pop-Location)$/i.test(w[0] ?? '')) dir = null
    if (program(w[0]) === 'git') {
      let here: string | null = dir
      let i = 1
      for (; i < w.length && w[i].startsWith('-'); i++) {
        if (w[i] === '-C') here = resolve(here, w[++i] ?? '')
        else if (w[i] === '-c') i++
      }
      if (w[i] === 'commit' || w[i] === 'push') dirs.push(here)
    } else if (['bash', 'sh', 'zsh', 'pwsh', 'powershell', 'cmd'].includes(program(w[0])) && /^(-c|-Command|\/c)$/i.test(w[1] ?? '') && GIT_WRITE.test(w.slice(2).join(' '))) {
      dirs.push(null)
    }
    depth = Math.max(0, depth - closes)
    if (closes && depth === 0) dir = outside
  }
  return dirs
}

function words(segment: string): string[] {
  const plain = segment.replace(/^\s*\(+/, '').replace(/\)+\s*$/, '')
  return (plain.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map(w => w.replace(/^["']|["']$/g, ''))
}

function bare(w: string[]): string[] {
  let i = 0
  while (i < w.length && (/^(sudo|doas|command|nohup|time|env|npx|bunx|pnpx)$/i.test(w[i]) || /^[A-Za-z_][A-Za-z0-9_]*=/.test(w[i]))) i++
  return w.slice(i)
}

function joinPath(base: string, p: string): string {
  if (/^[~$%]/.test(p)) return p
  let t = p.replace(/\\/g, '/')
  if (/^[A-Za-z]:/.test(base)) t = t.replace(/^\/([A-Za-z])(\/|$)/, (_, d, s) => `${d.toUpperCase()}:${s || '/'}`)
  const full = /^([A-Za-z]:)?\//.test(t) || !base ? t : `${base}/${t}`
  const out: string[] = []
  for (const part of full.split('/')) {
    if (part === '..') { if (out.length > 1) out.pop() } else if (part !== '.' && (part !== '' || out.length === 0)) out.push(part)
  }
  return out.join('/') || '/'
}

function noRedirects(w: string[]): string[] {
  const out: string[] = []
  for (let i = 0; i < w.length; i++) {
    const m = /^(\d*|&)(>>?|<)(.*)$/.exec(w[i])
    if (!m) out.push(w[i])
    else if (m[3] === '') i++
  }
  return out
}

export type PreviewLine = { text: string; row?: PathRow }

type Described = { text: string; kind: PathRow['kind']; path: string; meta?: string; warn?: boolean }
async function describePath<H>(runner: Runner<H>, h: H, root: string, p: string): Promise<Described> {
  const shown = relTo(root, p)
  if (/[~$%]/.test(p)) return { text: `${shown}（含 ~ 或變數，mod 無法展開：改寫成實際路徑再刪）`, kind: 'unknown', path: shown, meta: '含 ~ 或變數，無法展開', warn: true }
  if (/[*?[]/.test(p)) return { text: `${shown}（萬用字元：先 ls 看實際範圍）`, kind: 'unknown', path: shown, meta: '萬用字元：先 ls 看範圍', warn: true }
  const at = await runner.probe(h, p)
  if (at.kind === 'missing') return { text: `${shown}（不存在）`, kind: 'missing', path: shown, meta: '不存在', warn: true }
  if (at.kind === 'dir') return { text: `${shown}/（資料夾，第一層 ${at.entries} 項）`, kind: 'folder', path: `${shown}/`, meta: `連同裡面 ${at.entries} 項` }
  if (at.kind === 'file') return { text: `${shown}（檔案）`, kind: 'file', path: shown }
  return { text: `${shown}（讀不到）`, kind: 'unknown', path: shown, meta: '讀不到', warn: true }
}
const rowOf = (verb: string, d: Described, to?: string): PathRow =>
  ({ verb, kind: d.kind, path: d.path, ...(to !== undefined ? { to } : {}), ...(d.meta ? { meta: d.meta } : {}), ...(d.warn ? { warn: true } : {}) })

export function deletedPaths(command: string, cwd: string, root: string): string[] | null {
  const found = deletedAbsolute(command, cwd.replace(/\\/g, '/').replace(/\/$/, ''))
  if (!found.length) return null
  const r = root.replace(/\\/g, '/').replace(/\/$/, '')
  const out: string[] = []
  for (const p of found) {
    const f = p.replace(/\\/g, '/').replace(/\/+$/, '')
    if (/[~$%]/.test(f)) out.push(f)
    else if (f.toLowerCase() === r.toLowerCase()) out.push('')
    else {
      const rel = relTo(r, f)
      if (rel !== f) out.push(rel)
    }
  }
  return out.length ? out : null
}

function gitSubAt(w: readonly string[]): number {
  let i = 1
  for (; i < w.length && w[i].startsWith('-'); i++) if (w[i] === '-C' || w[i] === '-c') i++
  return i
}

export function removedWorktrees(command: string): string[] | null {
  const out: string[] = []
  for (const seg of segments(command)) {
    const w = bare(words(seg.trim()))
    if (!w.length) continue
    const cmd = program(w[0])
    const flag = w.findIndex(x => /^(-c|-command|\/c)$/i.test(x))
    if (['bash', 'sh', 'zsh', 'pwsh', 'powershell', 'cmd'].includes(cmd) && flag > 0 && w[flag + 1]) out.push(...(removedWorktrees(w[flag + 1]) ?? []))
    else if (cmd === 'git') {
      const i = gitSubAt(w)
      if (w[i] === 'worktree' && w[i + 1] === 'remove') out.push(...w.slice(i + 2).filter(a => !a.startsWith('-')))
    }
  }
  return out.length ? out : null
}

function deletedAbsolute(command: string, cwd: string): string[] {
  const out: string[] = []
  let base = cwd
  const at = (p: string) => joinPath(base, p)
  for (const seg of segments(command)) {
    const w = noRedirects(bare(words(seg.trim())))
    if (!w.length) continue
    const cmd = program(w[0])
    const args = w.slice(1).filter(a => !a.startsWith('-'))
    const flag = w.findIndex(x => /^(-c|-command|\/c)$/i.test(x))
    if (['bash', 'sh', 'zsh', 'pwsh', 'powershell', 'cmd'].includes(cmd) && flag > 0 && w[flag + 1]) out.push(...deletedAbsolute(w[flag + 1], base))
    else if ((cmd === 'cd' || cmd === 'set-location') && args[0]) base = at(args[0])
    else if (['rm', 'rmdir', 'rd', 'del', 'remove-item', 'ri', 'erase', 'rimraf'].includes(cmd)) out.push(...args.filter(x => !/^\/[a-z]$/i.test(x)).map(at))
    else if (['mv', 'move-item', 'move'].includes(cmd) && args.length >= 2) out.push(...args.slice(0, -1).map(at))
    else if (cmd === 'git') {
      const i = gitSubAt(w)
      const dir = w.slice(1, i).reduce((d, x, k, all) => (all[k - 1] === '-C' ? joinPath(d, x) : d), base)
      if (w[i] === 'rm' && !w.includes('--cached')) out.push(...w.slice(i + 1).filter(x => !x.startsWith('-')).map(p => joinPath(dir, p)))
    }
  }
  return out
}

export async function destructivePreview<H>(runner: Runner<H>, h: H, root: string, command: string, cwd: string): Promise<PreviewLine[]> {
  const out: PreviewLine[] = []
  const say = (...texts: string[]) => out.push(...texts.map(text => ({ text })))
  let base = cwd.replace(/\\/g, '/').replace(/\/$/, '')
  let gitDir = base
  const lines = async (argv: string[], max = 15) =>
    String((await runner.run(h, argv, { cwd: gitDir, timeoutMs: 30000 })).stdout).trim().split(/\r?\n/).filter(Boolean).slice(0, max)
  const at = (p: string) => joinPath(base, p)
  const describe = (p: string) => describePath(runner, h, root, p)
  for (const seg of segments(command)) {
    const w = noRedirects(bare(words(seg.trim())))
    if (!w.length) continue
    const cmd = program(w[0])
    const args = w.slice(1).filter(a => !a.startsWith('-'))
    const script = ['bash', 'sh', 'zsh', 'pwsh', 'powershell'].includes(cmd) ? w[w.findIndex(x => /^-(c|command)$/i.test(x)) + 1] : cmd === 'cmd' ? w[w.findIndex(x => /^\/c$/i.test(x)) + 1] : undefined
    if (script && w.some(x => /^(-c|-command|\/c)$/i.test(x))) {
      out.push(...(await destructivePreview(runner, h, root, script, base)))
    } else if (cmd === 'find' && (w.includes('-delete') || w.some((x, i) => /^-(exec|execdir|ok)$/.test(x) && /^(rm|rmdir|del|remove-item|unlink|shred)$/i.test(w[i + 1] ?? '')))) {
      const action = w.findIndex(x => /^-(delete|exec|execdir|ok)$/.test(x))
      const r = await runner.run(h, ['find', ...w.slice(1, action), '-print'], { cwd: base, timeoutMs: 30000 })
      const hit = r.exitCode === 0 ? String(r.stdout).trim().split(/\r?\n/).filter(Boolean) : []
      say(...(hit.length ? [`find 會刪 ${hit.length} 項：`, ...hit.slice(0, 15).map(x => `  ${relTo(root, at(x).replace(/\/\.\//g, '/'))}`)] : ['find 會刪除符合條件的檔案，但列不出清單：先把刪除動作換成 -print 跑一次']))
    } else if (cmd === 'xargs' && /^(rm|rmdir|del|remove-item)$/i.test(w.find((x, i) => i > 0 && !x.startsWith('-')) ?? '')) {
      say(`xargs ${w.slice(1).join(' ')}：要刪什麼由前一個指令的輸出決定，無法事先列出；先單獨跑前一段看清單`)
    } else if ((cmd === 'cd' || cmd === 'set-location') && args[0]) {
      base = at(args[0])
    } else if (['rm', 'rmdir', 'rd', 'del', 'remove-item', 'ri', 'erase', 'rimraf'].includes(cmd)) {
      for (const a of args.filter(x => !/^\/[a-z]$/i.test(x))) {
        const d = await describe(at(a))
        out.push({ text: `刪除 ${d.text}`, row: rowOf('刪除', d) })
      }
    } else if (['mv', 'move-item', 'move'].includes(cmd) && args.length >= 2) {
      const dest = await describe(at(args[args.length - 1]))
      for (const a of args.slice(0, -1)) {
        const src = await describe(at(a))
        const target = dest.kind === 'folder' ? (await runner.probe(h, at(`${args[args.length - 1]}/${a.replace(/\/+$/, '').split(/[\\/]/).pop()}`))).kind : dest.kind
        const lost = target === 'file'
        const row = rowOf('搬移', lost ? { ...src, meta: '已有同名檔，會蓋掉', warn: true } : src, dest.path)
        out.push({ text: `搬移 ${src.text} → ${dest.text}${lost ? '（已有同名檔，會蓋掉）' : ''}`, row })
      }
    } else if (cmd === 'git') {
      const i = gitSubAt(w)
      gitDir = w.slice(1, i).reduce((d, x, k, all) => (all[k - 1] === '-C' ? joinPath(d, x) : d), base)
      const sub = w[i]
      const rest = w.slice(i + 1)
      if (sub === 'rm' && !rest.includes('--cached')) {
        for (const a of rest.filter(x => !x.startsWith('-'))) {
          const d = await describe(joinPath(gitDir, a))
          out.push({ text: `git rm 刪除 ${d.text}`, row: rowOf('git rm 刪除', d) })
        }
      } else if (sub === 'clean') {
        const flags = ['-n', ...(rest.some(a => /^-[a-z]*d/.test(a)) ? ['-d'] : []), ...(rest.some(a => /^-[a-z]*x/i.test(a)) ? ['-x'] : [])]
        const hit = await lines(['git', 'clean', ...flags])
        say(...(hit.length ? hit.map(x => `git clean 會刪：${x.replace(/^Would remove /, '')}`) : ['git clean：沒有要刪的檔案']))
      } else if (sub === 'reset' && rest.includes('--hard')) {
        const hit = await lines(['git', 'status', '--short'])
        say(...(hit.length ? hit.map(x => `reset --hard 會丟掉：${x}`) : ['reset --hard：工作樹沒有未 commit 的改動']))
      } else if ((sub === 'checkout' && rest.includes('--')) || sub === 'restore') {
        const paths = rest.slice(rest.indexOf('--') + 1).filter(a => !a.startsWith('-'))
        const hit = await lines(['git', 'diff', '--stat', '--', ...paths])
        say(...(hit.length ? hit.map(x => `會丟掉的改動：${x.trim()}`) : ['這些檔案沒有未 commit 的改動']))
      } else if (sub === 'branch' && (rest.includes('-D') || rest.includes('-d') || rest.includes('--delete'))) {
        const merged = new Set(await lines(['git', 'branch', '--merged', 'HEAD', '--format=%(refname:short)'], 500))
        for (const b of rest.filter(a => !a.startsWith('-'))) {
          const log = await lines(['git', 'log', '--oneline', '-3', b], 3)
          say(`刪除分支 ${b}（${merged.has(b) ? '已合併進 HEAD' : '沒有合併進 HEAD'}）：${log.join('；') || '找不到這個分支'}`)
        }
      } else if (sub === 'worktree' && rest[0] === 'remove') {
        for (const p of rest.slice(1).filter(a => !a.startsWith('-'))) {
          const top = await lines(['git', '-C', p, 'rev-parse', '--show-toplevel', '--show-prefix'], 2)
          if (top.length !== 1) {
            say(`移除 worktree ${p}：git 沒有登記這個 worktree（${top.length === 0 ? '路徑不存在或不在任何 git repo 裡' : `它在 repo 裡的位置是 ${top[1].replace(/\/$/, '')}，不是 worktree 的根目錄`}）`)
            continue
          }
          const dirty = await lines(['git', '-C', p, 'status', '--short'])
          const branch = (await lines(['git', '-C', p, 'rev-parse', '--abbrev-ref', 'HEAD'], 1))[0] ?? ''
          const unpushed = branch && branch !== 'HEAD' ? await lines(['git', '-C', p, 'log', '--oneline', `${branch}`, '--not', '--remotes'], 50) : []
          const pushed = !branch || branch === 'HEAD' ? '沒有分支' : unpushed.length ? `分支 ${branch} 有 ${unpushed.length} 個 commit 不在遠端` : `分支 ${branch} 都在遠端`
          say(`移除 worktree ${p}：${dirty.length ? `還有 ${dirty.length} 個沒 commit 的改動（${dirty.slice(0, 5).join('、')}）` : '乾淨'}；${pushed}`)
        }
      } else if (sub === 'stash' && (rest[0] === 'drop' || rest[0] === 'clear')) {
        const list = await lines(['git', 'stash', 'list'])
        say(`stash ${rest[0]}：${list.length ? list.join('；') : '沒有 stash'}`)
      }
    }
  }
  return out
}
