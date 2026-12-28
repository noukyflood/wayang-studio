// Dari lembar ekspresi ke wajah wayang: menebak sudut tiap baris, menyejajarkan kepala, memotong leher, membuat kedipan, dan menyusun mulut bicara.
// Tanpa DOM, supaya bisa dites.
import type { Area, FaceRig, MouthSlot, ViewName } from '../../shared/types'
import type { Img } from './autocut'
import { chainFit, closeEyes, crop, cutHead, findFeatures, fitHead, headField, healSkin, matchTone, readHead, type Feature, type Features, type Fit, type Head, type Rect } from './faceart'

/** Urutan ekspresi yang diminta di prompt, dari kiri ke kanan lalu ke bawah. */
export const SHEET_ORDER = ['netral', 'senang', 'tertawa', 'sedih', 'marah', 'kaget', 'takut', 'jijik', 'malu', 'berpikir', 'ngantuk', 'menangis', 'curiga', 'ngeri', 'bingung', 'sinis', 'lega', 'genit']
export const CARD_ORDER: MouthSlot[] = ['A', 'I', 'U', 'E', 'O', 'tutup']

export interface Ref { top: Img; head: Head; field: Float32Array } // kepala wayang yang jadi acuan
export interface Piece { img: Img; x: number; y: number; w: number; h: number }
export interface HeadCut extends Piece { name: string; use: 'penuh' | 'mata' | 'mulut'; eyes?: Area; mouth?: Area; blink?: Piece }
export interface Source { img: Img; name: string; kind: 'kepala' | 'mulut' }

/** alpha: seberapa penuh potongan kepala wayang di piksel itu (0-255). */
export function refHead(fig: Img, J: { headTop: { y: number }; neck: { x: number; y: number } }, alpha: (x: number, y: number) => number): Ref {
  const hh = Math.max(8, J.neck.y - J.headTop.y), top = crop(fig, { x: 0, y: 0, w: fig.width, h: Math.min(fig.height, J.neck.y + hh * 0.6) })
  return { top, head: readHead(top, { top: J.headTop.y, neck: J.neck.y }), field: headField(alpha, top.width, top.height) }
}

/** Sudut untuk tiap baris kepala: sudut yang kepalanya paling mirip. Baris yang tidak cocok dengan sudut mana pun dibiarkan kosong. */
export function assignRows(rows: { row: number; heads: Img[] }[], refs: Partial<Record<ViewName, Ref>>): Map<number, ViewName | null> {
  const views = (Object.keys(refs) as ViewName[]).filter((v) => v !== 'back'), out = new Map<number, ViewName | null>(), err: { row: number; e: number[] }[] = []
  for (const r of rows) {
    const some = r.heads.slice(0, 2).map((img) => ({ img, h: readHead(img) })) // dua gambar pertama cukup: netral dan senang
    err.push({ row: r.row, e: views.map((v) => some.reduce((a, s) => a + fitHead(s.img, s.h, refs[v]!.top, refs[v]!.head, { quick: true }).err, 0) / Math.max(1, some.length)) })
  }
  const best = views.map((_, i) => Math.min(...err.map((r) => r.e[i])))
  for (const r of err) { let k = -1; views.forEach((_, i) => { if (r.e[i] <= best[i] * 1.22 && (k < 0 || r.e[i] < r.e[k])) k = i }); out.set(r.row, k < 0 ? null : views[k]) }
  return out
}

