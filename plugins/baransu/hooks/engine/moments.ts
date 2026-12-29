import { relTo } from './check'
import type { Language, Machine, Runner } from './ports'
import { admitted, keysOf, runsAt, selectsAny, subjectOf, targets, touches } from './scope/evaluate'
import { openLens, type Lens } from './scope/lens'
import { toRegExp } from './scope/parse'
import { relationsFor } from './scope/relations'
import type { Occurrence, Targets } from './scope/types'
import { MAX_TARGETS } from './scope/types'
import { gitWrites, isGitWrite, pushRefs, withoutBodies } from './shell'
import type { Check, Config, Finding, LintState } from './types'

export type Look<H> = {
  readonly runner: Runner<H>
  readonly h: H
  readonly config: Config
  readonly repo?: { readonly top: string; readonly rel: string; readonly inner?: string }
  readonly machine: Machine<H>
  readonly languages: readonly Language[]
}
export function level(c: Check): Pick<Finding, 'severity' | 'quiet'> {
  return c.severity === 'info' ? { severity: 'note', quiet: true } : { severity: c.severity }
}

const SAME_PROGRAM: Readonly<Record<string, readonly string[]>> = { python: ['python3'], python3: ['python'] }
const INSTALL: Readonly<Record<string, string>> = {
  python: 'macOS 用 brew install python，Windows 用 winget install Python.Python.3.13',
  python3: 'macOS 用 brew install python，Windows 用 winget install Python.Python.3.13',
  'ast-grep': 'brew install ast-grep，或 npm i -g @ast-grep/cli',
}

async function run<H>(look: Look<H>, argv: readonly string[], timeoutMs = 120000, env?: Readonly<Record<string, string>>) {
  const opts = { cwd: look.config.root, timeoutMs, ...(env ? { env } : {}) }
  const r = await look.runner.run(look.h, argv, opts)
  if (!r.missing) return r
  for (const name of SAME_PROGRAM[argv[0]] ?? []) {
    const again = await look.runner.run(look.h, [name, ...argv.slice(1)], opts)
    if (!again.missing) return again
  }
  return r
}

type Lacks = Map<string, string[]>
function lack(lacks: Lacks, program: string, what: string) {
  const l = lacks.get(program) ?? []
  if (!l.includes(what)) l.push(what)
  lacks.set(program, l)
}
function lacking(lacks: Lacks): Finding[] {
  return [...lacks].map(([program, what]) => {
    const also = SAME_PROGRAM[program]?.length ? `（${SAME_PROGRAM[program].join('、')} 也沒有）` : ''
    const how = INSTALL[program] ? `。安裝：${INSTALL[program]}` : ''
    return { id: program, severity: 'warn' as const, text: `找不到 ${program}${also}：${what.join('、')} 沒有檢查到${how}` }
  })
}
function runGit<H>(look: Look<H>, argv: readonly string[], timeoutMs = 120000) {
  return look.runner.run(look.h, argv, { cwd: look.repo?.top ?? look.config.root, timeoutMs })
}
function inRepo<H>(look: Look<H>, path: string): boolean {
  return !look.repo || !look.repo.rel || path.toLowerCase().startsWith(`${look.repo.rel.toLowerCase()}/`)
}
function searchScope<H>(look: Look<H>): string[] {
  return look.config.git ? ['--untracked'] : ['--no-index', '--exclude-standard']
}

export async function commitLook<H>(look: Look<H>, dir: string): Promise<{ look: Look<H>; skip?: 'none' | 'outside' }> {
  if (look.config.git) return { look }
  const r = await look.runner.run(look.h, ['git', 'rev-parse', '--show-toplevel'], { cwd: dir, timeoutMs: 10000 })
  const top = r.exitCode === 0 ? String(r.stdout).trim().replace(/\\/g, '/') : ''
  if (!top) return { look, skip: 'none' }
  const root = look.config.root
  const rel = relTo(root, top)
  if (rel !== top) return { look: { ...look, repo: { top, rel } } }
  const inner = relTo(top, root)
  if (inner !== root) return { look: { ...look, repo: { top, rel: '', inner } } }
  return { look, skip: 'outside' }
}

