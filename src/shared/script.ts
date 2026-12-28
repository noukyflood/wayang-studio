import { textToWords } from './align'

export interface Line { speaker: string | null; text: string }
const NAME = /^\s*([^:\n]{1,40}?)\s*:\s*(.*)$/
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')

/** Baca naskah "Nama: ucapan". Baru dianggap dialog kalau minimal satu nama cocok dengan tokoh di adegan; null = naskah biasa. */
export function parseScript(text: string, names: string[]): Line[] | null {
  const known = new Set(names.map(norm)), rows = text.split(/\r?\n/).filter((r) => r.trim())
  if (!rows.some((r) => { const m = NAME.exec(r); return m && known.has(norm(m[1])) })) return null
  const out: Line[] = []; let cur: string | null = null
  for (const r of rows) {
    const m = NAME.exec(r)
    if (m && (known.has(norm(m[1])) || m[1].trim().split(/\s+/).length <= 3)) { cur = m[1].trim(); out.push({ speaker: cur, text: m[2] }) }
    else out.push({ speaker: cur, text: r.trim() })
  }
  return out
}
export const sameName = (a: string | null, b: string) => a !== null && norm(a) === norm(b)
export const spokenText = (text: string, names: string[]) => parseScript(text, names)?.map((l) => l.text).join('\n') ?? text

/** Bagi naskah di kata ke-n. null kalau jumlah katanya tidak cocok lagi (naskah sudah diubah setelah lipsync). */
export function splitScript(text: string, names: string[], total: number, n: number): [string, string] | null {
  const lines = parseScript(text, names) ?? text.split(/\r?\n/).filter((r) => r.trim()).map((t): Line => ({ speaker: null, text: t }))
  const a: string[] = [], b: string[] = []; let i = 0
  for (const l of lines) {
    const x: string[] = [], y: string[] = [], pre = l.speaker ? l.speaker + ': ' : ''
    for (const tok of l.text.match(/\([^)]*\)|[^\s(]+|\(/g) ?? []) { (i < n ? x : y).push(tok); i += textToWords(tok).length }
    if (x.length) a.push(pre + x.join(' ')); if (y.length) b.push(pre + y.join(' '))
  }
  return i === total ? [a.join('\n'), b.join('\n')] : null
}
