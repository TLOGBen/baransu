import type { Entry, Machine, Runner } from './ports'

export type Dialect = 'sh' | 'ps' | 'cmd'
export type Reach<H> = { readonly runner: Runner<H>; readonly machine: Machine<H>; readonly h: H }

export type Hole = { readonly text: string; readonly why: 'runs' | 'fed' | 'given' | 'branches' | 'outside' }
export type Place = {
  readonly path: string
  readonly hole?: Hole
  readonly unset?: string
  readonly found?: readonly Entry[]
}
export type Act =
  | { readonly kind: 'delete'; readonly verb: string; readonly places: readonly Place[] }
  | { readonly kind: 'move'; readonly verb: string; readonly places: readonly Place[]; readonly to: Place }
  | { readonly kind: 'fed'; readonly verb: string }
  | { readonly kind: 'git' | 'find'; readonly words: readonly string[]; readonly dir: Place; readonly hole?: Hole }

type Atom = {
  readonly t: string
  readonly live: boolean
  readonly ask?: string
  readonly why?: Hole['why']
  readonly unset?: string
  readonly fixed?: boolean
}
type Value = readonly Atom[]
type Word = { readonly atoms: Value; readonly more: boolean }
type Token = Word | { readonly op: string }

export const DELETES = new Set(['rm', 'rmdir', 'rd', 'del', 'erase', 'unlink', 'ri', 'remove-item', 'rimraf'])
export const MOVES = new Set(['mv', 'move', 'mi', 'move-item'])
const RENAMES = new Set(['ren', 'rni', 'rename-item'])
const GOES = new Set(['cd', 'chdir', 'pushd', 'sl', 'set-location', 'push-location'])
const GOES_BACK = new Set(['popd', 'pop-location'])
const SH_SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh'])
const PS_SHELLS = new Set(['pwsh', 'powershell'])
const MAY_TOUCH = /(?<![\w-])(rm|rmdir|rd|del|erase|unlink|ri|remove-item|rimraf|mv|move|mi|move-item|ren|rename|rni|rename-item|git|find|xargs)(?:\.exe)?(?![\w-])/i
const SH_LEADS = /^(do|then|else|elif|if|while|until|done|fi|esac|\{|\}|!|time|sudo|doas|command|builtin|exec|nohup|env|npx|bunx|pnpx)$/
const PS_KEYWORDS = /^(foreach|for|if|elseif|while|until|switch|catch|param|function)$/i
const DECLARES = /^(export|local|readonly|declare|typeset)$/
const PS_VALUED = ['path', 'literalpath', 'destination', 'newname', 'filter', 'include', 'exclude', 'erroraction', 'errorvariable', 'warningaction', 'outvariable', 'credential', 'stream']
const PS_SHORT: Readonly<Record<string, string>> = { ea: 'erroraction', ev: 'errorvariable', wa: 'warningaction', ov: 'outvariable', lp: 'literalpath', pspath: 'literalpath' }
const PS_SWITCHES = ['recurse', 'force', 'confirm', 'whatif', 'verbose', 'debug', 'passthru']
const MARKS: Readonly<Record<string, string>> = { '*': '\ue000', '?': '\ue001', '[': '\ue002', ']': '\ue003' }
const MARKED = /[\ue000-\ue003]/
const MOST = 2000
const SHELL_ONLY = /^(env|variable|function|alias):/i
const NOT_FILES = /^(hk\w+|registry|cert|wsman):/i

const isOp = (t: Token): t is { readonly op: string } => 'op' in t
const textOf = (v: Value) => v.map(a => a.t).join('')
const plain = (t: string): Value => [{ t, live: false }]
const unknown = (t: string, why: Hole['why']): Atom => ({ t, live: false, ask: '', why })
const slash = (p: string) => p.replace(/\\/g, '/')
const unmark = (p: string) => p.replace(/[\ue000-\ue003]/g, c => '*?[]'[c.charCodeAt(0) - 0xe000])
const programOf = (v: Value) => slash(textOf(v)).replace(/^.*\//, '').toLowerCase().replace(/\.(exe|cmd|bat)$/, '')

type Body = { readonly end: string; readonly tabs: boolean; readonly length: number }
function bodyAt(text: string, i: number): Body | undefined {
  const m = /^<<(-?)[ \t]*(?:'([^'\n]*)'|"([^"\n]*)"|\\?([^\s;&|<>()'"`]+))/.exec(text.slice(i, i + 200))
  return m ? { end: m[2] ?? m[3] ?? m[4], tabs: m[1] === '-', length: m[0].length } : undefined
}