function tail(s: string, n = 8): string {
  return s.trim().split(/\r?\n/).slice(-n).join('\n')
}

const BATCH = 200

async function forbidCheck<H>(look: Look<H>, c: Check, pattern: string, t: Targets): Promise<Finding[]> {
  if (t.kind === 'none') return []
  const batches = t.kind === 'tree' ? [t.specs] : chunk(t.paths, BATCH)
  const hits: { path: string; line: string }[] = []
  for (const specs of batches) {
    const r = await run(look, ['git', 'grep', '-nIPz', ...searchScope(look), '-e', pattern, '--', ...specs])
    if (r.exitCode === 1) continue
    if (r.exitCode !== 0) return [{ id: c.id, severity: 'warn', text: `沒有執行成功：${tail(r.stderr, 3)}` }]
    for (const hit of String(r.stdout).trim().split(/\r?\n/).filter(Boolean)) {
      const [path, line] = hit.includes('\0') ? hit.split('\0') : hit.split(':')
      hits.push({ path, line })
    }
  }
  return hits
    .filter(h => inRepo(look, h.path))
    .slice(0, 10)
    .map(h => ({ id: c.id, ...level(c), text: `${h.path}:${h.line} ${c.message}` }))
}
async function runCheck<H>(look: Look<H>, lacks: Lacks, c: Check, argv0: readonly string[], file?: string, env?: Readonly<Record<string, string>>): Promise<Finding[]> {
  const argv = argv0.map(a => (file ? a.split('{file}').join(file) : a))
  const r = await run(look, argv, 120000, env)
  if (r.exitCode === 0) return []
  if (r.missing) {
    lack(lacks, argv[0], c.id)
    return []
  }
  const where = file ? `${file} ` : ''
  if (r.exitCode === -1) return [{ id: c.id, severity: 'warn', text: `${where}${r.stderr}（沒有檢查到）` }]
  return [{ id: c.id, ...level(c), text: `${where}${c.message}\n${tail(r.stdout + '\n' + r.stderr)}` }]
}
async function runPerFile<H>(look: Look<H>, lacks: Lacks, c: Check, argv: readonly string[], t: Targets, env?: Readonly<Record<string, string>>): Promise<Finding[]> {
  if (t.kind === 'none') return []
  let files: readonly string[]
  let dropped = 0
  if (t.kind === 'paths') {
    files = t.paths
  } else {
    const listed = await run(look, ['git', 'grep', '-lIz', ...searchScope(look), '-e', '', '--', ...t.specs])
    if (listed.exitCode !== 0 && listed.exitCode !== 1) return [{ id: c.id, severity: 'warn', text: `沒有執行成功：${tail(listed.stderr, 3)}` }]
    const all = String(listed.stdout).split(/\0|\r?\n/).filter(Boolean)
    files = all.slice(0, MAX_TARGETS)
    dropped = Math.max(0, all.length - MAX_TARGETS)
  }
  const out: Finding[] = []
  for (const f of files) {
    out.push(...(await runCheck(look, lacks, c, argv, f, env)))
    if (lacks.get(argv[0])?.includes(c.id)) break
  }
  if (dropped) out.push({ id: c.id, severity: 'note', quiet: true, text: `範圍內還有 ${dropped} 個檔沒有檢查（上限 ${MAX_TARGETS}）` })
  return out
}
function chunk<T>(xs: readonly T[], n: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n))
  return out
}

