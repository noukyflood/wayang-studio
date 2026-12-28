// Mengubah satu gambar utuh menjadi potongan wayang. Tanpa DOM, supaya bisa dites.
import { PIVOT, TIP, type Bone, type Joint, type Pt, type ViewName } from '../../shared/types'

export interface Img { data: Uint8ClampedArray; width: number; height: number }
export interface Fig { x: number; y: number; w: number; h: number; area: number; ids: number[] }

/** Hapus latar polos: menyebar dari tepi gambar, berhenti di garis tokoh. Warna yang sama di dalam tokoh aman. */
export function removeBackground(src: Img, tol: number): Img {
  const { width: w, height: h } = src, d = new Uint8ClampedArray(src.data), n = w * h
  let clear = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 20) clear++
  if (clear > n * 0.02 || tol <= 0) return { data: d, width: w, height: h } // sudah transparan
  const ch: number[][] = [[], [], []]
  const st = Math.max(1, Math.floor((w + h) / 600)), push = (x: number, y: number) => { const i = (y * w + x) * 4; for (let c = 0; c < 3; c++) ch[c].push(d[i + c]) }
  for (let x = 0; x < w; x += st) { push(x, 0); push(x, h - 1) }
  for (let y = 0; y < h; y += st) { push(0, y); push(w - 1, y) }
  const bg = ch.map((a) => a.sort((p, q) => p - q)[a.length >> 1])
  const diff = (i: number) => Math.max(Math.abs(d[i * 4] - bg[0]), Math.abs(d[i * 4 + 1] - bg[1]), Math.abs(d[i * 4 + 2] - bg[2]))
  const gone = new Uint8Array(n), q = new Int32Array(n); let head = 0, tail = 0
  const visit = (i: number) => { if (!gone[i] && diff(i) <= tol) { gone[i] = 1; q[tail++] = i } }
  for (let x = 0; x < w; x++) { visit(x); visit((h - 1) * w + x) }
  for (let y = 0; y < h; y++) { visit(y * w); visit(y * w + w - 1) }
  while (head < tail) { const i = q[head++], x = i % w; if (x > 0) visit(i - 1); if (x < w - 1) visit(i + 1); if (i >= w) visit(i - w); if (i < n - w) visit(i + w) }
  for (let i = 0; i < n; i++) {
    if (gone[i]) { d[i * 4 + 3] = 0; continue }
    const x = i % w // tepi: haluskan dan buang sisa warna latar
    if ((x > 0 && gone[i - 1]) || (x < w - 1 && gone[i + 1]) || (i >= w && gone[i - w]) || (i < n - w && gone[i + w])) {
      const a = Math.min(1, diff(i) / Math.max(40, tol * 2.5))
      for (let c = 0; c < 3; c++) d[i * 4 + c] = Math.max(0, Math.min(255, (d[i * 4 + c] - bg[c] * (1 - a)) / Math.max(0.15, a)))
      d[i * 4 + 3] = a * 255
    }
  }
  return { data: d, width: w, height: h }
}

/** Cari figur terpisah, karena AI sering memberi satu lembar berisi beberapa sudut sekaligus. */
export function findFigures(img: Img): { figs: Fig[]; label: Int32Array } {
  const { width: w, height: h, data } = img, n = w * h, label = new Int32Array(n), q = new Int32Array(n), comps: Fig[] = []
  for (let s = 0; s < n; s++) {
    if (label[s] || data[s * 4 + 3] < 40) continue
    const id = comps.length + 1; let head = 0, tail = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; q[tail++] = s; label[s] = id
    while (head < tail) {
      const i = q[head++], x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const a = x + dx, b = y + dy; if (a < 0 || b < 0 || a >= w || b >= h) continue; const j = b * w + a; if (!label[j] && data[j * 4 + 3] >= 40) { label[j] = id; q[tail++] = j } }
    }
    comps.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, area: tail, ids: [id] })
  }
  const tall = Math.max(0, ...comps.map((c) => c.h))
  const figs = comps.filter((c) => c.h > tall * 0.55 && c.area > n * 0.002).sort((a, b) => a.x - b.x)
  for (const c of comps) { // bagian kecil yang lepas ikut figur yang menaunginya
    if (figs.includes(c) || c.area < 12) continue
    const f = figs.find((f) => c.x + c.w / 2 > f.x - f.w * 0.1 && c.x + c.w / 2 < f.x + f.w * 1.1 && c.y + c.h > f.y - f.h * 0.05 && c.y < f.y + f.h * 1.02); if (!f) continue
    const x1 = Math.max(f.x + f.w, c.x + c.w), y1 = Math.max(f.y + f.h, c.y + c.h); f.x = Math.min(f.x, c.x); f.y = Math.min(f.y, c.y); f.w = x1 - f.x; f.h = y1 - f.y; f.ids.push(...c.ids)
  }
  return { figs, label }
}

