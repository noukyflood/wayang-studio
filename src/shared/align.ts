// Lipsync dari teks: mencocokkan ejaan bahasa Indonesia ke audio (forced alignment).
// Tidak butuh model terlatih: model bunyi awal ditulis tangan, lalu disesuaikan
// sendiri dengan suara di rekaman (beberapa putaran Viterbi + estimasi ulang).
import type { Cue, Viseme } from './types'

const RATE = 16000
const HOP = 160 // 10 ms
const WIN = 512
const BANDS = [100, 350, 650, 1100, 1800, 2800, 4000, 7500]
const NB = BANDS.length - 1

type Cls = 'a' | 'i' | 'u' | 'e' | 'o' | 'N' | 'S' | 'h' | 'P' | 'B' | 'L' | 'sil'

// [energi relatif puncak (dB), lalu tiap pita relatif rata-rata suara (dB)]
const PRIOR: Record<Cls, number[]> = {
  a: [-5, -4, 2, 7, 4, 0, 0, -3],
  i: [-9, 4, -4, -9, -5, 5, 5, 0],
  u: [-10, 5, 2, -2, -8, -8, -8, -6],
  e: [-7, 0, 5, -2, 2, 3, 1, -2],
  o: [-6, 0, 6, 4, -5, -6, -5, -5],
  N: [-12, 6, -3, -6, -5, -4, -6, -6],
  S: [-17, -12, -12, -10, -5, 0, 8, 16],
  h: [-19, -2, -1, 0, 1, 1, 1, 2],
  P: [-28, 0, 0, 0, 0, 0, 1, 2],
  B: [-17, 6, -2, -4, -4, -3, -3, -3],
  L: [-10, 3, 2, -2, -2, -1, -2, -4],
  sil: [-42, 0, 0, 0, 0, 0, 0, 0],
}
const SIGMA: Record<Cls, number> = { a: 6, i: 6, u: 6, e: 6.5, o: 6, N: 6, S: 7, h: 8, P: 9, B: 7, L: 7.5, sil: 11 }

interface Phone { sym: string; cls: Cls; word: number }

const CLASS_OF: Record<string, Cls> = {
  a: 'a', i: 'i', u: 'u', e: 'e', o: 'o',
  m: 'N', n: 'N', ng: 'N', ny: 'N',
  s: 'S', sy: 'S', c: 'S', z: 'S', f: 'S', v: 'S', x: 'S',
  h: 'h', kh: 'h',
  p: 'P', t: 'P', k: 'P', q: 'P',
  b: 'B', d: 'B', g: 'B', j: 'B',
  l: 'L', r: 'L', w: 'L', y: 'L',
}

