import type { Card, Check, Finding, PathRow } from './types'

export const MOMENT = { edit: '改檔', commit: 'commit 前', push: 'push 前', committed: 'commit 後', pushed: 'push 後', done: '收尾前', bash: '指令', manual: '手動', skill: 'skill 前', reply: '回應後', stop: '結束這一輪前', agent: 'subagent 結束後', compact: '壓縮', file: '對話之外改檔後', after: '時間到' } as const

export function render(moment: keyof typeof MOMENT, where: string, all: readonly Finding[]): string {
  const findings = all.filter(f => !f.quiet)
  const errors = findings.filter(f => f.severity === 'error').length
  const warns = findings.filter(f => f.severity === 'warn').length
  const head = `lint · ${MOMENT[moment]}${where ? ' · ' + where : ''}：${errors} error、${warns} warn`
  const mark = { error: '✖', check: '⏸', warn: '⚠', retry: '↻', note: '·' } as const
  return [head, ...findings.map(f => `${mark[f.severity]} ${f.id}：${f.text}`)].join('\n')
}

export function summarize(moment: string, findings: readonly Finding[], o: { edited?: boolean } = {}): Card | null {
  const shown = findings.filter(f => f.severity !== 'note' || f.quiet)
  if (!shown.length) return null
  const errors = shown.filter(f => f.severity === 'error').length
  const warns = shown.filter(f => f.severity === 'warn').length
  const redos = shown.filter(f => f.severity === 'retry').length
  const counts = [errors ? `${errors} error` : '', warns ? `${warns} warn` : '', redos ? `${redos} 重新` : ''].filter(Boolean).join('、')
  const meta = `lint · ${moment}${counts ? ` · ${counts}` : ''}`
  if (errors && o.edited) return { kind: 'edited', title: '改好了，但這個檔有 error', meta, lines: shown, footer: '下一步先修這裡' }
  return { kind: errors ? 'error' : warns ? 'warn' : redos ? 'retry' : 'note', meta, lines: shown }
}

export function cardText(d: Card): string {
  const mark = { error: '✖', check: '⏸', warn: '⚠', retry: '↻', note: '·' } as const
  return [
    d.title ? `${d.meta}：${d.title}` : d.meta,
    ...d.lines.map(f => `${mark[f.severity]} ${f.id ? `${f.id}：` : ''}${f.text}`),
    ...(d.paths ?? []).map(r => `  ${r.verb} ${r.path}${r.to ? ` → ${r.to}` : ''}${r.meta ? `（${r.meta}）` : ''}`),
    ...(d.footer ? [`→ ${d.footer}`] : []),
  ].join('\n')
}

export function cardOf(moment: string, findings: readonly Finding[], o: { kind?: Card['kind']; title?: string; footer?: string } = {}): Card {
  const d = summarize(moment, findings) ?? { kind: 'note' as const, meta: `lint · ${moment}`, lines: [...findings] }
  return { ...d, ...(o.kind ? { kind: o.kind } : {}), ...(o.title ? { title: o.title } : {}), ...(o.footer ? { footer: o.footer } : {}) }
}

export function skillCard(head: string, findings: readonly Finding[], stop: boolean, review: boolean): Card {
  const meta = head.replace('：', ' · ')
  const lines = [...findings]
  if (stop) return { kind: 'stop', title: '停下，不要 commit', meta, lines, footer: '把 error 回報給使用者，修好再收尾' }
  if (review) return { kind: 'record', title: 'Lint 紀錄', meta, lines, footer: '照 review 自己的判定規則讀' }
  const loud = findings.filter(f => !f.quiet)
  const errors = loud.filter(f => f.severity === 'error').length
  const warns = loud.filter(f => f.severity === 'warn').length
  if (errors) return { kind: 'scanError', title: `跑完，發現 ${errors} 個 error${warns ? `、${warns} 個 warn` : ''}`, meta, lines }
  if (warns) return { kind: 'scanWarn', title: `跑完，發現 ${warns} 個 warn`, meta, lines }
  return { kind: 'scan', title: '跑完，沒有發現', meta, lines }
}

