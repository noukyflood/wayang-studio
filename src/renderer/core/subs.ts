import { textToWords } from '../../shared/align'
import { parseScript, type Line } from '../../shared/script'
import { clipDur, clipIn, uid, type AudioClip, type Project, type Scene, type Sub, type SubStyle } from '../../shared/types'
import type { GL, Tex } from './gl'
import type { Segment } from './exporter'
import { matScale, type Mat } from './math'

export const defaultStyle = (p: Pick<Project, 'width' | 'height'>): SubStyle => ({ look: 'tepi', size: p.height > p.width ? 6.4 : 5.4, y: p.height > p.width ? 0.76 : 0.93, color: '#ffffff', mark: null, font: 'Segoe UI', cut: p.height > p.width ? 'pendek' : 'kalimat', upper: false })
export const styleOf = (p: Project): SubStyle => p.subStyle ?? defaultStyle(p)

interface Tok { text: string; a: number; b: number; stop: boolean; line: number }
/** Kata naskah seperti yang ditulis (huruf besar, tanda baca, angka) dengan waktu dari lipsync. null kalau jumlah katanya tidak cocok lagi. */
export function timedTokens(text: string, names: string[], starts: number[], ends?: number[]): Tok[] | null {
  const lines = parseScript(text, names) ?? text.split(/\r?\n/).map((t): Line => ({ speaker: null, text: t })), out: Tok[] = []; let i = 0
  lines.forEach((l, line) => {
    let lead = ''
    for (const w of l.text.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').split(/\s+/).filter(Boolean)) {
      const n = textToWords(w).length, last = out[out.length - 1]
      if (!n) { if (last && last.line === line) last.text += /^[.,!?…]+$/.test(w) ? w : ' ' + w; else lead += w + ' '; continue }
      const a = starts[i], e = ends?.[i + n - 1] ?? Math.min(starts[i + n] ?? Infinity, (starts[i + n - 1] ?? 0) + 0.12 + w.length * 0.07)
      out.push({ text: lead + w, a, b: e, stop: false, line }); lead = ''; i += n
    }
  })
  for (const t of out) t.stop = /[.!?…]["'”’)]*$/.test(t.text)
  return i === starts.length && starts.length ? out : null
}
/** Kelompokkan kata jadi potongan yang enak dibaca: berhenti di akhir kalimat, jeda, atau ganti pembicara, lalu dibagi rata kalau kepanjangan. */
export function groupTokens(ts: Tok[], cut: SubStyle['cut'], tall: boolean): Tok[][] {
  if (cut === 'kata') return ts.map((t) => [t])
  const max = cut === 'pendek' ? 20 : tall ? 44 : 72, runs: Tok[][] = []
  ts.forEach((t, i) => { const q = ts[i - 1]; if (!q || q.stop || q.line !== t.line || t.a - q.b > 0.7) runs.push([]); runs[runs.length - 1].push(t) })
  const len = (r: Tok[]) => r.reduce((n, t) => n + t.text.length + 1, -1)
  return runs.flatMap((r) => {
    const parts = Math.ceil(len(r) / max); if (parts < 2) return [r]
    const goal = len(r) / parts, out: Tok[][] = [[]]
    r.forEach((t, i) => {
      const cur = out[out.length - 1], n = len(cur), left = r.slice(i)
      const comma = cur.length && /[,;:–—]$/.test(cur[cur.length - 1].text) && n > goal * 0.6 && len(left) > goal * 0.5
      if (cur.length && (n + 1 + t.text.length > max || comma || (n + t.text.length / 2 > goal && len(left) > 6 && out.length < parts))) out.push([t]); else cur.push(t)
    })
    return out
  })
}
/** Subtitle untuk satu rekaman, dalam frame adegan. */
export function buildSubs(p: Project, s: Scene, c: AudioClip, starts: number[], ends?: number[]): Sub[] | null {
  const ts = timedTokens(c.text ?? '', s.layers.filter((l) => l.type === 'actor').map((l) => l.name), starts, ends); if (!ts) return null
  const dur = clipDur(c, p.assets.find((a) => a.id === c.assetId)), F = (t: number) => Math.round(c.start + (t - clipIn(c)) * p.fps), stop = Math.min(s.length, Math.round(c.start + dur * p.fps)), gs = groupTokens(ts, styleOf(p).cut, p.height > p.width)
  return gs.flatMap((g, i): Sub[] => {
    const next = gs[i + 1]?.[0].a ?? Infinity, last = g[g.length - 1].b, a = Math.max(c.start, F(g[0].a - 0.04)), b = Math.min(stop, F(next - last < 0.5 ? next - 0.04 : Math.max(last + 0.3, Math.min(next - 0.1, g[0].a + 0.8))))
    return b - a < 1 ? [] : [{ id: uid(), a, b, text: g.map((t) => t.text).join(' '), w: g.map((t) => F(t.a)) }]
  })
}
export const subAt = (s: Scene, f: number): Sub | undefined => s.subs?.find((x) => f >= x.a && f < x.b)
/** Kata ke berapa yang sedang diucapkan. Teks yang sudah diubah dibagi rata menurut panjang katanya. */
export function activeWord(x: Sub, f: number): number {
  const ws = x.text.split(/\s+/).filter(Boolean)
  if (x.w && x.w.length === ws.length) { let i = 0; while (i + 1 < ws.length && x.w[i + 1] <= f) i++; return i }
  const total = ws.reduce((n, w) => n + w.length + 1, 0), t = ((f - x.a) / Math.max(1, x.b - x.a)) * total; let n = 0
  for (let i = 0; i < ws.length; i++) { n += ws[i].length + 1; if (t < n) return i }
  return ws.length - 1
}
const stamp = (sec: number) => { const ms = Math.round(sec * 1000), z = (n: number, k = 2) => String(n).padStart(k, '0'); return `${z(Math.floor(ms / 3600000))}:${z(Math.floor(ms / 60000) % 60)}:${z(Math.floor(ms / 1000) % 60)},${z(ms % 1000, 3)}` }
/** File .srt untuk seluruh film. Teks yang terbelah potongan adegan disatukan lagi. */
export function toSrt(p: Project, segs: Segment[]): string {
  const out: { a: number; b: number; text: string }[] = []; let off = 0
  for (const g of segs) {
    for (const x of g.scene.subs ?? []) {
      const a = Math.max(x.a, g.a), b = Math.min(x.b, g.b), text = x.text.trim(); if (b <= a || !text) continue
      const last = out[out.length - 1], at = off + a - g.a
      if (last && last.b === at && last.text === text && a === g.a) last.b = off + b - g.a; else out.push({ a: at, b: off + b - g.a, text })
    }
    off += g.b - g.a
  }
  return out.map((x, i) => `${i + 1}\r\n${stamp(x.a / p.fps)} --> ${stamp(x.b / p.fps)}\r\n${x.text}\r\n`).join('\r\n')
}

type Ctx = CanvasRenderingContext2D
/** Bagi kata jadi baris-baris yang panjangnya mirip. */
export function wrapWords(widths: number[], space: number, max: number): number[][] {
  const W = (a: number, b: number) => widths.slice(a, b).reduce((n, w) => n + w + space, -space), n = widths.length
  for (let lines = Math.max(1, Math.ceil(W(0, n) / max)); ; lines++) {
    const best: { cost: number; cut: number[] }[][] = [[{ cost: 0, cut: [] }]] // best[baris][kata]
    for (let l = 1; l <= lines; l++) { best[l] = []; for (let j = 1; j <= n; j++) for (let i = l - 1; i < j; i++) { const q = best[l - 1][i], w = W(i, j); if (!q || (w > max && j - i > 1)) continue; const c = q.cost + w * w; if (!best[l][j] || c < best[l][j].cost) best[l][j] = { cost: c, cut: [...q.cut, j] } } }
    const r = best[lines][n]; if (r) { let a = 0; return r.cut.map((b) => { const x = Array.from({ length: b - a }, (_, i) => a + i); a = b; return x }) }
    if (lines > n) return [widths.map((_, i) => i)]
  }
}
export const fontOf = (st: SubStyle, px: number) => `${st.font === 'Segoe UI' ? 700 : st.font === 'Georgia' ? 700 : 400} ${px}px "${st.font}","Segoe UI",sans-serif`
/** Gambar subtitle ke kanvas selebar video. Mengembalikan tinggi blok dalam satuan video. */
export function paintSub(cv: HTMLCanvasElement, p: Project, st: SubStyle, text: string, active: number, k: number): { h: number; lines: number } {
  const x = cv.getContext('2d')!, size = (Math.min(p.width, p.height) * st.size) / 100, words = text.split(/\s+/).filter(Boolean).map((w) => (st.upper ? w.toUpperCase() : w)), pad = size * 0.45, lh = size * 1.28
  x.setTransform(1, 0, 0, 1, 0, 0); x.font = fontOf(st, size)
  const ws = words.map((w) => x.measureText(w).width), sp = x.measureText(' ').width, rows = wrapWords(ws, sp, p.width * 0.86), h = rows.length * lh + pad * 2, W = Math.ceil(p.width * k), H = Math.ceil(h * k)
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H }
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, W, H); x.setTransform(k, 0, 0, k, 0, 0); x.font = fontOf(st, size); x.textBaseline = 'alphabetic'; x.lineJoin = 'round'
  rows.forEach((r, i) => {
    const w = r.reduce((n, j) => n + ws[j] + sp, -sp), y = pad + i * lh + size * 0.99; let cx = (p.width - w) / 2
    if (st.look === 'kotak') { x.fillStyle = 'rgba(12,12,16,.78)'; x.beginPath(); x.roundRect(cx - size * 0.34, pad + i * lh, w + size * 0.68, lh + 0.5, size * 0.14); x.fill() }
    for (const j of r) {
      if (st.look === 'tepi') { x.strokeStyle = '#0d0c10'; x.lineWidth = size * 0.2; x.strokeText(words[j], cx, y) }
      cx += ws[j] + sp
    }
    cx = (p.width - w) / 2
    for (const j of r) { x.fillStyle = st.mark && j === active ? st.mark : st.color; x.fillText(words[j], cx, y); cx += ws[j] + sp }
  })
  return { h, lines: rows.length }
}
export class SubRenderer {
  private cv = document.createElement('canvas'); private tex?: Tex; private key = ''; private h = 0
  constructor(private g: GL) {}
  draw(p: Project, s: Scene, f: number, frame: Mat) {
    const x = subAt(s, f); if (!x?.text.trim()) return
    const st = styleOf(p), k = Math.min(2.5, Math.max(0.4, matScale(frame))), act = st.mark ? activeWord(x, f) : -1, key = [x.text, act, k.toFixed(3), p.width, p.height, JSON.stringify(st)].join('|')
    if (key !== this.key) { this.h = paintSub(this.cv, p, st, x.text, act, k).h; this.tex = this.g.upload(this.cv, p.width, this.h, this.tex, false); this.key = key }
    this.g.quad(this.tex!, frame, 0, p.height * st.y - this.h, this.cv.width / k, this.cv.height / k)
  }
}