/** Tebakan awal titik sendi dari bentuk siluet. Pengguna tinggal menggeser yang kurang pas. */
export function guessJoints(img: Img, view: ViewName): Record<Joint, Pt> {
  const { width: w, height: h, data } = img, on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && data[((y | 0) * w + (x | 0)) * 4 + 3] > 60
  const runs = (y: number) => { const r: [number, number][] = []; let s = -1; for (let x = 0; x <= w; x++) { if (x < w && on(x, y)) { if (s < 0) s = x } else if (s >= 0) { if (x - s > h * 0.008) r.push([s, x]); s = -1 } } return r }
  let top = 0, bot = h - 1; while (top < h - 1 && !runs(top).length) top++; while (bot > 0 && !runs(bot).length) bot--
  const H = bot - top, Y = (t: number) => Math.round(top + H * t)
  const widest = (y: number) => runs(y).sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0] ?? [w / 2 - 1, w / 2 + 1]
  const headRun = widest(Y(0.08)), hx = (headRun[0] + headRun[1]) / 2
  const central = (y: number) => runs(y).find((r) => hx >= r[0] - H * 0.02 && hx <= r[1] + H * 0.02) ?? widest(y)
  let neckY = Y(0.19), nw = 1e9
  for (let y = Y(0.11); y < Y(0.4); y++) { const r = central(y), v = r[1] - r[0]; if (v < nw * 0.985) { nw = v; neckY = y } }
  const nr = central(neckY), neck: Pt = { x: (nr[0] + nr[1]) / 2, y: neckY }
  const legLen = bot - neckY, shY = neckY + legLen * 0.075, hipY = neckY + legLen * 0.42, ankY = bot - H * 0.05, kneeY = (hipY + ankY) / 2 + H * 0.005
  const trunk = central(neckY + legLen * 0.32), half = Math.min((trunk[1] - trunk[0]) / 2, H * 0.12), cx = (trunk[0] + trunk[1]) / 2
  const sg = view === 'back' ? -1 : 1 // sisi kanan tokoh ada di kiri layar, kecuali dari belakang
  const J = {} as Record<Joint, Pt>
  J.headTop = { x: hx, y: top + H * 0.012 }; J.neck = neck; J.hip = { x: cx, y: hipY - H * 0.01 }
  for (const s of ['R', 'L'] as const) {
    const dir = (s === 'R' ? -1 : 1) * sg, near = view === 'side'
    const sh: Pt = { x: neck.x + (near ? 0 : dir * half * 0.86), y: shY }
    // ujung tangan: piksel terluar di sisi itu, antara bahu dan sedikit di bawah pinggul
    let tip: Pt = { x: sh.x + (near ? H * 0.01 : dir * H * 0.03), y: hipY + H * 0.05 }
    if (!near) { let bx = cx, by = tip.y; for (let y = Math.round(shY); y < hipY + H * 0.12; y++) for (const r of runs(y)) { const e = dir < 0 ? r[0] : r[1]; if ((e - bx) * dir > 0) { bx = e; by = y } } if (Math.abs(bx - cx) > half + H * 0.045) tip = { x: bx, y: by } }
    const at = (t: number): Pt => ({ x: sh.x + (tip.x - sh.x) * t, y: sh.y + (tip.y - sh.y) * t })
    J[`shoulder${s}`] = sh; J[`elbow${s}`] = at(0.44); J[`wrist${s}`] = at(0.82); J[`handTip${s}`] = tip
    const legX = (y: number) => { if (near) { const r = widest(Math.round(y)); return (r[0] + r[1]) / 2 } const rs = runs(Math.round(y)).filter((r) => Math.abs((r[0] + r[1]) / 2 - cx) < H * 0.2); const r = rs.filter((r) => ((r[0] + r[1]) / 2 - cx) * dir > 0).sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0]; return r && rs.length > 1 ? (r[0] + r[1]) / 2 : cx + dir * half * 0.42 }
    const kx = legX(kneeY), ax = legX(ankY - H * 0.03)
    J[`hip${s}`] = { x: near ? cx : cx + (kx - cx) * 0.85, y: hipY }; J[`knee${s}`] = { x: kx, y: kneeY }; J[`ankle${s}`] = { x: ax, y: ankY }
    J[`toe${s}`] = { x: ax + (view === 'side' ? H * 0.06 : view === 'quarter' ? H * 0.04 : dir * H * 0.012), y: bot - H * 0.01 }
  }
  return J
}