async function astGrep<H>(look: Look<H>, lacks: Lacks, file?: string): Promise<Finding[]> {
  const cfg = look.config.sgconfig
  if (!cfg) return []
  if ((await look.runner.probe(look.h, `${look.config.root}/${cfg}`)).kind === 'missing') return []
  const r = await run(look, ['ast-grep', 'scan', '-c', cfg, '--json=compact', ...(file ? [file] : [])])
  if (r.missing) {
    lack(lacks, 'ast-grep', 'rules/')
    return []
  }
  if (r.exitCode === -1) return [{ id: 'ast-grep', severity: 'warn', text: `${r.stderr}（rules/ 沒有檢查到）` }]
  let items: any[]
  try {
    items = JSON.parse(r.stdout || '[]')
  } catch {
    return [{ id: 'ast-grep', severity: 'warn', text: `輸出讀不懂：${tail(r.stderr || r.stdout, 3)}` }]
  }
  return items.slice(0, 20).map(m => ({
    id: m.ruleId,
    severity: m.severity === 'error' ? 'error' : 'warn',
    text: `${String(m.file).replace(/\\/g, '/')}:${(m.range?.start?.line ?? 0) + 1} ${m.message}`,
  }))
}

export function lensFor<H>(look: Look<H>, at: Occurrence): Lens {
  return openLens(look, at, { machine: look.machine, relations: relationsFor<H>(look.languages) })
}

export const readsText = (at: Occurrence): boolean => subjectOf({ base: { kind: 'all' }, where: { folders: [], files: [], trees: [], exts: [] }, ignores: [], actions: [], when: [] }, at) !== undefined

const isGate = (at: Occurrence): boolean =>
  at.key === 'pre:commit' || at.key === 'pre:push' || (at.key === 'pre:skill' && /(^|:)(wrap|review)$/.test(at.skill))