const at = (r: Rect, f: Fit): Area => ({ x: r.x * f.s + f.x, y: r.y * f.s + f.y, w: r.w * f.s, h: r.h * f.s })
const union = (l: Area[]): Area | undefined => { if (!l.length) return undefined; const x = Math.min(...l.map((a) => a.x)), y = Math.min(...l.map((a) => a.y)); return { x, y, w: Math.max(...l.map((a) => a.x + a.w)) - x, h: Math.max(...l.map((a) => a.y + a.h)) - y } }
const pad = (a: Area | undefined, x: number, y: number, down = y): Area | undefined => a && { x: a.x - x, y: a.y - y, w: a.w + x * 2, h: a.h + y + down }
const eyeArea = (f: Features, fit: Fit, hh: number) => pad(union([...f.eyes, ...f.brows].map((r) => at(r, fit))), hh * 0.02, hh * 0.02)
const mouthArea = (f: Features, fit: Fit, hh: number) => pad(f.mouth ? at(f.mouth, fit) : undefined, hh * 0.03, hh * 0.02, hh * 0.05)
const over = (a: Area, b: Area) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return w > 0 && h > 0 ? (w * h) / Math.min(a.w * a.h, b.w * b.h) : 0 }

/** Kulit yang ikut terbuang di sekitar dagu: tandanya ada tangan yang menutupi leher. */
function skinLost(img: Img, h: Head, f: Fit, ref: Ref): number {
  const hh = h.chin - h.top, sk = h.f.skin, W = ref.top.width, H = ref.top.height; let n = 0
  for (let y = Math.max(0, Math.round(h.chin - hh * 0.15)); y < Math.min(img.height, h.chin + hh * 0.4); y++) for (let x = 0; x < img.width; x++) {
    const p = (y * img.width + x) * 4, d = img.data; if (d[p + 3] < 200 || Math.abs(d[p] - sk[0]) > 26 || Math.abs(d[p + 1] - sk[1]) > 26 || Math.abs(d[p + 2] - sk[2]) > 30) continue
    const X = Math.round(x * f.s + f.x), Y = Math.round(y * f.s + f.y); if (X >= 0 && Y >= 0 && X < W && Y < H && ref.field[Y * W + X] > hh * f.s * 0.03) n++
  }
  return n / (hh * hh)
}