const ONES = ['nol', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas']
export function numberToWords(n: number): string {
  if (n < 12) return ONES[n]
  if (n < 20) return ONES[n - 10] + ' belas'
  if (n < 100) return ONES[Math.floor(n / 10)] + ' puluh' + (n % 10 ? ' ' + ONES[n % 10] : '')
  if (n < 200) return 'seratus' + (n % 100 ? ' ' + numberToWords(n % 100) : '')
  if (n < 1000) return ONES[Math.floor(n / 100)] + ' ratus' + (n % 100 ? ' ' + numberToWords(n % 100) : '')
  if (n < 2000) return 'seribu' + (n % 1000 ? ' ' + numberToWords(n % 1000) : '')
  if (n < 1e6) return numberToWords(Math.floor(n / 1000)) + ' ribu' + (n % 1000 ? ' ' + numberToWords(n % 1000) : '')
  if (n < 1e9) return numberToWords(Math.floor(n / 1e6)) + ' juta' + (n % 1e6 ? ' ' + numberToWords(n % 1e6) : '')
  return String(n).split('').map((d) => ONES[+d]).join(' ')
}

export function textToWords(text: string): string[] {
  return text
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ') // arahan seperti (berbisik) tidak diucapkan
    .replace(/(\d)\.(\d{3})(?!\d)/g, '$1$2')
    .replace(/\d+/g, (d) => ' ' + numberToWords(Number(d)) + ' ')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z']+/)
    .map((w) => w.replace(/'/g, ''))
    .filter(Boolean)
}

export function wordToSymbols(word: string): string[] {
  const w = word.replace(/(.)\1+/g, '$1') // "baksooo" -> "bakso"
  const out: string[] = []
  for (let i = 0; i < w.length; i++) {
    const two = w.slice(i, i + 2)
    if (two === 'ng' || two === 'ny' || two === 'sy' || two === 'kh') { out.push(two); i++ } else out.push(w[i])
  }
  return out
}

function features(pcm: Float32Array): { feat: Float32Array; n: number } {
  const n = Math.max(1, Math.floor(pcm.length / HOP))
  const feat = new Float32Array(n * (NB + 1))
  const re = new Float32Array(WIN), im = new Float32Array(WIN)
  const hann = Float32Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1)))
  const energies = new Float32Array(n)
  for (let t = 0; t < n; t++) {
    const s = t * HOP + HOP / 2 - WIN / 2
    for (let i = 0; i < WIN; i++) { re[i] = (pcm[s + i] || 0) * hann[i]; im[i] = 0 }
    fft(re, im)
    let total = 1e-9
    const band = new Float64Array(NB)
    for (let k = 2; k < WIN / 2; k++) {
      const hz = (k * RATE) / WIN
      const p = re[k] * re[k] + im[k] * im[k]
      total += p
      for (let b = 0; b < NB; b++) if (hz >= BANDS[b] && hz < BANDS[b + 1]) band[b] += p
    }
    energies[t] = 10 * Math.log10(total)
    feat[t * (NB + 1)] = energies[t]
    for (let b = 0; b < NB; b++) feat[t * (NB + 1) + 1 + b] = 10 * Math.log10(band[b] / total + 1e-5)
  }
  const sorted = Float32Array.from(energies).sort()
  const peak = sorted[Math.floor(n * 0.95)]
  const mean = new Float64Array(NB)
  let cnt = 0
  for (let t = 0; t < n; t++) {
    if (energies[t] < peak - 18) continue
    cnt++
    for (let b = 0; b < NB; b++) mean[b] += feat[t * (NB + 1) + 1 + b]
  }
  for (let t = 0; t < n; t++) {
    feat[t * (NB + 1)] = Math.max(-50, energies[t] - peak)
    for (let b = 0; b < NB; b++) feat[t * (NB + 1) + 1 + b] -= mean[b] / Math.max(1, cnt)
  }
  return { feat, n }
}

function fft(re: Float32Array, im: Float32Array) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) { const a = re[i]; re[i] = re[j]; re[j] = a; const b = im[i]; im[i] = im[j]; im[j] = b }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang)
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr
      }
    }
  }
}

export interface AlignedPhone { sym: string; word: number; start: number; end: number }
export interface AlignResult { phones: AlignedPhone[]; words: { text: string; start: number; end: number }[]; duration: number }

export const MAX_ALIGN_CELLS = 220e6

