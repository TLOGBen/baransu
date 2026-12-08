export const dirOf = (p: string): string => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '')

export const stemOf = (p: string): string => {
  const base = p.slice(p.lastIndexOf('/') + 1)
  return base.includes('.') ? base.slice(0, base.lastIndexOf('.')) : base
}

export function joinPath(from: string, rel: string): string {
  return normalise(`${dirOf(from)}/${rel}`)
}

export function normalise(p: string): string {
  const out: string[] = []
  for (const seg of p.split('/')) {
    if (seg === '' || seg === '.') continue
    if (seg === '..' && out.length && out[out.length - 1] !== '..') out.pop()
    else out.push(seg)
  }
  return out.join('/')
}

export const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