export interface CutOpts { thick: number; armsOver: boolean; oneSide: boolean }
export interface CutResult { gw: number; gh: number; k: number; masks: Map<Bone, Uint8Array>; fill: Img | null }
const SPEED: Partial<Record<Bone, number>> = { head: 1.7, torso: 1.9, hip: 1.2, handL: 1.2, handR: 1.2, legL: 1.25, legR: 1.25 }

/** Potong siluet mengikuti sendi. Tiap piksel ikut tulang terdekat, diukur lewat dalam badan (bukan garis lurus), jadi lengan tidak mencuri piksel badan. */
export function cutFigure(img: Img, J: Record<Joint, Pt>, o: CutOpts): CutResult {
  const k = Math.max(1, img.height / 520), gw = Math.max(1, Math.ceil(img.width / k)), gh = Math.max(1, Math.ceil(img.height / k)), n = gw * gh
  const solid = new Uint8Array(n)
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const i = (Math.min(img.height - 1, Math.round((y + 0.5) * k)) * img.width + Math.min(img.width - 1, Math.round((x + 0.5) * k))) * 4; solid[y * gw + x] = img.data[i + 3] > 40 ? 1 : 0 }
  const j = (n: Joint): Pt => ({ x: J[n].x / k, y: J[n].y / k })
  const mix = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
  const sides = o.oneSide ? (['R'] as const) : (['L', 'R'] as const)
  const arms: Bone[] = [], legs: Bone[] = []; for (const s of sides) { arms.push(`arm${s}`, `fore${s}`, `hand${s}`); legs.push(`leg${s}`, `shin${s}`, `foot${s}`) }
  const bones: Bone[] = ['head', 'torso', 'hip', ...arms, ...legs], idx = new Map(bones.map((b, i) => [b, i + 1]))
  const segD = (p: Pt, a: Pt, b: Pt) => { const vx = b.x - a.x, vy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / (vx * vx + vy * vy || 1))); return Math.hypot(p.x - a.x - vx * t, p.y - a.y - vy * t) }
  // jarak ke tepi siluet = perkiraan tebal anggota badan
  const edge = new Float32Array(n)
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const i = y * gw + x; edge[i] = !solid[i] ? 0 : Math.min(x ? edge[i - 1] + 1 : 1, y ? edge[i - gw] + 1 : 1, x && y ? edge[i - gw - 1] + 1.41 : 1, y && x < gw - 1 ? edge[i - gw + 1] + 1.41 : 1) }
  for (let y = gh - 1; y >= 0; y--) for (let x = gw - 1; x >= 0; x--) { const i = y * gw + x; if (solid[i]) edge[i] = Math.min(edge[i], x < gw - 1 ? edge[i + 1] + 1 : 1, y < gh - 1 ? edge[i + gw] + 1 : 1, x < gw - 1 && y < gh - 1 ? edge[i + gw + 1] + 1.41 : 1, x && y < gh - 1 ? edge[i + gw - 1] + 1.41 : 1) }
  const thickAt = (p: Pt) => { let m = 0; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const a = Math.round(p.x) + x, b = Math.round(p.y) + y; if (a >= 0 && b >= 0 && a < gw && b < gh) m = Math.max(m, edge[b * gw + a]) } return m }
  const base = gh * 0.026 * o.thick

  const label = new Uint8Array(n), cost = new Float32Array(n).fill(1e9)
  // antrean ember: cukup teliti dan jauh lebih cepat daripada heap
  const Q = 4, buckets: number[][] = [], put = (i: number, c: number, l: number) => { if (c < cost[i]) { cost[i] = c; label[i] = l; const b = Math.floor(c * Q); (buckets[b] ??= []).push(i) } }
  const seed = (b: Bone, a: Pt, c: Pt, r = 0.8) => { const l = idx.get(b)!; const x0 = Math.floor(Math.min(a.x, c.x) - r), x1 = Math.ceil(Math.max(a.x, c.x) + r), y0 = Math.floor(Math.min(a.y, c.y) - r), y1 = Math.ceil(Math.max(a.y, c.y) + r); for (let y = Math.max(0, y0); y <= Math.min(gh - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(gw - 1, x1); x++) if (solid[y * gw + x] && segD({ x, y }, a, c) <= r) put(y * gw + x, 0, l) }
  const armSet = new Set(arms.map((b) => idx.get(b)!))
  if (!o.armsOver) for (const b of arms) seed(b, mix(j(PIVOT[b]), j(TIP[b]), b.startsWith('arm') ? 0.18 : 0.06), j(TIP[b]))
  const neck = j('neck'), hip = j('hip'), torsoEnd = mix(neck, hip, 0.84)
  seed('head', mix(neck, j('headTop'), 0.22), mix(neck, j('headTop'), 0.92), 1.5)
  for (let t = 0.08; t <= 1; t += 0.05) { const c = mix(neck, torsoEnd, t), half = o.oneSide ? 1.5 : Math.abs(j('shoulderL').x - j('shoulderR').x) * 0.34; seed('torso', { x: c.x - half, y: c.y }, { x: c.x + half, y: c.y }) }
  if (!o.oneSide) seed('hip', mix(hip, j('hipL'), 0.7), mix(hip, j('hipR'), 0.7)); else seed('hip', { x: hip.x - 2, y: hip.y }, { x: hip.x + 2, y: hip.y })
  for (const b of legs) seed(b, mix(j(PIVOT[b]), j(TIP[b]), b.startsWith('leg') ? 0.16 : 0.06), j(TIP[b]))
  const speeds = [1, ...bones.map((b) => SPEED[b] ?? 1)]
  for (let b = 0; b < buckets.length; b++) {
    const list = buckets[b]; if (!list) continue
    for (let z = 0; z < list.length; z++) {
      const i = list[z], c = cost[i]; if (Math.floor(c * Q) !== b) continue
      const x = i % gw, y = (i / gw) | 0, l = label[i], sp = speeds[l]
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const a = x + dx, q = y + dy; if (a < 0 || q < 0 || a >= gw || q >= gh) continue; const m = q * gw + a; if (solid[m]) put(m, c + (dx && dy ? 1.41 : 1) / sp, l) }
    }
  }

  const masks = new Map<Bone, Uint8Array>(bones.map((b) => [b, new Uint8Array(n)]))
  for (let i = 0; i < n; i++) if (label[i]) masks.get(bones[label[i] - 1])![i] = 1

  let fill: Img | null = null
  if (o.armsOver) { // lengan menempel di depan badan: ambil lengannya, lalu tambal badan di baliknya
    const cover = armRegion(img, k, gw, gh, solid, arms.map((b) => ({ a: j(PIVOT[b]), b: j(TIP[b]), r: base * (b.startsWith('arm') ? 1.2 : b.startsWith('hand') ? 1.3 : 0.95) })))
    for (let i = 0; i < n; i++) if (cover[i]) masks.get(arms[cover[i] - 1])![i] = 1
    const wide = cover.slice(); for (let z = 0; z < 3; z++) { const add: number[] = []; for (let i = 0; i < n; i++) if (!wide[i] && solid[i] && edge[i] > 4) { const x = i % gw, p = (Math.min(img.height - 1, Math.round((((i / gw) | 0) + 0.5) * k)) * img.width + Math.min(img.width - 1, Math.round((x + 0.5) * k))) * 4; if (img.data[p] + img.data[p + 1] + img.data[p + 2] < 330 && (wide[i - 1] || wide[i + 1] || wide[i - gw] || wide[i + gw])) add.push(i) } for (const i of add) wide[i] = 1 } // hapus juga sisa garis tepi lengan di badan
    fill = patchBody(img, k, gw, gh, wide, solid, label, idx.get('torso')!)
    for (let y = 0; y < gh; y++) { // piksel lengan yang berada di luar badan tidak ikut jadi badan
      let a = gw, b = -1; for (let x = 0; x < gw; x++) { const i = y * gw + x; if (solid[i] && !cover[i]) { a = Math.min(a, x); b = Math.max(b, x) } }
      for (let x = 0; x < gw; x++) { const i = y * gw + x; if (cover[i] && (x < a || x > b)) for (const m of bones) if (!armSet.has(idx.get(m)!)) masks.get(m)![i] = 0 }
    }
  }
  // Tumpang tindih bulat di tiap sendi, supaya tidak ada celah saat ditekuk
  const joinAt = (child: Bone, parent: Bone, r: number, rp = r) => {
    const p = j(PIVOT[child]), C = masks.get(child)!, P = masks.get(parent)!, add: [Uint8Array, number][] = []
    for (let y = Math.max(0, Math.floor(p.y - r)); y <= Math.min(gh - 1, p.y + r); y++) for (let x = Math.max(0, Math.floor(p.x - r)); x <= Math.min(gw - 1, p.x + r); x++) { const i = y * gw + x; const d = Math.hypot(x - p.x, y - p.y); if (d > r) continue; if (P[i] && !C[i]) add.push([C, i]); else if (C[i] && !P[i] && d <= rp) add.push([P, i]) }
    for (const [m, i] of add) m[i] = 1
  }
  for (const s of sides) {
    const el = o.armsOver ? base : Math.min(thickAt(j(`elbow${s}`)) || base, base * 2), kn = Math.min(thickAt(j(`knee${s}`)) || base * 1.4, gh * 0.09), wr = o.armsOver ? base * 0.8 : Math.min(thickAt(j(`wrist${s}`)) || base, el * 1.2)
    { const sh = Math.min(thickAt(j(`shoulder${s}`)) || el, el * 1.8); if (!o.armsOver) joinAt(`arm${s}`, 'torso', sh, sh * 0.6) } joinAt(`fore${s}`, `arm${s}`, el); joinAt(`hand${s}`, `fore${s}`, wr)
    joinAt(`leg${s}`, 'hip', kn * 1.15); joinAt(`leg${s}`, 'torso', kn * 0.9); joinAt(`shin${s}`, `leg${s}`, kn); joinAt(`foot${s}`, `shin${s}`, Math.min(thickAt(j(`ankle${s}`)) || kn * 0.7, kn))
  }
  joinAt('head', 'torso', Math.min(thickAt(neck) || base * 1.5, gh * 0.06)); joinAt('torso', 'hip', gh * 0.035)
  return { gw, gh, k, masks, fill }
}