export function alignText(pcm: Float32Array, text: string): AlignResult {
  const words = textToWords(text)
  const duration = pcm.length / RATE
  if (!words.length) return { phones: [], words: [], duration }
  const phones: Phone[] = [{ sym: '_', cls: 'sil', word: -1 }]
  words.forEach((w, wi) => {
    for (const s of wordToSymbols(w)) phones.push({ sym: s, cls: CLASS_OF[s] ?? 'L', word: wi })
    phones.push({ sym: '_', cls: 'sil', word: -1 })
  })
  const { feat, n } = features(pcm)
  // Tiap bunyi minimal beberapa sub-state supaya tidak hilang
  const st: { ph: number; cls: Cls; first: boolean; skipFrom: number }[] = []
  const firstOf: number[] = []
  phones.forEach((p, i) => {
    const k = p.cls === 'sil' ? 1 : 'aiueo'.includes(p.cls) ? 3 : 2
    firstOf[i] = st.length
    for (let j = 0; j < k; j++) st.push({ ph: i, cls: p.cls, first: j === 0, skipFrom: -1 })
  })
  for (let i = 2; i < phones.length; i++) {
    // jeda antar kata boleh dilewati
    if (phones[i - 1].cls === 'sil' && i - 1 > 0) st[firstOf[i]].skipFrom = firstOf[i - 1] - 1
  }
  st[1].skipFrom = -1
  const S = st.length
  if (S > n) throw new Error('Teks terlalu panjang untuk durasi audio ini. Cek lagi apakah naskahnya cocok.')
  if (S * n > MAX_ALIGN_CELLS) throw new Error('Audio + teks terlalu panjang untuk sekali proses. Potong adegannya dulu (tombol S), lalu tempel naskah per adegan. Batasnya sekitar 5 menit sekali proses.')

  const classes = Object.keys(PRIOR) as Cls[]
  const cidx = new Map(classes.map((c, i) => [c, i]))
  const D = NB + 1
  const mu = classes.map((c) => Float64Array.from(PRIOR[c]))
  const sg = classes.map((c) => Float64Array.from({ length: D }, (_, d) => (c === 'sil' ? (d ? 9.5 : 7) : SIGMA[c])))
  // Tingkat hening mengikuti derau rekaman
  const es = Float32Array.from({ length: n }, (_, t) => feat[t * D]).sort()
  mu[cidx.get('sil')!][0] = Math.min(-32, Math.max(-46, es[Math.floor(n * 0.08)]))
  const stay = classes.map((c) => Math.log(c === 'sil' ? 0.985 : 'aiueo'.includes(c) ? 0.8 : c === 'P' ? 0.5 : 0.66))
  const go = stay.map((s) => Math.log(1 - Math.exp(s)))
  const em = new Float32Array(classes.length * n)
  const bp = new Uint8Array(S * n)
  const path = new Int32Array(n)
  const stCls = Int32Array.from(st, (s) => cidx.get(s.cls)!)

  const ITER = 5
  for (let it = 0; it < ITER; it++) {
    for (let c = 0; c < classes.length; c++) {
      let k = 0
      for (let d = 0; d < D; d++) k -= Math.log(sg[c][d])
      for (let t = 0; t < n; t++) {
        let v = k
        for (let d = 0; d < D; d++) {
          const z = (feat[t * D + d] - mu[c][d]) / sg[c][d]
          v -= 0.5 * Math.min(z * z, 16)
        }
        em[c * n + t] = v * 0.5
      }
    }
    let prev = new Float64Array(S).fill(-1e18), cur = new Float64Array(S)
    prev[0] = em[stCls[0] * n]
    prev[1] = em[stCls[1] * n]
    for (let t = 1; t < n; t++) {
      for (let s = 0; s < S; s++) {
        const c = stCls[s]
        let best = prev[s] + stay[c], b = 0
        if (s > 0) {
          const v = prev[s - 1] + go[stCls[s - 1]]
          if (v > best) { best = v; b = 1 }
          const sk = st[s].skipFrom
          if (sk >= 0) { const v2 = prev[sk] + go[stCls[sk]]; if (v2 > best) { best = v2; b = 2 } }
        }
        cur[s] = best + em[c * n + t]
        bp[t * S + s] = b
      }
      const x = prev; prev = cur; cur = x
    }
    let s = prev[S - 1] >= prev[S - 2] ? S - 1 : S - 2
    for (let t = n - 1; t >= 0; t--) {
      path[t] = s
      const b = bp[t * S + s]
      if (t > 0) s = b === 0 ? s : b === 1 ? s - 1 : st[s].skipFrom
    }
    if (it === ITER - 1) break
    // Estimasi ulang model bunyi, ditahan ke model awal supaya tidak melenceng
    const W = 40
    for (let c = 0; c < classes.length; c++) {
      if (classes[c] === 'sil') continue
      const m = new Float64Array(D)
      let cnt = 0
      for (let t = 0; t < n; t++) if (stCls[path[t]] === c) { cnt++; for (let d = 0; d < D; d++) m[d] += feat[t * D + d] }
      for (let d = 0; d < D; d++) mu[c][d] = (PRIOR[classes[c]][d] * W + m[d]) / (W + cnt)
      if (classes[c] === 'P') mu[c][0] = Math.max(mu[c][0], mu[cidx.get('sil')!][0] + 12)
    }
  }

  const out: AlignedPhone[] = []
  const wtimes = words.map((text) => ({ text, start: -1, end: -1 }))
  let t0 = 0
  for (let t = 1; t <= n; t++) {
    if (t === n || st[path[t]].ph !== st[path[t0]].ph) {
      const p = phones[st[path[t0]].ph]
      const start = (t0 * HOP) / RATE, end = (t * HOP) / RATE
      // Konsonan yang terlalu panjang biasanya menelan jeda: kembalikan bagian heningnya
      if (p.cls !== 'sil' && !'aiueo'.includes(p.cls) && t - t0 > 18) {
        const lim = mu[cidx.get('sil')!][0] + 11
        let bs = 0, be = 0, rs = -1
        for (let q = t0; q <= t; q++) {
          if (q < t && feat[q * D] < lim) { if (rs < 0) rs = q } else if (rs >= 0) { if (q - rs > be - bs) { bs = rs; be = q } rs = -1 }
        }
        if (be - bs >= 12) {
          const a = (bs * HOP) / RATE, b = (be * HOP) / RATE
          if (a > start) out.push({ sym: p.sym, word: p.word, start, end: a })
          out.push({ sym: '_', word: -1, start: a, end: b })
          if (end > b) out.push({ sym: p.sym, word: p.word, start: b, end })
          if (p.word >= 0) { const w = wtimes[p.word]; if (w.start < 0) w.start = bs - t0 < 6 ? b : start; w.end = end }
          t0 = t
          continue
        }
      }
      out.push({ sym: p.sym, word: p.word, start, end })
      if (p.word >= 0) { const w = wtimes[p.word]; if (w.start < 0) w.start = start; w.end = end }
      t0 = t
    }
  }
  return { phones: out, words: wtimes, duration }
}