function pastBody(text: string, from: number, b: Body): number {
  let i = from
  while (i < text.length) {
    const nl = text.indexOf('\n', i)
    const line = text.slice(i, nl < 0 ? text.length : nl).replace(/\r$/, '')
    i = nl < 0 ? text.length : nl + 1
    if ((b.tabs ? line.replace(/^\t+/, '') : line) === b.end) break
  }
  return i
}

function closing(text: string, at: number): number {
  const open = text[at]
  const close = open === '(' ? ')' : '}'
  let depth = 0
  let quote = ''
  for (let i = at; i < text.length; i++) {
    const c = text[i]
    if (quote) {
      if (c === quote) quote = ''
    } else if (c === '"' || c === "'") quote = c
    else if (c === '<' && bodyAt(text, i)) i = pastBody(text, text.indexOf('\n', i) + 1 || text.length, bodyAt(text, i)!) - 1
    else if (c === open) depth++
    else if (c === close && --depth === 0) return i + 1
  }
  return text.length
}

function askedAt(text: string, i: number, d: Dialect, quoted: boolean): { raw: string; ask: string } | undefined {
  const at = (re: RegExp) => {
    re.lastIndex = i
    return re.exec(text)
  }
  if (d === 'cmd') {
    const m = at(/%(\w+)%/y)
    return m ? { raw: m[0], ask: `env:${m[1]}` } : undefined
  }
  if (text[i] === '`') {
    const end = text.indexOf('`', i + 1)
    return { raw: text.slice(i, end < 0 ? text.length : end + 1), ask: '' }
  }
  if (text[i + 1] === '(' || text[i + 1] === '{') {
    const raw = text.slice(i, closing(text, i + 1))
    const name = raw.slice(2, -1)
    return { raw, ask: text[i + 1] === '{' && /^[\w:]+$/.test(name) ? name : '' }
  }
  const m = at(d === 'ps' ? /\$(?:env:\w+|\w+|[$?^])/iy : /\$(?:[A-Za-z_]\w*|\d|[@*#?!$-])/y)
  if (!m) return undefined
  const tail = d === 'ps' && !quoted ? /^(?:\.\w+|\[[^\]]*\]|\([^)]*\))+/.exec(text.slice(i + m[0].length, i + m[0].length + 200)) : null
  return { raw: m[0] + (tail?.[0] ?? ''), ask: tail ? '' : m[0].slice(1) }
}

function tokens(text: string, d: Dialect): Token[] {
  const out: Token[] = []
  const bodies: Body[] = []
  const escape = d === 'sh' ? '\\' : d === 'ps' ? '`' : '^'
  let atoms: Atom[] | undefined
  let more = false
  let skip = false
  let first = ''
  const add = (t: string, live: boolean, ask?: string) => {
    ;(atoms ??= []).push(ask === undefined ? { t, live } : { t, live, ask })
  }
  const end = () => {
    if (!atoms) return
    if (!skip) {
      first ||= textOf(atoms)
      out.push({ atoms, more })
    }
    atoms = undefined
    more = skip = false
  }
  const op = (o: string) => {
    end()
    skip = false
    first = ''
    out.push({ op: o })
  }
  const quoted = (from: number): number => {
    const q = text[from]
    let run = ''
    const flush = () => {
      add(run, false)
      run = ''
    }
    let i = from + 1
    for (; i < text.length; i++) {
      const c = text[i]
      if (c === q) {
        if (d !== 'ps' || text[i + 1] !== q) break
        run += q
        i++
      } else if (q === '"' && c === escape && (d === 'ps' || (d === 'sh' && '$`"\\\n'.includes(text[i + 1] ?? ' ')))) {
        i++
        if (text[i] !== '\n') run += text[i] ?? ''
      } else if (q === '"' && (d === 'cmd' ? c === '%' : c === '$' || (d === 'sh' && c === '`'))) {
        const a = askedAt(text, i, d, true)
        if (!a) run += c
        else {
          flush()
          add(a.raw, false, a.ask)
          i += a.raw.length - 1
        }
      } else run += c
    }
    flush()
    return i + 1
  }
  for (let i = 0; i < text.length; ) {
    const c = text[i]
    const next = text[i + 1]
    if (c === escape && next !== undefined) {
      const eol = next === '\n' ? 2 : next === '\r' && text[i + 2] === '\n' ? 3 : 0
      if (!eol) add(next, false)
      i += eol || 2
    } else if (d === 'ps' && c === '@' && (next === "'" || next === '"') && /^[ \t]*\r?\n/.test(text.slice(i + 2, i + 40))) {
      const close = text.indexOf(`\n${next}@`, i + 2)
      const stop = close < 0 ? text.length : close
      add(text.slice(text.indexOf('\n', i) + 1, stop), false, next === '"' && text.slice(i, stop).includes('$') ? '' : undefined)
      i = close < 0 ? text.length : close + 3
    } else if (c === '"' || (c === "'" && d !== 'cmd')) i = quoted(i)
    else if (d === 'sh' && c === '$' && next === "'") i++
    else if (d === 'cmd' ? c === '%' : c === '$' || (d === 'sh' && c === '`')) {
      const a = askedAt(text, i, d, false)
      add(a ? a.raw : c, true, a?.ask)
      i += a ? a.raw.length : 1
    } else if (c === '\n') {
      end()
      i++
      for (const b of bodies.splice(0)) i = pastBody(text, i, b)
      const last = out[out.length - 1]
      if (!(d === 'ps' && more) && !(last && isOp(last) && /^(\|\|?|&&)$/.test(last.op))) op(';')
    } else if (c === ' ' || c === '\t' || c === '\r') {
      end()
      i++
    } else if (c === ';') {
      op(';')
      i++
    } else if (c === '#' && !atoms && d !== 'cmd') {
      const nl = text.indexOf('\n', i)
      i = nl < 0 ? text.length : nl
    } else if (c === '<' || c === '>' || (c === '&' && next === '>')) {
      if (atoms?.every(a => a.live && /^[\d*]$/.test(a.t))) atoms = undefined
      else end()
      const here = d === 'sh' ? bodyAt(text, i) : undefined
      if (here) {
        bodies.push(here)
        i += here.length
      } else {
        while (i < text.length && '<>&|'.includes(text[i])) i++
        skip = true
      }
    } else if (c === '&' || c === '|') {
      const two = next === c
      op(two ? c + c : c)
      i += two || (c === '|' && next === '&') ? 2 : 1
    } else if (d === 'ps' && c === ',') {
      end()
      more = true
      i++
    } else if (d === 'ps' && c === '(' && atoms && textOf(atoms) === '@') {
      const stop = closing(text, i)
      const list = tokens(text.slice(i + 1, stop - 1), d).filter((t): t is Word => !isOp(t))
      atoms = undefined
      out.push(...list.map((w, k) => ({ atoms: w.atoms, more: k > 0 || more })))
      more = false
      i = stop
    } else if (d === 'ps' && c === '(' && (atoms || (first && !PS_KEYWORDS.test(first)))) {
      const stop = closing(text, i)
      add(text.slice(i, stop), true, '')
      i = stop
    } else if (c === '(' || c === ')' || (d === 'ps' && (c === '{' || c === '}'))) {
      op(c)
      i++
    } else {
      add(c, true)
      i++
    }
  }
  end()
  return out
}

function braces(w: Value): Value[] {
  let depth = 0
  let open = 0
  let cuts: number[] = []
  for (let i = 0; i < w.length; i++) {
    if (!w[i].live || w[i].ask !== undefined) continue
    if (w[i].t === '{') {
      if (depth++ === 0) {
        open = i
        cuts = []
      }
    } else if (w[i].t === ',' && depth === 1) cuts.push(i)
    else if (w[i].t === '}' && depth > 0 && --depth === 0) {
      const range = /^-?\w+\.\.-?\w+/.test(textOf(w.slice(open + 1, i)))
      const each = cuts.length ? [...cuts, i].map((c, k) => w.slice(k ? cuts[k - 1] + 1 : open + 1, c)) : range ? [[unknown(textOf(w.slice(open, i + 1)), 'runs')]] : []
      if (each.length) return each.flatMap(x => braces([...w.slice(0, open), ...x, ...w.slice(i + 1)])).slice(0, MOST)
    }
  }
  return [w]
}

function atSpaces(v: Value): Value[] {
  const out: Atom[][] = [[]]
  for (const a of v) {
    if (a.live && a.ask === undefined && /^\s$/.test(a.t)) out.push([])
    else out[out.length - 1].push(a)
  }
  return out.filter(x => x.length)
}

function normal(path: string): string {
  const out: string[] = []
  for (const part of path.split('/')) {
    if (part === '..') {
      if (out.length > 1) out.pop()
    } else if (part !== '.' && (part !== '' || out.length === 0)) out.push(part)
  }
  const joined = out.join('/')
  return joined === '' ? '/' : /^[A-Za-z]:$/.test(joined) ? `${joined}/` : joined
}

function nameTest(part: string, d: Dialect): (name: string) => boolean {
  let re = ''
  for (let i = 0; i < part.length; i++) {
    const c = part[i]
    const close = c === MARKS['['] ? part.indexOf(MARKS[']'], i + 2) : -1
    if (c === MARKS['*']) re += '.*'
    else if (c === MARKS['?']) re += '.'
    else if (close > 0) {
      re += `[${unmark(part.slice(i + 1, close)).replace(/^!/, '^').replace(/[\\\]]/g, '\\$&')}]`
      i = close
    } else re += unmark(c).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }
  const test = new RegExp(`^${d === 'sh' && MARKED.test(part[0]) ? '(?!\\.)' : ''}${re}$`, d === 'sh' ? 's' : 'is')
  return name => test.test(name)
}

type Vars = Map<string, readonly Value[]>

export async function readActs<H>(on: Reach<H>, command: string, cwd: Place, d: Dialect, known: Vars = new Map()): Promise<Act[]> {
  if (!MAY_TOUCH.test(command)) return []
  const acts: Act[] = []
  const toks = tokens(command, d)
  const windows = /^[A-Za-z]:/.test(cwd.path)
  let vars: Vars = new Map(known)
  let dir = cwd
  let back = cwd
  const env = async (name: string) => on.machine.env(on.h, name)
  const home = async () => (d === 'sh' ? ((await env('HOME')) ?? (await env('USERPROFILE'))) : ((await env('USERPROFILE')) ?? (await env('HOME'))))
  const dirValue = (): Value => [dir.hole ? unknown(dir.hole.text, dir.hole.why) : { t: dir.path, live: false }]

  const look = async (a: Atom): Promise<readonly Value[]> => {
    const hole = (why: Hole['why']): readonly Value[] => [[{ ...a, ask: '', why }]]
    if (a.why) return [[a]]
    const name = d === 'sh' ? (a.ask ?? '') : (a.ask ?? '').toLowerCase()
    if (/^(\$\(\s*pwd(\s+-\w)?\s*\)|`pwd`|\(\s*(get-location|pwd)\s*\)(\.path)?|\$pwd\.path)$/i.test(a.t)) return [dirValue()]
    if (!name) return hole('runs')
    const said = vars.get(name)
    if (said) return said
    if (name === (d === 'sh' ? 'PWD' : 'pwd')) return [dirValue()]
    if (d === 'ps' && /^(null|true|false)$/.test(name)) return [plain('')]
    if (d === 'ps' && name === '_') return hole('fed')
    if (!/^[a-z_]/i.test(name)) return hole('given')
    const real = d === 'sh' ? name : name === 'home' ? 'home' : name.startsWith('env:') ? name.slice(4) : ''
    const value = real === '' ? undefined : real.toLowerCase() === 'home' ? await home() : await env(real)
    if (value !== undefined) return [plain(value)]
    if (real && (await env('PATH')) === undefined) return hole('runs')
    return [[{ t: '', live: false, unset: a.t }]]
  }

  const fill = async (w: Value): Promise<Atom[]> => {
    const out: Atom[] = []
    for (const a of w) {
      if (a.ask === undefined) {
        out.push(a)
        continue
      }
      const v = (await look(a)).flatMap((x, k) => (k ? [{ t: ' ', live: a.live }, ...x] : x))
      out.push(...v.flatMap(x => (x.fixed || x.unset || x.ask !== undefined || !a.live || d !== 'sh' ? [x.fixed ? x : { ...x, live: x.ask !== undefined && a.live }] : [...x.t].map(t => ({ t, live: true })))))
    }
    return out
  }

  const fromHome = async (w: Value): Promise<Value> => {
    const lead = w[0]
    if (!lead || d === 'cmd' || lead.ask !== undefined || lead.t[0] !== '~' || (d === 'sh' && !lead.live)) return w
    const after = lead.t[1] ?? w[1]?.t[0]
    const at = after === undefined || after === '/' || after === '\\' ? await home() : undefined
    return at === undefined ? w : [{ t: at, live: false }, { t: lead.t.slice(1), live: lead.live }, ...w.slice(1)]
  }

  const expand = async (w: Value): Promise<Value[]> => {
    const out: Value[] = []
    for (const one of d === 'sh' ? braces(w) : [w]) {
      if (d === 'ps' && one.length === 1 && one[0].ask !== undefined) out.push(...(await look(one[0])))
      else {
        const full = await fill(await fromHome(one))
        out.push(...(d === 'sh' ? atSpaces(full) : [full]))
      }
    }
    return out
  }
  const expandAll = async (ws: readonly Word[]) => {
    const out: Value[] = []
    for (const w of ws) out.push(...(await expand(w.atoms)))
    return out.slice(0, MOST)
  }

  const holeIn = (vs: readonly Value[]): Hole | undefined => {
    for (const v of vs) for (const a of v) if (a.ask !== undefined) return { text: a.t, why: a.why ?? 'runs' }
    return undefined
  }

  const placeOf = async (v: Value, literal = false, base = dir): Promise<Place> => {
    if (d === 'ps' && NOT_FILES.test(textOf(v))) return { path: textOf(v), hole: { text: textOf(v), why: 'outside' } }
    const hole = holeIn([v])
    const unset = v.find(a => a.unset)?.unset
    const wild = (a: Atom) => a.ask === undefined && !literal && (d === 'sh' ? a.live : true)
    let t = slash(v.map(a => (wild(a) ? a.t.replace(d === 'cmd' ? /[*?]/g : /[*?[\]]/g, c => MARKS[c]) : a.t)).join(''))
    if (t === '') return { path: '', ...(unset ? { unset } : {}) }
    if (windows && d === 'sh') {
      t = t.replace(/^\/([A-Za-z])(\/|$)/, (_, x, s) => `${x.toUpperCase()}:${s || '/'}`)
      if (/^\/tmp(\/|$)/.test(t)) t = slash((await env('TEMP')) ?? '/tmp').replace(/\/$/, '') + t.slice(4)
    }
    const blind = v.find(a => a.t !== '')?.ask !== undefined
    const own = blind || /^([A-Za-z]:)?\//.test(t)
    const path = blind ? t : own ? normal(t) : base.path ? normal(`${base.path}/${t}`) : t
    const missing = hole ?? (own ? undefined : base.hole)
    const at: Place = { path: unmark(path), ...(missing ? { hole: missing } : {}), ...(unset ? { unset } : {}) }
    if (missing || !MARKED.test(path)) return at
    const found = await matching(path)
    if (!found.length && d === 'sh' && (await on.runner.probe(on.h, at.path)).kind !== 'missing') return at
    return { ...at, found }
  }

  const matching = async (path: string): Promise<Entry[]> => {
    const parts = path.split('/')
    const from = parts.findIndex(x => MARKED.test(x))
    let heads: Entry[] = [{ name: parts.slice(0, from).join('/'), dir: true }]
    for (const [k, part] of parts.slice(from).entries()) {
      const fits = nameTest(part, d)
      const kept: Entry[] = []
      for (const e of heads.filter(x => x.dir)) {
        const names = await on.runner.list(on.h, k || from > 1 ? e.name : from ? `${e.name}/` : '.')
        kept.push(...(names ?? []).filter(x => fits(x.name)).map(x => ({ name: k || from ? `${e.name}/${x.name}` : x.name, dir: x.dir })))
        if (kept.length >= MOST) break
      }
      heads = kept
    }
    return heads
  }

  type Named = { readonly named: Map<string, Value[]>; readonly loose: Value[][]; readonly on: Set<string> }
  const cmdletWords = async (ws: readonly Word[]): Promise<Named> => {
    const named = new Map<string, Value[]>()
    const loose: Value[][] = []
    const flags = new Set<string>()
    let into: Value[] | undefined
    for (const w of ws) {
      const t = textOf(w.atoms)
      const m = !w.more && w.atoms[0]?.live ? /^-([A-Za-z]+)(:?)/.exec(t) : null
      if (m) {
        const said = m[1].toLowerCase()
        const name = PS_SHORT[said] ?? PS_SWITCHES.find(x => x === said) ?? PS_VALUED.find(x => x.startsWith(said)) ?? PS_SWITCHES.find(x => x.startsWith(said)) ?? said
        into = PS_VALUED.includes(name) ? [] : undefined
        if (into) named.set(name, into)
        else if (!/:\$false$/i.test(t)) flags.add(name)
        if (into && m[2] && w.atoms.length > m[0].length) into.push(...(await expand(w.atoms.slice(m[0].length))))
        if (into?.length) into = undefined
        continue
      }
      const values = await expand(w.atoms)
      if (into && (!into.length || w.more)) into.push(...values)
      else if (w.more && loose.length) loose[loose.length - 1].push(...values)
      else {
        into = undefined
        loose.push(values)
      }
    }
    return { named, loose, on: flags }
  }

  const places = async (vs: readonly Value[], literal = false) => {
    const out: Place[] = []
    for (const v of vs) out.push(await placeOf(v, literal))
    return out
  }

  const cmdlet = async (what: 'delete' | 'move' | 'rename', ws: readonly Word[], fed: readonly Value[] | undefined) => {
    const { named, loose, on: flags } = await cmdletWords(ws)
    if (flags.has('whatif')) return
    const literal = named.has('literalpath')
    const from = named.get('literalpath') ?? named.get('path') ?? (fed && loose.length < (what === 'delete' ? 1 : 2) ? fed : loose.shift()) ?? []
    const picky = ['filter', 'include', 'exclude'].find(x => named.has(x))
    const all = await places(from.filter(v => !SHELL_ONLY.test(textOf(v))), literal)
    const at = picky ? all.map(p => ({ path: p.path, hole: { text: `-${picky} 挑出來的`, why: 'runs' as const } })) : all
    if (what === 'delete') {
      if (at.length) acts.push({ kind: 'delete', verb: '刪除', places: at })
      return
    }
    const to = (named.get(what === 'move' ? 'destination' : 'newname') ?? loose.shift() ?? [])[0]
    if (!to || !at.length) return
    if (what === 'move') acts.push({ kind: 'move', verb: '搬移', places: at, to: await placeOf(to, true) })
    else acts.push({ kind: 'move', verb: '改名', places: at, to: await placeOf(to, true, { ...at[0], path: at[0].path.replace(/\/[^/]*$/, '') }) })
  }

  const asWords = async (ws: readonly Word[]) => {
    const values = await expandAll(ws)
    const stop = values.findIndex(v => textOf(v) === '--')
    const isFlag = (v: Value, k: number) => (stop < 0 || k <= stop) && (textOf(v).startsWith('-') || (d === 'cmd' && /^\/[a-z]/i.test(textOf(v))))
    return { args: values.filter((v, k) => !isFlag(v, k)), values }
  }

  const inner = async (script: string, dialect: Dialect, sees?: Vars) => {
    acts.push(...(await readActs(on, script, dir, dialect, sees)))
  }

  const step = async (given: readonly Word[], before: string, after: string, fed: readonly Value[] | undefined): Promise<void> => {
    let ws = given
    for (const a of ws.flatMap(w => w.atoms)) if (a.ask === '' && /^(\$?\(|`)/.test(a.t)) await inner(a.t.replace(/^\$?\(|^`|[)`]$/g, ''), d, vars)
    if (d === 'sh') while (ws.length && SH_LEADS.test(textOf(ws[0].atoms)) && ws[0].atoms.every(a => a.live)) ws = ws.slice(1)
    const assigned = (w: Word) => {
      const m = /^([A-Za-z_]\w*)(\+?)=/.exec(textOf(w.atoms))
      return m && d === 'sh' && w.atoms.slice(0, m[0].length).every(a => a.live && a.ask === undefined) ? { name: m[1], adds: m[2] !== '', rest: w.atoms.slice(m[0].length) } : undefined
    }
    const keep = async (w: Word, last: boolean) => {
      const m = assigned(w)
      if (!m) return
      const unclear = m.adds || (last && after === '(' && !m.rest.length)
      const v = unclear ? [unknown(`$${m.name}`, 'runs')] : (await fill(await fromHome(m.rest))).map(a => ({ ...a, live: false }))
      const old = vars.get(m.name)
      const either = (branch > 0 || before === '&&' || before === '||') && old && textOf(old[0] ?? []) !== textOf(v)
      vars.set(m.name, [either ? [unknown(`$${m.name}`, 'branches')] : v])
    }
    if (ws.length && ws.every(w => assigned(w))) {
      for (const [k, w] of ws.entries()) await keep(w, k === ws.length - 1)
      return
    }
    while (ws.length && assigned(ws[0])) ws = ws.slice(1)
    if (d === 'sh') while (ws.length && SH_LEADS.test(textOf(ws[0].atoms))) ws = ws.slice(1)
    if (!ws.length) return
    const head = ws[0].atoms
    const rest = ws.slice(1)
    if (d === 'ps' && head.length === 1 && head[0].ask && /^[+]?=$/.test(textOf(rest[0]?.atoms ?? []))) {
      const said = rest.slice(1)
      const lead = said[0]?.atoms[0]
      const simple = textOf(rest[0].atoms) === '=' && after !== '|' && lead && (!lead.live || lead.ask !== undefined) && said.slice(1).every(w => w.more)
      const values = simple ? await expandAll(said) : [[unknown(head[0].t, 'runs')]]
      const name = head[0].ask.toLowerCase()
      const old = vars.get(name)
      const either = branch > 0 && old && old.map(textOf).join() !== values.map(textOf).join()
      vars.set(name, either ? [[unknown(head[0].t, 'branches')]] : values)
      if (!simple) await step(said, before, after, fed)
      return
    }
    const program = programOf(head)
    if (d === 'sh' && DECLARES.test(program)) {
      for (const w of rest) await keep(w, false)
    } else if (d === 'sh' && program === 'read') {
      for (const w of rest) if (/^[A-Za-z_]\w*$/.test(textOf(w.atoms))) vars.set(textOf(w.atoms), [[unknown(`$${textOf(w.atoms)}`, 'fed')]])
    } else if (GOES.has(program)) {
      const { named, loose } = d === 'ps' ? await cmdletWords(rest) : { named: new Map<string, Value[]>(), loose: (await asWords(rest)).values.filter(v => !/^(--|-[LPe]|\/d)$/.test(textOf(v))).map(v => [v]) }
      const to = (named.get('path') ?? named.get('literalpath') ?? loose[0] ?? [])[0]
      const was = dir
      if (!to) {
        const at = await home()
        if (d === 'sh' && at) dir = { path: normal(slash(at)) }
      } else if (textOf(to) === '-') dir = back
      else {
        const p = await placeOf(to)
        if (p.path) dir = p.found ? (p.found.length === 1 ? { path: p.found[0].name } : { path: p.path, hole: { text: p.path, why: 'runs' } }) : p
      }
      back = was
    } else if (GOES_BACK.has(program)) dir = back
    else if (SH_SHELLS.has(program) || PS_SHELLS.has(program)) {
      const at = rest.findIndex(w => (SH_SHELLS.has(program) ? /^-[a-z]*c$/ : /^-(c|command)$/i).test(textOf(w.atoms)))
      const script = at < 0 ? [] : await expandAll(SH_SHELLS.has(program) ? rest.slice(at + 1, at + 2) : rest.slice(at + 1))
      if (script.length) await inner(script.map(textOf).join(' '), SH_SHELLS.has(program) ? 'sh' : 'ps')
    } else if (program === 'cmd') {
      const at = rest.findIndex(w => /^\/\/?[ck]$/i.test(textOf(w.atoms)))
      const script = at < 0 ? [] : await expandAll(rest.slice(at + 1))
      if (script.length) await inner(script.length === 1 ? textOf(script[0]) : script.map(v => (/\s/.test(textOf(v)) ? `"${textOf(v)}"` : textOf(v))).join(' '), 'cmd')
    } else if (program === 'eval' && d === 'sh') await inner((await expandAll(rest)).map(textOf).join(' '), 'sh', vars)
    else if (program === 'xargs') {
      const runs = rest.map(w => programOf(w.atoms)).find(x => DELETES.has(x) || MOVES.has(x))
      if (runs) acts.push({ kind: 'fed', verb: DELETES.has(runs) ? '刪除' : '搬移' })
    } else if (program === 'find') {
      const { values } = await asWords(rest)
      const words = values.map(textOf)
      if (words.includes('-delete') || words.some((x, k) => /^-(exec|execdir|ok)$/.test(x) && DELETES.has(words[k + 1] ?? '')))
        acts.push({ kind: 'find', words, dir, ...(holeIn(values) ? { hole: holeIn(values) } : {}) })
    } else if (program === 'git') await git(rest)
    else if (DELETES.has(program) || MOVES.has(program) || RENAMES.has(program) || (d === 'cmd' && program === 'rename')) {
      const what = DELETES.has(program) ? 'delete' : MOVES.has(program) ? 'move' : 'rename'
      if (d === 'ps' && program !== 'rimraf') {
        await cmdlet(what, rest, fed)
        return
      }
      const { args, values } = await asWords(rest)
      if (what === 'delete') {
        if (args.length) acts.push({ kind: 'delete', verb: '刪除', places: await places(args) })
        return
      }
      const into = values.findIndex(v => /^(-t|--target-directory(=.*)?)$/.test(textOf(v)))
      const named = into < 0 ? undefined : textOf(values[into]).includes('=') ? values[into].slice('--target-directory='.length) : values[into + 1]
      const to = named ?? args[args.length - 1]
      const from = named ? args.filter(v => v !== named) : args.slice(0, -1)
      if (!to || !from.length) return
      const at = await places(from)
      acts.push({
        kind: 'move', verb: what === 'move' ? '搬移' : '改名', places: at,
        to: await placeOf(to, false, what === 'move' ? dir : { ...at[0], path: at[0].path.replace(/\/[^/]*$/, '') }),
      })
    }
  }

  const git = async (rest: readonly Word[]) => {
    const values = await expandAll(rest)
    const words = values.map(textOf)
    let i = 0
    let at = dir
    for (; i < words.length && words[i].startsWith('-'); i++) {
      if (words[i] === '-C' && values[i + 1]) at = await placeOf(values[i + 1], true, at)
      if (words[i] === '-C' || words[i] === '-c') i++
    }
    const sub = words[i]
    const args = values.slice(i + 1)
    const has = (...x: string[]) => words.slice(i + 1).some(w => x.includes(w))
    if (sub === 'rm') {
      const named = args.filter(v => !textOf(v).startsWith('-'))
      if (has('--cached') || !named.length) return
      const out: Place[] = []
      for (const v of named) out.push(await placeOf(v, false, at))
      acts.push({ kind: 'delete', verb: 'git rm 刪除', places: out })
    } else if (
      sub === 'clean' || (sub === 'restore' && (!has('--staged', '-S') || has('--worktree', '-W'))) || (sub === 'reset' && has('--hard')) || (sub === 'checkout' && has('--')) ||
      (sub === 'branch' && has('-D', '-d', '--delete')) || (sub === 'worktree' && words[i + 1] === 'remove') ||
      (sub === 'stash' && (words[i + 1] === 'drop' || words[i + 1] === 'clear'))
    ) {
      const hole = holeIn(args)
      acts.push({ kind: 'git', words: words.slice(i), dir: at, ...(hole ? { hole } : {}) })
    }
  }

  let branch = 0
  const walk = async (from: number, to: number): Promise<void> => {
    const outer: { dir: Place; vars: Vars }[] = []
    let ws: Word[] = []
    let before = ';'
    let fed: readonly Value[] | undefined
    for (let i = from; i <= to; i++) {
      const tok = i < to ? toks[i] : { op: ';' }
      if (!isOp(tok)) {
        ws.push(tok)
        continue
      }
      const w = ws
      ws = []
      const said = textOf(w[0]?.atoms ?? [])
      const inPipe = before === '|' ? (fed ?? [[unknown('$_', 'fed')]]) : undefined
      if (d === 'sh') {
        for (const x of w) {
          const t = x.atoms.every(a => a.live) ? textOf(x.atoms) : ''
          if ((t === 'if' && x === w[0]) || (t === 'case' && x === w[0])) branch++
          if ((t === 'fi' || t === 'esac') && x === w[0]) branch = Math.max(0, branch - 1)
        }
        const at = w.findIndex(x => textOf(x.atoms) === 'for')
        if (at >= 0 && at <= 2 && w[at + 1] && textOf(w[at + 2]?.atoms ?? []) === 'in') {
          const stop = loopEnd(i + 1, to)
          const each = await expandAll(w.slice(at + 3))
          for (const v of each) {
            vars.set(textOf(w[at + 1].atoms), [v.map(a => ({ ...a, fixed: true }))])
            await walk(i + 1, stop)
          }
          i = stop
          before = ';'
          continue
        }
      }
      if (d === 'ps' && /^foreach$/i.test(said) && w.length === 1 && tok.op === '(') {
        const shut = matched(i, to, '(', ')')
        const list = toks.slice(i + 1, shut)
        const name = !list.length || isOp(list[0]) ? undefined : list[0].atoms[0]?.ask
        const said = list.slice(2)
        const lead = said[0] && !isOp(said[0]) ? said[0].atoms[0] : undefined
        const simple = said.every(x => !isOp(x)) && lead && (!lead.live || lead.ask !== undefined)
        const each = simple ? await expandAll(said as Word[]) : [[unknown(`$${name}`, 'runs')]]
        const stop = toks[shut + 1] && isOp(toks[shut + 1]) ? matched(shut + 1, to, '{', '}') : shut
        for (const v of each) {
          if (name) vars.set(name.toLowerCase(), [v])
          await walk(shut + 2, stop)
        }
        i = stop
        before = ';'
        continue
      }
      if (d === 'ps' && /^(foreach-object|foreach|%)$/i.test(said) && w.length === 1 && tok.op === '{') {
        const stop = matched(i, to, '{', '}')
        for (const v of inPipe ?? []) {
          vars.set('_', [v])
          await walk(i + 1, stop)
        }
        vars.delete('_')
        i = stop
        before = ';'
        continue
      }
      if (d === 'ps' && tok.op === '{') branch++
      const lead = w[0]?.atoms[0]
      const isList = d === 'ps' && lead && (!lead.live || lead.ask !== undefined) && w.slice(1).every(x => x.more)
      if (tok.op === '|') fed = isList ? await expandAll(w) : undefined
      if (w.length && !isList) await step(w, before, tok.op, inPipe)
      if (d === 'ps' && tok.op === '}') branch = Math.max(0, branch - 1)
      if (d === 'sh' && tok.op === '(') outer.push({ dir, vars: new Map(vars) })
      if (d === 'sh' && tok.op === ')') {
        const saved = outer.pop()
        if (saved) ({ dir, vars } = saved)
      }
      before = tok.op
    }
  }
  const loopEnd = (from: number, to: number): number => {
    let depth = 1
    let first = true
    for (let i = from; i < to; i++) {
      const tok = toks[i]
      if (isOp(tok)) {
        first = true
        continue
      }
      const t = tok.atoms.every(a => a.live) ? textOf(tok.atoms) : ''
      if (first && /^(for|while|until|select)$/.test(t)) depth++
      if (first && t === 'done' && --depth === 0) return i
      first = first && /^(do|then|else|\{|!)$/.test(t)
    }
    return to
  }
  const matched = (from: number, to: number, open: string, close: string): number => {
    let depth = 0
    for (let i = from; i < to; i++) {
      const tok = toks[i]
      if (!isOp(tok)) continue
      if (tok.op === open) depth++
      if (tok.op === close && --depth === 0) return i
    }
    return to
  }

  await walk(0, toks.length)
  return acts
}