/** Lengan di depan badan. Kalau gambarnya punya garis tepi gelap, ikuti garis itu; kalau tidak, pakai tebal perkiraan. Hasil: nomor tulang + 1. */
function armRegion(img: Img, k: number, gw: number, gh: number, solid: Uint8Array, segs: { a: Pt; b: Pt; r: number }[]): Uint8Array {
  const n = gw * gh, out = new Uint8Array(n), ink = new Uint8Array(n), q: number[] = []
  const at = (x: number, y: number) => { let best = 0, bd = 1e9; segs.forEach(({ a, b, r }, i) => { const vx = b.x - a.x, vy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / (vx * vx + vy * vy || 1))), d = Math.hypot(x - a.x - vx * t, y - a.y - vy * t) / r; if (d < bd) { bd = d; best = i + 1 } }); return [best, bd] as const }
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { // garis tipis bisa hilang saat dikecilkan, jadi ambil titik tergelap di petaknya
    let m = 765; for (let b = Math.floor(y * k); b < Math.min(img.height, (y + 1) * k); b++) for (let a = Math.floor(x * k); a < Math.min(img.width, (x + 1) * k); a++) { const i = (b * img.width + a) * 4; m = Math.min(m, img.data[i] + img.data[i + 1] + img.data[i + 2]) }
    if (m < 170) ink[y * gw + x] = 1
  }
  const near = Array.from({ length: n }, (_, i) => (solid[i] ? at(i % gw, (i / gw) | 0) : ([0, 9] as const)))
  const dark = (i: number) => { const p = (Math.min(img.height - 1, Math.round((((i / gw) | 0) + 0.5) * k)) * img.width + Math.min(img.width - 1, Math.round(((i % gw) + 0.5) * k))) * 4; return img.data[p] + img.data[p + 1] + img.data[p + 2] < 300 }
  const nb = (i: number) => { const x = i % gw, y = (i / gw) | 0; return [x > 0 ? i - 1 : -1, x < gw - 1 ? i + 1 : -1, y > 0 ? i - gw : -1, y < gh - 1 ? i + gw : -1] }
  // Tiap tulang mengambil bidang bergaris tepi yang paling banyak dilewatinya. Bidang lain hanya ikut kalau dilewati garis tulangnya; yang berjajar di sampingnya (sisa baju atau celana) tidak ikut.
  const seed = (bone: number) => {
    const seen = new Uint8Array(n), list: { px: number[]; hit: number; off: number }[] = []
    for (let s = 0; s < n; s++) {
      if (seen[s] || near[s][0] !== bone || near[s][1] >= 0.6 || ink[s]) continue
      const px = [s]; seen[s] = 1; let hit = 0, off = 9
      for (let c = 0; c < px.length; c++) { const i = px[c]; off = Math.min(off, near[i][1]); if (near[i][1] < 0.6) hit++; for (const m of nb(i)) if (m >= 0 && !seen[m] && near[m][0] === bone && near[m][1] < 2.3 && !ink[m]) { seen[m] = 1; px.push(m) } }
      list.push({ px, hit, off })
    }
    list.sort((p, r) => r.hit - p.hit).forEach((c, z) => { if (z === 0 || c.off < 0.12) for (const i of c.px) if (!out[i]) { out[i] = 1; q.push(i) } })
  }
  let h = 0
  // Lengan bawah boleh merambat ke telapak dan ke kulit di bawah lengan baju; lengan atas tetap di areanya sendiri
  const flood = () => { for (; h < q.length; h++) { const i = q[h], from = near[i][0]; for (const m of nb(i)) if (m >= 0 && !out[m] && !ink[m] && near[m][1] < 2.3 && (near[m][0] === from || ((from - 1) % 3 !== 0 && Math.floor((near[m][0] - 1) / 3) === Math.floor((from - 1) / 3)))) { out[m] = 1; q.push(m) } } }
  const share = (bone: number, lo: number, hi: number) => { let a = 0, t = 0; for (let i = 0; i < n; i++) if (near[i][0] === bone && near[i][1] >= lo && near[i][1] < hi) { t++; if (out[i]) a++ } return a / Math.max(1, t) }
  segs.forEach((_, i) => { if (i % 3 !== 2) seed(i + 1) }); flood()
  segs.forEach((_, i) => { if (i % 3 === 2 && share(i + 1, 0, 0.8) < 0.2) seed(i + 1) }); flood() // telapak biasanya sudah terjangkau dari lengan bawah
  segs.forEach((_, i) => { if (share(i + 1, 1.7, 2.3) > 0.3 || share(i + 1, 0, 0.8) < 0.15) for (let m = 0; m < n; m++) if (near[m][0] === i + 1) out[m] = near[m][1] <= 1 ? 1 : 0 }) // tanpa garis tepi: pakai tebal perkiraan
  for (let z = 0; z < 2 + (k < 2 ? 2 : 0); z++) { const add: number[] = []; for (let i = 0; i < n; i++) if (!out[i] && solid[i] && ink[i] && (z === 0 || dark(i))) { const x = i % gw; if ((x > 0 && out[i - 1]) || (x < gw - 1 && out[i + 1]) || out[i - gw] || out[i + gw]) add.push(i) } for (const i of add) out[i] = 1 }
  for (let i = 0; i < n; i++) if (out[i]) out[i] = at(i % gw, (i / gw) | 0)[0]
  return out
}