const VISEME_OF: Record<string, Viseme> = {
  a: 'D', i: 'B', u: 'F', e: 'C', o: 'E',
  m: 'A', p: 'A', b: 'A', f: 'G', v: 'G', l: 'H', w: 'F',
}

export function phonesToCues(phones: AlignedPhone[]): Cue[] {
  const cues: Cue[] = []
  for (const p of phones) {
    let v: Viseme = p.sym === '_' ? 'X' : VISEME_OF[p.sym] ?? 'B'
    if (p.sym === 'a' && p.end - p.start < 0.06) v = 'C'
    const last = cues[cues.length - 1]
    if (v === 'X' && last && p.end - p.start < 0.1) { last.end = p.end; continue } // jeda sangat pendek: mulut tidak perlu menutup
    if (last && last.v === v) last.end = p.end
    else cues.push({ start: p.start, end: p.end, v })
  }
  return cues
}

// Bentuk mulut per frame. Bibir menutup (M/B/P) dan F/V diprioritaskan karena paling kelihatan kalau meleset.
const WEIGHT: Record<Viseme, number> = { A: 2.4, G: 1.8, F: 1.3, E: 1.2, D: 1.2, C: 1.1, H: 0.9, B: 0.8, X: 1 }
export function cuesToFrames(cues: Cue[], fps: number, duration: number): Viseme[] {
  const total = Math.max(1, Math.ceil(duration * fps))
  const out: Viseme[] = []
  let ci = 0
  for (let f = 0; f < total; f++) {
    const a = f / fps, b = (f + 1) / fps
    while (ci < cues.length - 1 && cues[ci].end <= a) ci++
    let best: Viseme = 'X', bw = 0
    for (let i = ci; i < cues.length && cues[i].start < b; i++) {
      const w = (Math.min(b, cues[i].end) - Math.max(a, cues[i].start)) * WEIGHT[cues[i].v]
      if (w > bw) { bw = w; best = cues[i].v }
    }
    out.push(best)
  }
  // Buang kedipan 1 frame yang bukan bibir menutup, supaya mulut tidak bergetar
  for (let f = 1; f < total - 1; f++) {
    if (out[f] !== out[f - 1] && out[f] !== out[f + 1] && out[f] !== 'A' && out[f] !== 'G' && (out[f] === 'B' || out[f] === 'H' || out[f - 1] === out[f + 1])) out[f] = out[f - 1] === 'A' ? out[f + 1] : out[f - 1]
  }
  return out
}