export type PathGroup = { verb: string; count: string; from?: string; to?: string; rows: { kind: PathRow['kind']; dir: string; name: string; meta?: string; warn?: boolean }[] }
export function pathGroups(rows: readonly PathRow[]): PathGroup[] {
  const groups: { verb: string; to?: string; rows: PathRow[] }[] = []
  for (const r of rows) {
    const g = groups.find(x => x.verb === r.verb && x.to === r.to)
    if (g) g.rows.push(r)
    else groups.push({ verb: r.verb, ...(r.to !== undefined ? { to: r.to } : {}), rows: [r] })
  }
  const split = (p: string) => {
    const m = /^(.*\/)?([^/]+\/?)$/.exec(p)
    return { dir: m?.[1] ?? '', name: m?.[2] ?? p }
  }
  return groups.map(g => {
    const parts = g.rows.map(r => ({ r, ...split(r.path) }))
    const shared = g.to !== undefined && parts.every(x => x.dir && x.dir === parts[0].dir) ? parts[0].dir : ''
    const folders = g.rows.filter(r => r.kind === 'folder').length
    const files = g.rows.filter(r => r.kind === 'file' || r.kind === 'missing').length
    const other = g.rows.length - folders - files
    const count = [folders ? `${folders} 個資料夾` : '', files ? `${files} 個檔案` : '', other ? `${other} 項` : ''].filter(Boolean).join('、')
    return {
      verb: g.verb, count, ...(shared ? { from: shared } : {}), ...(g.to !== undefined ? { to: g.to } : {}),
      rows: parts.map(({ r, dir, name }) => ({ kind: r.kind, dir: shared ? '' : dir, name, ...(r.meta ? { meta: r.meta } : {}), ...(r.warn ? { warn: true } : {}) })),
    }
  })
}

export type Scripts = { han: number; hiragana: number; kana: number; letters: number }

export function scripts(text: string): Scripts {
  const n = (re: RegExp) => (text.match(re) ?? []).length
  const hiragana = n(/\p{Script=Hiragana}/gu)
  return { han: n(/\p{Script=Han}/gu), hiragana, kana: hiragana + n(/\p{Script=Katakana}/gu), letters: n(/\p{L}/gu) }
}

export function hanShare(text: string): Scripts {
  return scripts(text.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`\n]*`/g, ' ').replace(/https?:\/\/\S+/g, ' ')
    .replace(/[A-Za-z0-9_$-]*[._/\\][A-Za-z0-9_$./\\-]+|\b[a-z]+[A-Z][A-Za-z0-9]*\b/g, ' '))
}

export function japanese(s: Scripts): boolean {
  return s.letters > 0 && (s.hiragana / s.letters > 0.15 || s.kana / s.letters > 0.7)
}

export function restateNote(c: Check, userLanguage: string | undefined, text: string): string {
  const how = c.redo ?? `先照 /baransu:huh 的方式，用使用者的語言（${userLanguage}）把這段重新說一次——白話、不加術語，說的是同一件事；之後寫給使用者看的文字一律用這個語言。`
  return `baransu lint（${c.id}，重新）：剛才給使用者的那段寫成${japanese(hanShare(text)) ? '日文' : '英文'}了。${how}那段原文：\n"""\n${text}\n"""`
}

export function slipHead(text: string): string {
  return `${text.split('\n')[0].slice(0, 40)}…`
}

export const CORRECTION = /又犯|又錯|又忘|又來了|不是這樣|(?<!對)不對(?!勁)|錯了|說過(?!話)|講過(?!話)|跟你說|別再|不要再|為什麼又|\bagain\b|\bwrong\b|told you|\bstop doing\b|don'?t do that/i