export async function runMoment<H>(look: Look<H>, ledger: Readonly<LintState>, at: Occurrence, env?: Readonly<Record<string, string>>): Promise<Finding[]> {
  if (readsText(at)) return subjectFindings(look, at, env)
  const out: Finding[] = [...look.config.problems]
  const lacks: Lacks = new Map()
  const lens = lensFor(look, at)
  const keys = keysOf(at)
  const command = 'command' in at ? at.command : ''
  const atCommit = keys.includes('pre:commit') || keys.includes('pre:push')
  const atDone = at.key === 'pre:skill' && isGate(at)
  const ownFiles = at.key === 'post:edit' || at.key === 'post:file'
  if (at.key === 'manual' && !look.config.git && !look.repo) {
    const waiting = look.config.checks.filter(c => c.action.kind !== 'builtin' && c.scope.base.kind !== 'all' && runsAt(c, at))
    if (waiting.length)
      out.push({ id: 'scope', severity: 'note', text: `這是一般資料夾，沒有「本次修改」：${waiting.map(c => c.id).join('、')} 的範圍是 diff／related，要等子 repo commit 時才跑` })
  }
  for (const c of look.config.checks) {
    const a = c.action
    if (a.kind === 'builtin') {
      const waited = at.key.startsWith('after:') && a.name === 'session-record' && c.on.some(t => t.key === at.key)
      if (!atCommit && !atDone && !waited) continue
      const gitOnly = a.name === 'git-facts' || a.name === 'secret-files' || a.name === 'up-to-date'
      if (gitOnly && !look.config.git && !look.repo) continue
      if (atCommit && a.name === 'git-facts') out.push(...(await gitFactsAtCommit(look, c, command)))
      if (keys.includes('pre:commit') && a.name === 'secret-files') out.push(...(await secretFiles(look, c)))
      if (atCommit && a.name === 'built-before-commit') out.push(...sessionRecord(ledger, c, false).filter(f => f.severity !== 'note'))
      if (atCommit && a.name === 'up-to-date') out.push(...(await upToDate(look, c)))
      if ((atDone || waited) && a.name === 'session-record') out.push(...sessionRecord(ledger, c, atDone).filter(f => atDone || f.severity !== 'note'))
      continue
    }
    if (!runsAt(c, at)) continue
    const gate = await admitted(c.scope, lens)
    if (gate.kind === 'skip') {
      if (gate.say) out.push({ id: c.id, severity: 'note', quiet: true, text: gate.say })
      continue
    }
    const perFile = a.kind === 'run' && a.argv.some(x => x.includes('{file}'))
    const narrowed = c.scope.base.kind !== 'all'
    const t = await targets(c.scope, lens)
    if (t.kind === 'paths' && t.dropped)
      out.push({ id: c.id, severity: 'note', quiet: true, text: `範圍內還有 ${t.dropped} 個檔沒有檢查（上限 ${MAX_TARGETS}）` })
    if (a.kind === 'none') {
      if (!c.changed && c.message && at.key !== 'manual' && t.kind !== 'none') out.push({ id: c.id, ...level(c), text: c.message })
      if (!c.changed || !isGate(at)) continue
    }
    if (ownFiles) {
      if (t.kind === 'none') continue
      if (a.kind === 'forbid') out.push(...(await forbidCheck(look, c, a.pattern, t)))
      else if (a.kind === 'run' && perFile) out.push(...(await runPerFile(look, lacks, c, a.argv, t, env)))
      else if (a.kind === 'run') out.push(...(await runCheck(look, lacks, c, a.argv, undefined, env)))
      continue
    }
    if (isGate(at)) {
      const touched = c.changed || narrowed ? await touches(c.scope, lens) : false
      if (c.changed && touched) out.push({ id: c.id, severity: 'note', text: c.changed })
      if (a.kind === 'forbid') out.push(...(await forbidCheck(look, c, a.pattern, t)))
      else if (a.kind === 'run' && perFile) {
        if (narrowed) out.push(...(await runPerFile(look, lacks, c, a.argv, t, env)))
      } else if (a.kind === 'run' && (!narrowed || t.kind !== 'none')) out.push(...(await runCheck(look, lacks, c, a.argv, undefined, env)))
      continue
    }
    if (a.kind === 'forbid') out.push(...(await forbidCheck(look, c, a.pattern, t)))
    else if (a.kind === 'run' && perFile) out.push(...(await runPerFile(look, lacks, c, a.argv, t, env)))
    else if (a.kind === 'run' && (await selectsAny(c.scope, lens))) out.push(...(await runCheck(look, lacks, c, a.argv, undefined, env)))
  }
  if (at.key === 'post:edit') out.push(...(await astGrep(look, lacks, at.file)))
  else if (atCommit || atDone || at.key === 'manual') out.push(...(await astGrep(look, lacks, look.repo?.rel || undefined)))
  return [...out, ...lacking(lacks)]
}

export async function subjectFindings<H>(look: Look<H>, at: Occurrence, env?: Readonly<Record<string, string>>): Promise<Finding[]> {
  const lens = lensFor(look, at)
  const out: Finding[] = []
  const lacks: Lacks = new Map()
  for (const c of look.config.checks) {
    if (c.action.kind === 'builtin' || !runsAt(c, at)) continue
    const subject = subjectOf(c.scope, at)
    if (!subject || !subject.lines.some(l => l !== '')) continue
    const gate = await admitted(c.scope, lens)
    if (gate.kind === 'skip') {
      if (gate.say) out.push({ id: c.id, severity: 'note', quiet: true, text: gate.say })
      continue
    }
    if (c.action.kind === 'none') {
      if (c.message) out.push({ id: c.id, ...level(c), text: c.message })
      continue
    }
    if (c.action.kind === 'run') {
      out.push(...(await runCheck(look, lacks, c, c.action.argv, undefined, { ...env, LINT_TEXT: subject.lines.join('\n') })))
      continue
    }
    let re: RegExp
    try {
      const raw = toRegExp(c.action.pattern)
      re = new RegExp(raw.source, raw.flags + 'm')
    } catch (err) {
      out.push({ id: c.id, severity: 'warn', text: `regex 讀不懂：${(err as Error).message}` })
      continue
    }
    const hit = subject.lines.find(l => re.test(l))
    if (hit === undefined) continue
    const where = c.scope.actions.length || at.key.startsWith('around:') ? `${hit.slice(0, 200)}：` : ''
    out.push({ id: c.id, ...level(c), text: `${where}${c.message}` })
  }
  return [...out, ...lacking(lacks)]
}

