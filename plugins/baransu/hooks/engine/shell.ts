import { relTo } from './check'
import { DELETES, MOVES, type Act, type Hole, type Place, type Reach } from './reading'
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

const SETS_UP = new Set(['', 'cd', 'set-location', 'sl', 'pushd', 'push-location', 'popd', 'pop-location', 'set', 'export', 'source', '.'])
const REMOVES = new Set([...DELETES, ...MOVES])

export function removesAfterOtherWork(command: string): boolean {
  const steps = segments(command).map(s => bare(words(s.trim()))).filter(w => w[1] !== '=').map(w => program(w[0])).filter(p => !SETS_UP.has(p))
  return steps.some((p, i) => i > 0 && REMOVES.has(p))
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

export type PreviewLine = { text: string; row?: PathRow }

const NAMES = 12
const ROWS = 40
const WHY: Readonly<Record<Hole['why'], (x: string) => string>> = {
  runs: x => `${x} 要跑了才知道是什麼：先把它印出來看，或改寫成實際路徑`,
  fed: () => '由前一段的輸出決定：先單獨跑前一段看清單',
  given: x => `${x} 是呼叫時才給的，這裡看不出來：改寫成實際路徑`,
  branches: x => `${x} 在不同分支給了不同的值：先把它印出來看，或改寫成實際路徑`,
  outside: () => '不是檔案，這裡看不到內容',
}

type Described = { text: string; kind: PathRow['kind']; path: string; meta?: string; warn?: boolean }
async function describePlace<H>(on: Reach<H>, root: string, p: Place): Promise<Described> {
  const empty = p.unset ? `${p.unset} 沒有給值（這個指令和環境裡都沒有），會當成空的` : ''
  if (p.path === '') return { text: `${p.unset ?? '空的路徑'}（${empty || '空的'}，這裡什麼都不會動）`, kind: 'missing', path: p.unset ?? '""', meta: '沒有給值', warn: true }
  const shown = relTo(root, p.path)
  const said = (note: string, kind: PathRow['kind'], meta: string, warn: boolean, tail = ''): Described => {
    const all = [note, empty].filter(Boolean).join('；')
    return { text: `${shown}${tail}（${all}）`, kind, path: `${shown}${tail}`, ...(meta || empty ? { meta: [meta, p.unset ? `${p.unset} 沒有給值` : ''].filter(Boolean).join('；') } : {}), ...(warn || empty ? { warn: true } : {}) }
  }
  if (p.hole) return said(WHY[p.hole.why](p.hole.text), 'unknown', p.hole.why === 'fed' ? '由前一段的輸出決定' : `看不出 ${p.hole.text} 是什麼`, true)
  if (p.found) {
    if (!p.found.length) return said('沒有符合的', 'missing', '沒有符合的', true)
    const under = p.path.slice(0, p.path.slice(0, p.path.search(/[*?[]/)).lastIndexOf('/') + 1)
    const names = p.found.map(e => `${e.name.startsWith(under) ? e.name.slice(under.length) : relTo(root, e.name)}${e.dir ? '/' : ''}`)
    const list = `${names.slice(0, NAMES).join('、')}${names.length > NAMES ? '…' : ''}`
    return said(`${names.length} 項：${list}`, p.found.some(e => e.dir) ? 'folder' : 'file', `${names.length} 項：${list}`, false)
  }
  const at = await on.runner.probe(on.h, p.path)
  if (at.kind === 'missing') return said('不存在', 'missing', '不存在', true)
  if (at.kind === 'dir') return said(`資料夾，第一層 ${at.entries} 項`, 'folder', `連同裡面 ${at.entries} 項`, false, p.path.endsWith('/') ? '' : '/')
  if (at.kind === 'file') return said('檔案', 'file', '', false)
  return said('讀不到', 'unknown', '讀不到', true)
}
const rowOf = (verb: string, d: Described, to?: string): PathRow =>
  ({ verb, kind: d.kind, path: d.path, ...(to !== undefined ? { to } : {}), ...(d.meta ? { meta: d.meta } : {}), ...(d.warn ? { warn: true } : {}) })

export function deletedPaths(acts: readonly Act[], root: string): string[] | null {
  const r = root.replace(/\\/g, '/').replace(/\/$/, '')
  const out: string[] = []
  const add = (path: string) => {
    const f = path.replace(/\/+$/, '')
    if (f.toLowerCase() === r.toLowerCase()) out.push('')
    else {
      const rel = relTo(r, f)
      if (rel !== f) out.push(rel)
    }
  }
  for (const a of acts) {
    if (a.kind !== 'delete' && a.kind !== 'move') continue
    for (const p of a.places) {
      if (p.hole) out.push(p.path)
      else if (p.path) add(p.path)
      for (const e of p.found ?? []) add(e.name)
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

export async function destructivePreview<H>(on: Reach<H>, root: string, acts: readonly Act[]): Promise<PreviewLine[]> {
  const out: PreviewLine[] = []
  const say = (...texts: string[]) => out.push(...texts.map(text => ({ text })))
  const some = async (verb: string, places: readonly Place[], line: (p: Place) => Promise<PreviewLine>) => {
    for (const p of places.slice(0, ROWS)) out.push(await line(p))
    if (places.length > ROWS) say(`${verb}：另外還有 ${places.length - ROWS} 項沒有列出`)
  }
  for (const act of acts) {
    if (act.kind === 'delete') {
      await some(act.verb, act.places, async p => {
        const d = await describePlace(on, root, p)
        return { text: `${act.verb} ${d.text}`, row: rowOf(act.verb, d) }
      })
    } else if (act.kind === 'move') {
      const dest = await describePlace(on, root, act.to)
      const known = !act.to.hole && !act.to.found
      const there = known && dest.kind === 'folder' ? new Set(((await on.runner.list(on.h, act.to.path)) ?? []).filter(e => !e.dir).map(e => e.name.toLowerCase())) : undefined
      await some(act.verb, act.places, async p => {
        const d = await describePlace(on, root, p)
        const names = p.hole ? [] : (p.found?.map(e => e.name) ?? [p.path]).map(x => x.replace(/\/+$/, '').replace(/^.*\//, ''))
        const lost = there ? names.filter(x => there.has(x.toLowerCase())) : known && dest.kind === 'file' ? names.slice(0, 1) : []
        const note = !lost.length ? '' : p.found ? `會蓋掉同名檔：${lost.slice(0, NAMES).join('、')}${lost.length > NAMES ? '…' : ''}` : '已有同名檔，會蓋掉'
        return { text: `${act.verb} ${d.text} → ${dest.text}${note ? `（${note}）` : ''}`, row: rowOf(act.verb, note ? { ...d, meta: note, warn: true } : d, dest.path) }
      })
    } else if (act.kind === 'fed') say(`${act.verb}：要動哪些由前一段的輸出決定，事先列不出來；先單獨跑前一段看清單`)
    else if (act.kind === 'find') {
      const blind = act.dir.hole ?? act.hole
      const action = act.words.findIndex(x => /^-(delete|exec|execdir|ok)$/.test(x))
      const r = blind ? undefined : await on.runner.run(on.h, [await findProgram(on), ...act.words.slice(0, action), '-print'], { cwd: act.dir.path, timeoutMs: 30000, env: { MSYS: 'noglob' } })
      const hit = String(r?.stdout ?? '').trim().split(/\r?\n/).filter(Boolean)
      const whole = (x: string) => (/^([A-Za-z]:)?\//.test(x) ? x.replace(/^\/([a-z])\//, (_, c) => (/^[A-Za-z]:/.test(act.dir.path) ? `${c.toUpperCase()}:/` : `/${c}/`)) : `${act.dir.path}/${x}`).replace(/\/\.(?=\/|$)/g, '')
      if (blind) say(`find 會刪除符合條件的檔案，但 ${WHY[blind.why](blind.text)}`)
      else if (r?.exitCode === 0 && !hit.length) say('find 沒有找到符合條件的，什麼都不會刪')
      else say(...(hit.length ? [`find 會刪 ${hit.length} 項：`, ...hit.slice(0, 15).map(x => `  ${relTo(root, whole(x))}`)] : ['find 會刪除符合條件的檔案，但列不出清單：先把刪除動作換成 -print 跑一次']))
    } else await gitLines(on, act, say)
  }
  return out
}

async function findProgram<H>(on: Reach<H>): Promise<string> {
  if ((await on.machine.os(on.h)) !== 'windows') return 'find'
  const git = String((await on.runner.run(on.h, ['git', '--exec-path'], { cwd: '.', timeoutMs: 10000 })).stdout).trim()
  return /\/libexec\/git-core$/.test(git) ? git.replace(/\/[^/]+\/libexec\/git-core$/, '/usr/bin/find.exe') : 'find'
}

async function gitLines<H>(on: Reach<H>, act: Extract<Act, { words: readonly string[] }>, say: (...texts: string[]) => void): Promise<void> {
  const [sub, ...rest] = act.words
  const blind = act.dir.hole ?? (['checkout', 'restore', 'branch', 'worktree'].includes(sub) ? act.hole : undefined)
  if (blind) {
    say(`git ${sub} 會丟掉東西，但 ${WHY[blind.why](blind.text)}`)
    return
  }
  const lines = async (argv: string[], max = 15) =>
    String((await on.runner.run(on.h, argv, { cwd: act.dir.path, timeoutMs: 30000 })).stdout).trim().split(/\r?\n/).filter(Boolean).slice(0, max)
  const named = rest.filter(a => !a.startsWith('-'))
  if (sub === 'clean') {
    const flags = ['-n', ...(rest.some(a => /^-[a-z]*d/.test(a)) ? ['-d'] : []), ...(rest.some(a => /^-[a-z]*x/i.test(a)) ? ['-x'] : [])]
    const hit = await lines(['git', 'clean', ...flags])
    say(...(hit.length ? hit.map(x => `git clean 會刪：${x.replace(/^Would remove /, '')}`) : ['git clean：沒有要刪的檔案']))
  } else if (sub === 'reset') {
    const hit = await lines(['git', 'status', '--short'])
    say(...(hit.length ? hit.map(x => `reset --hard 會丟掉：${x}`) : ['reset --hard：工作樹沒有未 commit 的改動']))
  } else if (sub === 'checkout' || sub === 'restore') {
    const hit = await lines(['git', 'diff', '--stat', '--', ...rest.slice(rest.indexOf('--') + 1).filter(a => !a.startsWith('-'))])
    say(...(hit.length ? hit.map(x => `會丟掉的改動：${x.trim()}`) : ['這些檔案沒有未 commit 的改動']))
  } else if (sub === 'branch') {
    const merged = new Set(await lines(['git', 'branch', '--merged', 'HEAD', '--format=%(refname:short)'], 500))
    for (const b of named) {
      const log = await lines(['git', 'log', '--oneline', '-3', b], 3)
      say(`刪除分支 ${b}（${merged.has(b) ? '已合併進 HEAD' : '沒有合併進 HEAD'}）：${log.join('；') || '找不到這個分支'}`)
    }
  } else if (sub === 'worktree') {
    for (const p of named.slice(1)) {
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
  } else if (sub === 'stash') {
    const list = await lines(['git', 'stash', 'list'])
    say(`stash ${rest[0]}：${list.length ? list.join('；') : '沒有 stash'}`)
  }
}