/** Susun semua gambar satu sudut. Gambar pertama yang bernama netral jadi acuan. known: letak gambar netral kalau sudah pasti. */
export function buildSet(ref: Ref, list: Source[], view: ViewName, known?: Fit): { cuts: HeadCut[]; base: number; say: Partial<Record<MouthSlot, number>> } {
  const heads = list.filter((s) => s.kind === 'kepala').map((s) => { const img = { ...s.img, data: new Uint8ClampedArray(s.img.data) }; return { name: s.name, img, h: readHead(img) } }), cuts: HeadCut[] = [], say: Partial<Record<MouthSlot, number>> = {}
  const n = heads.find((h) => h.name === 'netral') ?? heads[0]; if (!n) return { cuts, base: -1, say }
  const W = ref.top.width, H = ref.top.height, first = known ?? fitHead(n.img, n.h, ref.top, ref.head), HH = (n.h.chin - n.h.top) * first.s, lost = skinLost(n.img, n.h, first, ref)
  const eyes0 = eyeArea(n.h.f, first, HH) ?? eyeArea(ref.head.f, { s: 1, x: 0, y: 0, err: 0 }, HH), mouth0 = mouthArea(n.h.f, first, HH) ?? mouthArea(ref.head.f, { s: 1, x: 0, y: 0, err: 0 }, HH)
  for (const b of heads) {
    const k = (n.h.chin - n.h.top) / Math.max(1, b.h.chin - b.h.top), same = Math.abs(k - 1) < 0.14 // gambar dari lembar yang sama ukurannya sama
    const fit = b === n ? first : chainFit(fitHead(b.img, b.h, n.img, n.h, { scale: same ? 1 : k, spread: same ? 0.06 : 0.14 }), first), hand = b !== n && skinLost(b.img, b.h, fit, ref) - lost > 0.012
    if (ref.head.f.eyes.length || ref.head.f.mouth) matchTone(b.img, b.h.f.skin, ref.head.f.skin)
    const f: Features = { ...b.h.f, skin: ref.head.f.eyes.length || ref.head.f.mouth ? ref.head.f.skin : b.h.f.skin }
    const cut = cutHead(b.img, b.h, fit, ref.field, W, H); if (!cut) continue
    let eyes = eyeArea(b.h.f, fit, HH), mouth = mouthArea(b.h.f, fit, HH)
    if (eyes0 && (!eyes || b.h.f.eyes.length < n.h.f.eyes.length)) eyes = union([eyes0, ...(eyes ? [eyes] : [])]) // mata yang tidak terbaca: pakai letak mata netral
    if (mouth0 && (!mouth || (over(mouth, mouth0) < 0.2 && Math.abs(mouth.y - mouth0.y) > HH * 0.16))) mouth = mouth0
    const shut = closeEyes(b.img, f); let blink: Piece | undefined
    if (shut) {
      const m = Math.max(2, b.img.height / 60), r = union([...f.eyes, ...f.lids])!, q = { x: Math.max(0, Math.floor(r.x - m)), y: Math.max(0, Math.floor(r.y - m)), w: 0, h: 0 }; q.w = Math.min(b.img.width, Math.ceil(r.x + r.w + m)) - q.x; q.h = Math.min(b.img.height, Math.ceil(r.y + r.h + m)) - q.y
      const im = crop(shut, q), src = crop(b.img, q) // hanya piksel yang berubah, jadi tepinya tidak kelihatan
      for (let i = 0; i < im.data.length; i += 4) if (im.data[i] === src.data[i] && im.data[i + 1] === src.data[i + 1] && im.data[i + 2] === src.data[i + 2]) im.data[i + 3] = 0
      blink = { img: im, ...at(q, fit) }
    }
    cuts.push({ ...cut, name: b.name, use: hand ? 'mata' : 'penuh', eyes, mouth, blink })
  }
  const base = Math.max(0, cuts.findIndex((c) => c.name === n.name))
  // Mulut bicara: kartu AIUEO ditempel di kulit wajah netral
  const cards = list.filter((s) => s.kind === 'mulut'), nm = n.h.f.mouth, wide = union(cuts.flatMap((c) => (c.mouth ? [c.mouth] : [])))
  const from = (slot: MouthSlot, names: string[]) => { const i = names.map((x) => cuts.findIndex((c) => c.name === x && c.use === 'penuh')).find((x) => x >= 0); if (i !== undefined && say[slot] === undefined) say[slot] = i }
  if (cards.length && nm && wide && view !== 'side') {
    const flat = view === 'quarter' ? 0.82 : 1, plain = healSkin(n.img, [nm], ref.head.f.skin), made: HeadCut[] = []
    for (const c of cards) { const p = mouthCard(c.img, plain, n.h, nm, first, wide, flat); if (p) made.push({ ...p, name: c.name, use: 'mulut' }) }
    for (const m of made) { const slot = CARD_ORDER.find((s) => m.name === 'mulut-' + s.toLowerCase()); if (slot && say[slot] === undefined) say[slot] = cuts.length; cuts.push(m) }
  }
  // Tanpa kartu: pinjam mulut dari ekspresi. A diambil dari tawa yang mulutnya paling terbuka
  const laugh = ['senang', 'tertawa'].map((x) => cuts.findIndex((c) => c.name === x && c.use === 'penuh')).filter((i) => i >= 0).sort((a, b) => (cuts[b].mouth?.h ?? 0) - (cuts[a].mouth?.h ?? 0))[0]
  if (say.A === undefined && laugh !== undefined) say.A = laugh
  from('A', ['marah', 'kaget']); from('O', ['kaget', 'ngeri', 'takut', 'tertawa']); from('E', ['takut', 'marah', 'tertawa', 'senang']); from('I', ['jijik', 'marah', 'takut', 'senang']); from('U', ['kaget', 'takut', 'netral']); from('tutup', ['netral'])
  if (say.tutup === undefined) say.tutup = base
  return { cuts, base, say }
}
/** Satu kartu mulut jadi tambalan di wajah netral: ukurannya disamakan lewat jarak bibir ke dagu. */
function mouthCard(card: Img, plain: Img, n: Head, nm: Feature, fit: Fit, wide: Area, flat: number): (Piece & { mouth: Area }) | null {
  const im: Img = { ...card, data: new Uint8ClampedArray(card.data) }, f = findFeatures(im, 0, im.height, true), m = f.mouth; if (!m) return null
  matchTone(im, f.skin, skinAt(plain, n))
  const dark = (img: Img, x: number, y: number) => { const p = (Math.round(y) * img.width + Math.round(x)) * 4; return img.data[p + 3] < 120 || img.data[p] + img.data[p + 1] + img.data[p + 2] < 300 }
  let chin = Math.ceil(m.y + m.h + m.w * 0.12); while (chin < im.height - 1 && !dark(im, m.cx, chin)) chin++
  let s = (n.chin - nm.y) / Math.max(4, chin - m.y); s = Math.min(s, (nm.w * 1.7) / m.w); s = Math.max(s, (nm.w * 0.45) / m.w) // jaga kalau dagunya tidak terlihat
  const cx = nm.cx, y0 = nm.y, gx = m.w * 0.5 + m.w * 0.16 + 2, gy = m.h * 0.5 + Math.max(m.h * 0.3, m.w * 0.12) + 1, my = m.y + m.h / 2, mx = m.x + m.w / 2
  const inv = 1 / fit.s, H = (n.chin - n.top) * 0.05, r = { x: (wide.x - fit.x) * inv - H, y: (wide.y - fit.y) * inv - H, w: wide.w * inv + H * 2, h: wide.h * inv + H * 2 }, own = { x: cx - m.w * 0.5 * s * flat, y: y0, w: m.w * s * flat, h: m.h * s }
  const all = union([r, { x: own.x - H * 2, y: own.y - H * 2, w: own.w + H * 4, h: own.h + H * 4 }])!, q = { x: Math.max(0, Math.floor(all.x)), y: Math.max(0, Math.floor(all.y)), w: 0, h: 0 }; q.w = Math.min(plain.width, Math.ceil(all.x + all.w)) - q.x; q.h = Math.min(plain.height, Math.ceil(all.y + all.h)) - q.y
  if (q.w < 2 || q.h < 2) return null
  const K = Math.max(1, Math.min(4, Math.round(1 / s))), out: Img = { width: q.w * K, height: q.h * K, data: new Uint8ClampedArray(q.w * K * q.h * K * 4) } // kartu yang lebih tajam dari wajahnya tidak diburamkan
  const look = (img: Img, x: number, y: number, o: number[]) => { const a = Math.max(0, Math.min(img.width - 1.001, x - 0.5)), b = Math.max(0, Math.min(img.height - 1.001, y - 0.5)), i = (Math.floor(b) * img.width + Math.floor(a)) * 4, u = a % 1, v = b % 1, w = img.width * 4; for (let c = 0; c < 4; c++) o[c] = (img.data[i + c] * (1 - u) + img.data[i + 4 + c] * u) * (1 - v) + ((img.data[i + w + c] ?? img.data[i + c]) * (1 - u) + (img.data[i + w + 4 + c] ?? img.data[i + 4 + c]) * u) * v }
  const a = [0, 0, 0, 0], b = [0, 0, 0, 0]
  for (let y = 0; y < out.height; y++) for (let x = 0; x < out.width; x++) {
    const X = q.x + (x + 0.5) / K, Y = q.y + (y + 0.5) / K, u = mx + (X - cx) / s / flat, v = m.y + (Y - y0) / s, e = Math.hypot((u - mx) / gx, (v - my) / gy), t = Math.max(0, Math.min(1, (1.12 - e) / 0.24)), p = (y * out.width + x) * 4
    look(plain, X, Y, a); if (t > 0) { look(im, u, v, b); for (let c = 0; c < 3; c++) a[c] = a[c] * (1 - t) + b[c] * t }
    for (let c = 0; c < 4; c++) out.data[p + c] = a[c]
  }
  return { img: out, ...at(q, fit), mouth: pad(at(own, fit), H * fit.s * 0.6, H * fit.s * 0.4, H * fit.s)! }
}
const skinAt = (img: Img, h: Head): [number, number, number] => { const m = h.f.mouth; if (!m) return h.f.skin; const l: number[][] = []; for (let y = Math.round(m.y - m.w * 0.2); y < m.y + m.h + m.w * 0.2; y++) for (let x = Math.round(m.x); x < m.x + m.w; x++) { const p = (y * img.width + x) * 4; if (img.data[p + 3] > 200) l.push([img.data[p], img.data[p + 1], img.data[p + 2]]) } return l.length ? ([0, 1, 2].map((c) => l.map((v) => v[c]).sort((a, b) => a - b)[l.length >> 1]) as [number, number, number]) : h.f.skin }