export async function gitFacts<H>(look: Look<H>): Promise<{ text: string; authors: string[]; commits: number; coAuthor: number; prHabit: boolean; defaultBranch: string; self: string; remote: string }> {
  const out = async (argv: string[]): Promise<string> => String((await runGit(look, argv, 30000)).stdout).trim()
  const remote = await out(['git', 'remote', 'get-url', 'origin'])
  let visibility = '未知'
  if (/github\.com/i.test(remote)) {
    const v = await out(['gh', 'repo', 'view', '--json', 'visibility', '-q', '.visibility'])
    if (v) visibility = v === 'PUBLIC' ? '公開' : v === 'PRIVATE' ? '私人' : v
  }
  const name = await out(['git', 'config', 'user.name'])
  const email = await out(['git', 'config', 'user.email'])
  const authorLines = (await out(['git', 'log', '-30', '--format=%an <%ae>'])).split(/\r?\n/).filter(Boolean)
  const counts = new Map<string, number>()
  for (const a of authorLines) counts.set(a, (counts.get(a) ?? 0) + 1)
  const authors = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([a, n]) => `${a}（${n}）`)
  const subjects = (await out(['git', 'log', '-8', '--format=%s'])).split(/\r?\n/).filter(Boolean)
  const bodies = await out(['git', 'log', '-30', '--format=%B%x00'])
  const coAuthor = bodies.split('\0').filter(b => /Co-Authored-By:/i.test(b)).length
  const line = (await out(['git', 'log', '-20', '--first-parent', '--format=%s'])).split(/\r?\n/).filter(Boolean)
  const prMerges = line.filter(s => /^Merge pull request #\d+|See merge request /.test(s)).length
  const prHabit = line.length > 0 && prMerges * 2 > line.length
  const head = await out(['git', 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])
  const defaultBranch = head.replace(/^origin\//, '') || 'main'
  const branch = await out(['git', 'rev-parse', '--abbrev-ref', 'HEAD'])
  const self = await selfIdentity(look)
  const domain = await commonDomain(look, 'HEAD')
  const text = [
    `遠端：${remote || '（沒有 origin）'}（${visibility}）`,
    `目前身分：${name} <${email}>；這個 clone 之前用的身分：${self ? `<${self}>` : '（看不出來）'}；作者常用的信箱網域：${domain ? `@${domain}` : '（沒有多數）'}；近期作者：${authors.slice(0, 3).join('、') || '（沒有歷史）'}`,
    `近期 commit 標題：\n${subjects.map(s => `  - ${s}`).join('\n')}`,
    `近 30 個 commit 有 Co-Authored-By 的：${coAuthor} 個`,
    `目前分支：${branch}；主分支：${defaultBranch}；主線最近 ${line.length} 個 commit 裡來自 PR/MR 合併的：${prMerges} 個（${prHabit ? '習慣開 PR/MR' : '習慣直接 push'}）`,
  ].join('\n')
  return { text, authors: [...counts.keys()], commits: authorLines.length, coAuthor, prHabit, defaultBranch, self, remote }
}

const domainOf = (email: string): string => email.slice(email.lastIndexOf('@') + 1).toLowerCase()
const hostOf = (remote: string): string =>
  (/^[a-z+]+:\/\/(?:[^@/]*@)?([^/:]+)/i.exec(remote)?.[1] ?? /^[^@/]+@([^:/]+):/.exec(remote)?.[1] ?? '').toLowerCase()

async function commonDomain<H>(look: Look<H>, ref: string): Promise<string> {
  const emails = new Set(String((await runGit(look, ['git', 'log', '-500', '--format=%ae', ref], 30000)).stdout).split(/\r?\n/).map(s => s.trim().toLowerCase()).filter(s => s.includes('@')))
  const counts = new Map<string, number>()
  for (const e of emails) counts.set(domainOf(e), (counts.get(domainOf(e)) ?? 0) + 1)
  const [top] = [...counts.entries()].sort((a, b) => b[1] - a[1])
  return top && top[1] * 2 > emails.size ? top[0] : ''
}

function wrongAccount(email: string, f: { domain: string; host: string; self: string }): string[] {
  const fits = (d: string): boolean | undefined =>
    f.host && (f.host === d || f.host.endsWith(`.${d}`)) ? true : f.domain ? d === f.domain : undefined
  const d = domainOf(email)
  const why: string[] = []
  if (fits(d) === false) why.push(`這個 repo 的作者大多用 @${f.domain}`)
  if (f.self && domainOf(f.self) !== d && fits(domainOf(f.self)) !== false) why.push(`你在這個 clone 之前用 <${f.self}>`)
  return why
}

async function selfIdentity<H>(look: Look<H>): Promise<string> {
  const lines = String((await runGit(look, ['git', 'log', '-g', '-20', '--format=%ge'], 30000)).stdout).split(/\r?\n/)
  const counts = new Map<string, number>()
  for (const l of lines.map(s => s.trim().toLowerCase()).filter(Boolean)) counts.set(l, (counts.get(l) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
}

async function gitFactsAtCommit<H>(look: Look<H>, c: Check, command: string): Promise<Finding[]> {
  const f = await gitFacts(look)
  const out: Finding[] = []
  const host = hostOf(f.remote)
  const writes = gitWrites(command)
  const text = withoutBodies(command)
  const refs = writes.includes('push') ? pushRefs(command) : null
  if (writes.includes('commit')) {
    const author = /--author[=\s]+["']?[^"'<]*<([^>"'\s]+)>/.exec(text)?.[1]
    const override = author ?? /-c\s+["']?user\.email=["']?([^"'\s]+)/.exec(text)?.[1]
    const email = (override ?? String((await runGit(look, ['git', 'config', 'user.email'])).stdout)).trim().toLowerCase()
    const why = email.includes('@') ? wrongAccount(email, { domain: await commonDomain(look, 'HEAD'), host, self: f.self }) : []
    if (why.length) out.push({ id: c.id, ...level(c), text: `這次 commit 的作者是 <${email}>，但${why.join('；')}。${c.message}` })
  } else if (writes.includes('push')) {
    const ranges = refs ? refs.map(r => [`${r.remote}/${r.dst}`, r.src]) : [['@{u}', 'HEAD']]
    const odd: string[] = []
    for (const [base, tip] of ranges) {
      const domain = await commonDomain(look, base)
      const sent = String((await runGit(look, ['git', 'log', `${base}..${tip}`, '--format=%ae'])).stdout).split(/\r?\n/).map(s => s.trim().toLowerCase()).filter(s => s.includes('@'))
      for (const e of new Set(sent)) {
        const why = wrongAccount(e, { domain, host, self: f.self })
        if (why.length && !odd.some(o => o.startsWith(`<${e}>`))) odd.push(`<${e}>（${why.join('；')}）`)
      }
    }
    if (odd.length) out.push({ id: c.id, ...level(c), text: `要推上去的 commit 裡，作者可能用錯帳號：${odd.join('、')}。${c.message}` })
  }
  if (writes.includes('commit') && /Co-Authored-By:/i.test(command) && f.coAuthor === 0 && f.commits >= 5)
    out.push({ id: c.id, ...level(c), text: `這個 repo 近 30 個 commit 都沒有 Co-Authored-By，這次卻加了。${c.message}` })
  const targets = refs ? refs.map(r => r.dst) : [(await runGit(look, ['git', 'rev-parse', '--abbrev-ref', 'HEAD'])).stdout.trim()]
  if (writes.includes('push') && f.prHabit && targets.includes(f.defaultBranch))
    out.push({ id: c.id, ...level(c), text: `這個 repo 習慣透過 PR/MR 合併，這次卻直接 push 到 ${f.defaultBranch}。${c.message}` })
  return out
}

async function secretFiles<H>(look: Look<H>, c: Check): Promise<Finding[]> {
  const staged = (await runGit(look, ['git', 'diff', '--cached', '--name-only'])).stdout.split(/\r?\n/).filter(Boolean)
  const bad = staged.filter((p: string) =>
    /(^|\/)(\.env(\..*)?|[^/]*\.pem|[^/]*\.key|id_rsa[^/]*|[^/]*\.p12|credentials[^/]*\.json)$/i.test(p) &&
    !/\.(example|sample|template)$/i.test(p),
  )
  return bad.map((p: string) => ({ id: c.id, ...level(c), text: `${p}：${c.message}` }))
}

export function sessionRecord(ledger: Readonly<LintState>, c: Check, needReview: boolean): Finding[] {
  const S = ledger
  const after = S.commands.filter(x => x.seq === S.editSeq && !isGitWrite(x.cmd))
  const lines = after.slice(-15).map(x => `  ${x.ok ? '✓' : '✗'} ${x.cmd.slice(0, 120)}`)
  const reviewed = S.editSeq === 0 ? '這個 session 沒有改檔' : S.reviewedAt >= S.editSeq ? '有' : '沒有'
  const text = [
    `最後一次改檔之後跑過的指令：${lines.length ? '\n' + lines.join('\n') : '（沒有）'}`,
    ...(needReview ? [`最後一次改檔之後有沒有跑 /review：${reviewed}`] : []),
  ].join('\n')
  const missing = S.editSeq > 0 && (lines.length === 0 || (needReview && S.reviewedAt < S.editSeq))
  return [missing ? { id: c.id, ...level(c), text: `${text}\n${c.message}` } : { id: c.id, severity: 'note', text }]
}

async function upToDate<H>(look: Look<H>, c: Check): Promise<Finding[]> {
  const fetched = await runGit(look, ['git', 'fetch', '--quiet'], 20000)
  if (fetched.exitCode !== 0) return [{ id: c.id, severity: 'warn', text: `git fetch 沒成功，無法確認是不是最新版：${tail(fetched.stderr, 2)}` }]
  const behind = await runGit(look, ['git', 'rev-list', '--count', 'HEAD..@{u}'], 10000)
  if (behind.exitCode !== 0) return []
  const n = Number(String(behind.stdout).trim())
  return n > 0 ? [{ id: c.id, ...level(c), text: `遠端有 ${n} 個本機還沒有的 commit。${c.message}` }] : []
}

export async function worktreeCleanup<H>(look: Look<H>, c: Check): Promise<Finding[]> {
  const root = look.config.root
  const list = (await run(look, ['git', 'worktree', 'list', '--porcelain'])).stdout
  const merged = new Set(
    (await run(look, ['git', 'branch', '--merged', 'HEAD', '--format=%(refname:short)'])).stdout
      .split(/\r?\n/)
      .map((s: string) => s.trim())
      .filter(Boolean),
  )
  const out: Finding[] = []
  let main = ''
  let path = ''
  for (const line of list.split(/\r?\n/)) {
    if (line.startsWith('worktree ')) {
      path = line.slice(9)
      main ||= path
    }
    if (line.startsWith('branch ')) {
      const b = line.slice(7).replace('refs/heads/', '')
      if (path !== main && path.replace(/\\/g, '/') !== root && merged.has(b))
        out.push({ id: c.id, ...level(c), text: `${path}（${b}）：${c.message}` })
    }
  }
  return out
}