/** Tambal badan di balik lengan dengan warna yang paling sering muncul di ketinggian itu. */
function patchBody(img: Img, k: number, gw: number, gh: number, cover: Uint8Array, solid: Uint8Array, label: Uint8Array, torso: number): Img {
  const out = new Uint8ClampedArray(gw * gh * 4), R = Math.round(gh * 0.11)
  const px = (x: number, y: number) => (Math.min(img.height - 1, Math.round((y + 0.5) * k)) * img.width + Math.min(img.width - 1, Math.round((x + 0.5) * k))) * 4
  for (let y = 0; y < gh; y++) for (const up of [true, false]) { // badan dan bagian bawahnya dihitung terpisah, supaya warna celana tidak naik ke baju
    const mine = (i: number) => (label[i] === torso) === up
    let any = false; for (let x = 0; x < gw && !any; x++) any = cover[y * gw + x] > 0 && mine(y * gw + x)
    if (!any) continue
    const cnt = new Map<number, { n: number; i: number }>()
    for (let b = Math.max(0, y - R); b <= Math.min(gh - 1, y + R); b++) for (let x = 2; x < gw - 2; x++) {
      const i = b * gw + x; if (!solid[i] || !mine(i) || cover[i] || cover[i - 2] || cover[i + 2]) continue
      const p = px(x, b), r = img.data[p], g = img.data[p + 1], c = img.data[p + 2]; if (r + g + c < 170) continue
      const d = Math.abs(b - y), key = ((r >> 4) << 8) | ((g >> 4) << 4) | (c >> 4), w = up ? 1 / (1 + d / 14) : 1 / (1 + d * d / 4), e = cnt.get(key); if (e) e.n += w; else cnt.set(key, { n: w, i: p })
    }
    const best = [...cnt.values()].sort((a, b) => b.n - a.n)[0]; if (!best) continue
    for (let x = 0; x < gw; x++) { const i = y * gw + x; if (cover[i] && mine(i)) { const o = i * 4; out[o] = img.data[best.i]; out[o + 1] = img.data[best.i + 1]; out[o + 2] = img.data[best.i + 2]; out[o + 3] = 255 } }
  }
  return { data: out, width: gw, height: gh }
}