const hex = (c: number[]) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')
/** Letak dan ukuran mata, alis, dan mulut dibaca dari gambar, plus potongan kulit bersih untuk menutup yang asli. Semua dalam piksel gambar wayang. */
export function readFace(ref: Ref, face: FaceRig, view: ViewName): { face: FaceRig; clean: Piece | null } {
  const { f, top, chin } = ref.head, hh = chin - top, out = { ...face, skin: hex(f.skin) }, img = ref.top
  if (view === 'back' || (!f.eyes.length && !f.mouth)) return { face: out, clean: null }
  const e = f.eyes, big = Math.max(...e.map((a) => a.w), 0)
  if (e.length) {
    const size = Math.min(hh * 0.3, Math.max(hh * 0.15, big * 1.02)), y = e.reduce((a, b) => a + b.cy, 0) / e.length
    if (view === 'side' || e.length < 2) out.eyes = { x: e[0].x + e[0].w / 2, y }
    else { const a = e[0].x + e[0].w / 2, b = e[1].x + e[1].w / 2; out.eyes = { x: (a + b) / 2, y }; out.gap = b - a; if (view === 'quarter') out.far = Math.max(0.5, Math.min(1, e[1].w / Math.max(1, e[0].w))) }
    out.eyeSize = size
  }
  if (f.mouth) { out.mouth = { x: f.mouth.x + f.mouth.w / 2, y: f.mouth.y + f.mouth.h / 2 }; out.mouthSize = Math.min(hh * 0.4, Math.max(hh * 0.2, f.mouth.w / 0.62)) }
  const list = [...e, ...f.brows, ...f.lids, ...(f.mouth ? [f.mouth] : [])]
  if (f.brows.length) { const c = [0, 0, 0]; let n = 0; for (const b of f.brows) for (const i of b.px) { const p = i * 4; if (img.data[p] + img.data[p + 1] + img.data[p + 2] < 330) { for (let k = 0; k < 3; k++) c[k] += img.data[p + k]; n++ } } if (n) out.brow = hex(c.map((v) => v / n)) }
  const healed = healSkin(img, list, f.skin), r = union(list)!, m = Math.max(2, Math.round(img.height / 60)), q = { x: Math.max(0, Math.floor(r.x - m)), y: Math.max(0, Math.floor(r.y - m)), w: 0, h: 0 }; q.w = Math.min(img.width, Math.ceil(r.x + r.w + m)) - q.x; q.h = Math.min(img.height, Math.ceil(r.y + r.h + m)) - q.y
  const im = crop(healed, q), src = crop(img, q); for (let i = 0; i < im.data.length; i += 4) if (im.data[i] === src.data[i] && im.data[i + 1] === src.data[i + 1] && im.data[i + 2] === src.data[i + 2]) im.data[i + 3] = 0
  return { face: out, clean: { img: im, ...q } }
}