/** Celah sempit susah dibidik: geser titik klik ke piksel sewarna latar yang terdekat, kalau ada. */
export function snapToBackground(img: Img, bg: number[], p: Pt, radius: number): Pt {
  let best = p, bd = 1e9
  for (let y = Math.max(0, Math.round(p.y - radius)); y <= Math.min(img.height - 1, p.y + radius); y++) for (let x = Math.max(0, Math.round(p.x - radius)); x <= Math.min(img.width - 1, p.x + radius); x++) {
    const i = (y * img.width + x) * 4, d = Math.hypot(x - p.x, y - p.y); if (d < bd && d <= radius && img.data[i + 3] >= 40 && [0, 1, 2].every((c) => Math.abs(img.data[i + c] - bg[c]) <= 16)) { bd = d; best = { x, y } }
  }
  return best
}

/** Buang satu area sewarna mulai dari titik yang diklik, misalnya sisa latar di antara kaki. */
export function eraseArea(img: Img, x: number, y: number, tol: number) {
  const { width: w, height: h, data: d } = img, s = Math.round(y) * w + Math.round(x)
  if (x < 0 || y < 0 || x >= w || y >= h || d[s * 4 + 3] < 40) return
  const c = [d[s * 4], d[s * 4 + 1], d[s * 4 + 2]], q = [s], seen = new Uint8Array(w * h); seen[s] = 1
  for (let i = 0; i < q.length; i++) { const p = q[i], a = p % w; for (const m of [a > 0 ? p - 1 : -1, a < w - 1 ? p + 1 : -1, p - w, p + w]) if (m >= 0 && m < w * h && !seen[m] && d[m * 4 + 3] >= 40 && Math.max(Math.abs(d[m * 4] - c[0]), Math.abs(d[m * 4 + 1] - c[1]), Math.abs(d[m * 4 + 2] - c[2])) <= tol) { seen[m] = 1; q.push(m) } }
  for (const p of q) d[p * 4 + 3] = 0
}
