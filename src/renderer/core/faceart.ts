// Membaca wajah dari gambar: mencari kepala di lembar ekspresi, menyejajarkannya dengan kepala wayang,
// menemukan mata dan mulut, dan membersihkan wajah. Tanpa DOM, supaya bisa dites.
import type { Img } from './autocut'

export interface Rect { x: number; y: number; w: number; h: number }
export interface Item extends Rect { id: number; kind: 'kepala' | 'mulut' | 'badan' | 'lain'; row: number }
/** Titik sumber p jatuh di p * s + (x, y) pada gambar acuan. */
export interface Fit { s: number; x: number; y: number; err: number }
export interface Feature extends Rect { cx: number; cy: number; px: Int32Array } // px: nomor piksel miliknya
export interface Features { skin: [number, number, number]; face: Rect; eyes: Feature[]; brows: Feature[]; lids: Feature[]; mouth: Feature | null; open: boolean } // lids: lipatan kelopak dan serpihan di sekitar mata

const mid = (a: number[]) => [...a].sort((p, q) => p - q)[a.length >> 1] ?? 0
export const crop = (img: Img, r: Rect): Img => {
  const w = Math.max(1, Math.round(r.w)), h = Math.max(1, Math.round(r.h)), x0 = Math.round(r.x), y0 = Math.round(r.y), out = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = x + x0, b = y + y0; if (a < 0 || b < 0 || a >= img.width || b >= img.height) continue; const i = (b * img.width + a) * 4; out.set(img.data.subarray(i, i + 4), (y * w + x) * 4) }
  return { data: out, width: w, height: h }
}

/** Semua gambar yang berdiri sendiri di lembar, dikelompokkan jadi kepala, kotak mulut, atau badan utuh. */
export function listItems(img: Img): { items: Item[]; label: Int32Array } {
  const { width: w, height: h, data } = img, n = w * h, label = new Int32Array(n), q = new Int32Array(n), items: (Item & { area: number })[] = []
  let id = 0
  for (let s = 0; s < n; s++) {
    if (label[s] || data[s * 4 + 3] < 40) continue
    id++; let head = 0, tail = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; q[tail++] = s; label[s] = id
    while (head < tail) {
      const i = q[head++], x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !label[j] && data[j * 4 + 3] >= 40) { label[j] = id; q[tail++] = j }
    }
    const W = x1 - x0 + 1, H = y1 - y0 + 1
    if (Math.max(W, H) < Math.max(24, h * 0.035) || tail < n * 0.0006) continue
    const fill = tail / (W * H), ratio = H / W
    items.push({ id, x: x0, y: y0, w: W, h: H, area: tail, row: 0, kind: ratio > 1.82 ? 'badan' : ratio < 0.6 ? 'lain' : fill > 0.9 ? 'mulut' : 'kepala' })
  }
  const straight = (i: Item) => { const y = i.y + 2; let c = 0; for (let x = i.x; x < i.x + i.w; x++) if (label[y * w + x] === i.id) c++; return c > i.w * 0.9 } // tepi atasnya bekas potongan lurus
  const heads = items.filter((i) => i.kind === 'kepala'), size = mid(heads.map((i) => i.h))
  for (const i of heads) if (i.h > size * 2 && i.h > i.w * 1.2) i.kind = 'badan' // tangan terbentang membuat badan terlihat lebar
    else if (i.h < size * 0.75 && i.area > i.w * i.h * 0.7 && straight(i)) i.kind = 'mulut' // kartu mulut yang ikut lekuk dagu
    else if (i.h < size * 0.5) i.kind = 'lain' // telapak tangan, properti, dan serpihan
  // Baris: gambar yang tengahnya hampir sejajar dan tingginya mirip
  let row = 0; const left = items.filter((i) => i.kind !== 'lain').sort((a, b) => a.y - b.y)
  while (left.length) { const f = left[0], same = left.filter((i) => i.kind === f.kind && Math.abs(i.y + i.h / 2 - f.y - f.h / 2) < f.h * 0.35 && i.h > f.h * 0.6 && i.h < f.h * 1.6); row++; for (const i of same) { i.row = row; left.splice(left.indexOf(i), 1) } }
  return { items: items.sort((a, b) => a.row - b.row || a.x - b.x), label }
}

/** Ambil satu gambar dari lembar, tanpa tetangganya. */
export function takeItem(img: Img, label: Int32Array, it: Item): Img {
  const o = crop(img, it)
  for (let y = 0; y < o.height; y++) for (let x = 0; x < o.width; x++) { const l = label[(y + it.y) * img.width + x + it.x]; if (l && l !== it.id) o.data[(y * o.width + x) * 4 + 3] = 0 }
  return o
}

/** Puncak kepala dan leher: leher = baris tersempit di bawah wajah. */
export function headSpan(img: Img): { top: number; neck: number; cx: number } {
  const { width: w, height: h, data } = img, on = (x: number, y: number) => data[(y * w + x) * 4 + 3] > 60
  let top = 0; for (; top < h; top++) { let c = 0; for (let x = 0; x < w; x++) if (on(x, top)) c++; if (c > w * 0.02) break }
  const run = (y: number, near: number): [number, number] => { let best: [number, number] = [near, near], bd = 1e9, s = -1; for (let x = 0; x <= w; x++) { if (x < w && on(x, y)) { if (s < 0) s = x } else if (s >= 0) { const d = near >= s && near <= x ? -(x - s) : Math.min(Math.abs(near - s), Math.abs(near - x)); if (d < bd) { bd = d; best = [s, x] } s = -1 } } return best }
  const r0 = run(Math.min(h - 1, Math.round(top + (h - top) * 0.35)), w / 2), cx = (r0[0] + r0[1]) / 2
  let neck = h, nw = 1e9
  for (let y = Math.round(top + (h - top) * 0.55); y < top + (h - top) * 0.97; y++) { const r = run(y, cx), v = r[1] - r[0]; if (v > 0 && v < nw * 0.99) { nw = v; neck = y } }
  return { top, neck: Math.min(neck, h - 1), cx }
}

export interface Head { top: number; chin: number; cx: number; f: Features }
/** Baca satu gambar kepala: puncak, dagu, mata, dan mulut. Dagu diambil dari garis rahang, jadi kerah dan tulisan di bawahnya tidak mengganggu. */
export function readHead(img: Img, span?: { top: number; neck: number }): Head {
  const s = span ?? headSpan(img); let f = findFeatures(img, s.top, s.neck), chin = f.face.y + f.face.h
  for (let i = 0; i < 2; i++) { if (chin - s.top < (s.neck - s.top) * 0.35) { chin = s.neck; break } f = findFeatures(img, s.top, chin); chin = f.face.y + f.face.h }
  let x0 = img.width, x1 = 0; for (let y = Math.round(s.top + (chin - s.top) * 0.15); y < s.top + (chin - s.top) * 0.5 && y < img.height; y++) for (let x = 0; x < img.width; x++) if (img.data[(y * img.width + x) * 4 + 3] > 60) { x0 = Math.min(x0, x); x1 = Math.max(x1, x) }
  return { top: s.top, chin, cx: (x0 + x1) / 2, f }
}

/** Perkecil jadi tinggi tertentu (rata-rata per petak), untuk pencocokan. */
function shrink(img: Img, k: number): { w: number; h: number; d: Float32Array } {
  const w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k)), d = new Float32Array(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.floor(x / k), x1 = Math.max(x0 + 1, Math.min(img.width, Math.ceil((x + 1) / k))), y0 = Math.floor(y / k), y1 = Math.max(y0 + 1, Math.min(img.height, Math.ceil((y + 1) / k))); let a = 0, r = 0, g = 0, b = 0, n = 0
    for (let v = y0; v < y1 && v < img.height; v++) for (let u = x0; u < x1 && u < img.width; u++) { const i = (v * img.width + u) * 4, q = img.data[i + 3] / 255; a += q; r += img.data[i] * q; g += img.data[i + 1] * q; b += img.data[i + 2] * q; n++ }
    const o = (y * w + x) * 4; if (n) { d[o] = r / n; d[o + 1] = g / n; d[o + 2] = b / n; d[o + 3] = a / n }
  }
  return { w, h, d }
}

/** Cari ukuran dan letak yang membuat kepala src pas dengan kepala ref. from/to: batas tinggi kepala acuan yang dibandingkan. */
export function fitHead(src: Img, S: Head, ref: Img, R: Head, o: { scale?: number; spread?: number; quick?: boolean } = {}): Fit {
  const s0 = o.scale ?? (R.chin - R.top) / Math.max(1, S.chin - S.top), T = o.quick ? 36 : 64, K = Math.min(1, T / Math.max(1, R.chin - R.top))
  const r = shrink(ref, K), y0 = Math.max(0, Math.floor((R.top - (R.chin - R.top) * 0.06) * K)), y1 = Math.min(r.h, Math.ceil((R.top + (R.chin - R.top) * 0.94) * K))
  let best: Fit = { s: s0, x: R.cx - S.cx * s0, y: R.top - S.top * s0, err: 1e9 }
  const test = (s: number, list: [number, number][]) => {
    const a = shrink(src, Math.min(1, s * K)), q = (s * K) / Math.min(1, s * K) // q > 1 kalau sumbernya lebih kecil dari acuan
    for (const [tx, ty] of list) {
      let e = 0, n = 0
      const X0 = Math.max(0, Math.floor(Math.min(tx, 0))), X1 = r.w
      for (let y = y0; y < y1; y++) for (let x = X0; x < X1; x++) {
        const i = (y * r.w + x) * 4, u = Math.round((x - tx) / q), v = Math.round((y - ty) / q), hit = u >= 0 && v >= 0 && u < a.w && v < a.h, j = (v * a.w + u) * 4, ar = r.d[i + 3], as = hit ? a.d[j + 3] : 0
        if (ar < 0.1 && as < 0.1) continue
        n++; const g = 128 * (1 - ar), h = 128 * (1 - as)
        e += Math.min(110, Math.abs(r.d[i] + g - (hit ? a.d[j] : 0) - h) * 0.3 + Math.abs(r.d[i + 1] + g - (hit ? a.d[j + 1] : 0) - h) * 0.45 + Math.abs(r.d[i + 2] + g - (hit ? a.d[j + 2] : 0) - h) * 0.25 + Math.abs(ar - as) * 60)
      }
      if (n && e / n < best.err) best = { s, x: tx / K, y: ty / K, err: e / n }
    }
  }
  const spread = o.spread ?? 0.18, grid = (cx: number, cy: number, r: number, st: number) => { const l: [number, number][] = []; for (let a = -r; a <= r; a += st) for (let b = -r; b <= r; b += st) l.push([cx + a, cy + b]); return l }
  for (let i = -4; i <= 4; i++) { const s = s0 * (1 + (i / 4) * spread); test(s, grid((R.cx - S.cx * s) * K, (R.top - S.top * s) * K, 8, 2)) }
  if (o.quick) return best
  for (const [d, r2, st] of [[spread / 8, 2, 1], [spread / 20, 1, 0.5], [spread / 50, 0.5, 0.25]] as const) { const b = best; for (const i of [-2, -1, 0, 1, 2]) { const s = b.s * (1 + i * d); const ax = b.x + S.cx * (b.s - s), ay = b.y + S.top * (b.s - s); test(s, grid(ax * K, ay * K, r2, st)) } }
  return best
}

/** Warna kulit: warna paling sering di tengah wajah, tanpa garis tepi. */
export function skinOf(img: Img, r: Rect): [number, number, number] {
  const m = new Map<number, [number, number, number, number]>()
  for (let y = Math.max(0, Math.round(r.y)); y < Math.min(img.height, r.y + r.h); y++) for (let x = Math.max(0, Math.round(r.x)); x < Math.min(img.width, r.x + r.w); x++) {
    const i = (y * img.width + x) * 4, d = img.data; if (d[i + 3] < 200 || d[i] + d[i + 1] + d[i + 2] < 170) continue
    const k = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4), e = m.get(k); if (e) { e[0]++; e[1] += d[i]; e[2] += d[i + 1]; e[3] += d[i + 2] } else m.set(k, [1, d[i], d[i + 1], d[i + 2]])
  }
  const b = [...m.values()].sort((a, c) => c[0] - a[0])[0]; return b ? [Math.round(b[1] / b[0]), Math.round(b[2] / b[0]), Math.round(b[3] / b[0])] : [215, 154, 107]
}

/**
 * Cari wajah, mata, alis, dan mulut di gambar kepala. top dan neck: puncak kepala dan leher dalam piksel.
 * Wajah = bidang sewarna kulit yang dibatasi garis rahang; isi di dalamnya yang bukan kulit = mata, alis, hidung, mulut.
 */
export function findFeatures(img: Img, top: number, neck: number, card = false): Features {
  const { width: w, height: h, data: d } = img, n = w * h, hh = Math.max(8, neck - top)
  let x0 = w, x1 = 0; for (let y = Math.round(top + hh * 0.4); y < Math.min(h, top + hh * 0.75); y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 60) { x0 = Math.min(x0, x); x1 = Math.max(x1, x) }
  const skin = skinOf(img, card ? { x: w * 0.15, y: h * 0.1, w: w * 0.7, h: h * 0.6 } : { x: x0, y: top + hh * 0.45, w: x1 - x0 + 1, h: hh * 0.4 })
  const near = (i: number, t: number) => d[i * 4 + 3] > 120 && Math.abs(d[i * 4] - skin[0]) < t && Math.abs(d[i * 4 + 1] - skin[1]) < t && Math.abs(d[i * 4 + 2] - skin[2]) < t * 1.15
  // bidang kulit terbesar di area wajah
  const lab = new Int32Array(n), q = new Int32Array(n); let best = 0, size = 0, id = 0
  const yMin = card ? 0 : Math.round(top + hh * 0.2), yMax = Math.min(h, card ? h : Math.round(neck + hh * 0.06))
  for (let y = yMin; y < yMax; y++) for (let x = 0; x < w; x++) {
    const s = y * w + x; if (lab[s] || !near(s, 34)) continue
    id++; let a = 0, b = 0; q[b++] = s; lab[s] = id
    while (a < b) { const i = q[a++], u = i % w, v = (i / w) | 0; for (const j of [u > 0 ? i - 1 : -1, u < w - 1 ? i + 1 : -1, v > yMin ? i - w : -1, v < yMax - 1 ? i + w : -1]) if (j >= 0 && !lab[j] && near(j, 34)) { lab[j] = id; q[b++] = j } }
    if (b > size) { size = b; best = id }
  }
  const L = new Int32Array(h).fill(w), R = new Int32Array(h).fill(-1), U = new Int32Array(w).fill(h), D = new Int32Array(w).fill(-1)
  for (let i = 0; i < n; i++) if (lab[i] === best && size) { const x = i % w, y = (i / w) | 0; L[y] = Math.min(L[y], x); R[y] = Math.max(R[y], x); U[x] = Math.min(U[x], y); D[x] = Math.max(D[x], y) }
  let fx0 = w, fx1 = 0, fy0 = h, fy1 = 0; const min = Math.max(2, (x1 - x0) * 0.08)
  for (let y = 0; y < h; y++) if (R[y] - L[y] >= min) { fy0 = Math.min(fy0, y); fy1 = Math.max(fy1, y); fx0 = Math.min(fx0, L[y]); fx1 = Math.max(fx1, R[y]) }
  if (fx1 <= fx0) return { skin, face: { x: x0, y: top + hh * 0.3, w: x1 - x0, h: hh * 0.65 }, eyes: [], brows: [], lids: [], mouth: null, open: true }
  const face = { x: fx0, y: fy0, w: fx1 - fx0 + 1, h: fy1 - fy0 + 1 }, W = face.w, H = face.h
  // Mata sisi jauh menempel ke garis pipi: di sana tidak ada kulit lagi, jadi batasnya diambil dari tepi gambar dikurangi tebal garis
  const T = Math.max(1, Math.round(hh * 0.022))
  if (!card) for (let y = fy0; y <= fy1; y++) if (R[y] >= 0) { let a = R[y]; while (a < w - 1 && d[(y * w + a + 1) * 4 + 3] > 120) a++; if (a - T > R[y] && a - R[y] < W * 0.24) R[y] = a - T; let b = L[y]; while (b > 0 && d[(y * w + b - 1) * 4 + 3] > 120) b--; if (b + T < L[y] && L[y] - b < W * 0.24) L[y] = b + T }
  if (card) { const l = D.slice(), r = D.slice(); for (let x = 1; x < w; x++) l[x] = Math.max(l[x], l[x - 1]); for (let x = w - 2; x >= 0; x--) r[x] = Math.max(r[x], r[x + 1]); for (let x = 0; x < w; x++) D[x] = Math.min(l[x], r[x]) } // mulut lebar yang hampir menyentuh dagu tidak boleh memotong wajahnya
  // bercak bukan kulit di dalam wajah
  const inside = (i: number) => { const x = i % w, y = (i / w) | 0; return x >= L[y] && x <= R[y] && (U[x] > D[x] || (y >= U[x] && y <= D[x])) }
  const seen = new Uint8Array(n), blobs: (Feature & { area: number; white: number; dark: number; red: number; wx0: number; wx1: number; wy0: number; wy1: number })[] = []
  for (let y = fy0; y <= fy1; y++) for (let x = Math.max(0, L[y]); x <= R[y]; x++) {
    const s = y * w + x; if (seen[s] || near(s, 52) || !inside(s)) continue
    let a = 0, b = 0, bx0 = w, bx1 = 0, by0 = h, by1 = 0, sx = 0, sy = 0, white = 0, dark = 0, red = 0, wx0 = w, wx1 = 0, wy0 = h, wy1 = 0; q[b++] = s; seen[s] = 1
    while (a < b) {
      const i = q[a++], u = i % w, v = (i / w) | 0; bx0 = Math.min(bx0, u); bx1 = Math.max(bx1, u); by0 = Math.min(by0, v); by1 = Math.max(by1, v); sx += u; sy += v
      const p = i * 4, lo = Math.min(d[p], d[p + 1], d[p + 2]); if (lo > 205) { white++; wx0 = Math.min(wx0, u); wx1 = Math.max(wx1, u); wy0 = Math.min(wy0, v); wy1 = Math.max(wy1, v) } if (d[p] + d[p + 1] + d[p + 2] < 230) dark++; if (d[p] > 90 && d[p] > d[p + 1] * 1.7) red++
      for (const j of [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1]) if (j >= 0 && j < n && !seen[j] && !near(j, 52) && inside(j)) { seen[j] = 1; q[b++] = j }
    }
    if (b < Math.max(3, W * H * 0.0006)) continue
    blobs.push({ x: bx0, y: by0, w: bx1 - bx0 + 1, h: by1 - by0 + 1, cx: sx / b, cy: sy / b, area: b, white, dark, red, wx0, wx1, wy0, wy1, px: q.slice(0, b) })
  }
  const at = (b: Feature) => (b.cy - fy0) / H
  // Mulut: bercak terlebar di bagian bawah. Garis bibir bawah dan hidung lebih sempit.
  const low = blobs.filter((b) => (card ? b.cy > h * 0.36 && b.x > 1 && b.x + b.w < w - 1 && b.y + b.h < h - 1 : at(b) > 0.6 && at(b) < 0.93) && b.w > W * 0.07 && b.w < W * 0.75 && b.h < H * (card ? 0.75 : 0.4))
  const mouth = low.sort((a, b) => b.w * (1 + b.red / b.area) + b.h * 0.5 - (a.w * (1 + a.red / a.area) + a.h * 0.5))[0] ?? null
  if (card) return { skin, face, eyes: [], brows: [], lids: [], mouth, open: true }
  // Mata: di sekitar tengah kepala. Alis ada di atasnya dan lebih tipis.
  // Mata, alis, dan rambut yang tersambung jadi satu bercak dipisah di atas putih matanya
  const box = (px: Int32Array) => { let a = w, b = -1, c = h, e = -1, sx = 0, sy = 0; for (const i of px) { const x = i % w, y = (i / w) | 0; a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); e = Math.max(e, y); sx += x; sy += y } return { x: a, y: c, w: b - a + 1, h: e - c + 1, cx: sx / px.length, cy: sy / px.length, area: px.length, px } }
  for (const b of [...blobs]) {
    const wh = b.wy1 - b.wy0 + 1; if (b === mouth || b.white < 4 || b.h < H * 0.3 || b.h < wh * 2 || b.wy1 > (mouth ? mouth.y : top + hh * 0.72)) continue
    const cut = b.wy0 - Math.max(2, wh * 0.5), lo = b.px.filter((i) => ((i / w) | 0) >= cut), up = b.px.filter((i) => ((i / w) | 0) < cut && ((i / w) | 0) > cut - hh * 0.12)
    if (lo.length < 6 || !up.length) continue
    Object.assign(b, box(lo)); blobs.push({ ...b, ...box(up), white: 0, wx0: w, wx1: 0, wy0: h, wy1: 0 })
  }
  const eyeY = top + hh * 0.56, mx = mouth ? mouth.cx : fx0 + W / 2, cand = blobs.filter((b) => b !== mouth && Math.abs(b.cx - mx) < W * 0.45 && b.w > W * 0.045 && b.w < W * 0.5 && b.h < H * 0.42 && b.h < b.w * 1.7 && b.cx > fx0 && b.cx < fx1 && b.cy > top + hh * 0.4 && b.cy < (mouth ? mouth.y - hh * 0.06 : top + hh * 0.72))
  const score = (b: (typeof blobs)[number]) => b.area * (1 + (3 * b.white) / b.area) * Math.exp(-Math.pow((b.cy - eyeY) / (hh * 0.09), 2))
  const eyes: typeof blobs = []
  for (const b of cand.sort((a, c) => score(c) - score(a))) { if (eyes.length === 2) break; if (!eyes.length || (Math.abs(b.cy - eyes[0].cy) < hh * 0.09 && (b.x > eyes[0].x + eyes[0].w * 0.8 || b.x + b.w < eyes[0].x + eyes[0].w * 0.2) && score(b) > score(eyes[0]) * 0.05)) eyes.push(b) }
  eyes.sort((a, b) => a.cx - b.cx)
  const open = eyes.some((e) => e.white > e.area * 0.08 && e.h > e.w * 0.28)
  const bits: Feature[] = []
  for (const e of eyes) { // alis yang menempel ke mata (ekspresi marah) tidak dihitung sebagai mata
    const wh = e.wy1 - e.wy0 + 1; if (e.white < 4 || e.h < wh * 1.5) continue
    const y0 = Math.max(e.y, e.wy0 - Math.max(2, wh * 0.4)), y1 = Math.min(e.y + e.h, e.wy1 + 1 + Math.max(1, wh * 0.3)); const top = Array.from(e.px).filter((i) => ((i / w) | 0) < y0)
    if (top.length > e.area * 0.12) blobs.push({ ...e, h: y0 - e.y, cy: (e.y + y0) / 2, px: Int32Array.from(top) })
    else if (top.length) bits.push(box(Int32Array.from(top)))
    e.px = e.px.filter((i) => { const y = (i / w) | 0; return y >= y0 && y < y1 }); e.y = y0; e.h = y1 - y0; e.cy = (y0 + y1) / 2
  }
  const brows = blobs.filter((b) => b !== mouth && !eyes.includes(b) && eyes.some((e) => b.cy < e.y + e.h * 0.2 && b.cy > e.cy - hh * 0.2 && b.cx > e.x - e.w * 0.6 && b.cx < e.x + e.w * 1.6) && b.w > W * 0.035 && b.w > b.h * 0.85 && b.h < hh * 0.16)
  const lids = blobs.filter((b) => b !== mouth && !eyes.includes(b) && !brows.includes(b) && b.w < W * 0.25 && b.h < hh * 0.09 && eyes.some((e) => b.cx > e.x - e.w * 0.3 && b.cx < e.x + e.w * 1.3 && b.cy > e.y - Math.max(e.h, hh * 0.05) && b.cy < e.y + e.h * 1.4))
  // Rambut di tepi wajah yang ikut tersambung ke alis atau mata tidak dibawa
  const trim = (l: Feature[]): Feature[] => l.flatMap((b) => { if (b.x >= fx0 && b.x + b.w <= fx1 + 1) return [b]; const px = b.px.filter((i) => i % w >= fx0 + T && i % w <= fx1 - T); return px.length < 3 ? [] : [{ ...b, ...box(px) }] })
  return { skin, face, eyes: trim(eyes), brows: trim(brows), lids: trim([...lids, ...bits]), mouth, open }
}

/** Hapus mata, alis, atau mulut dan isi dengan warna kulit di sekelilingnya. Garis tepi wajah dan rambut di dekatnya tidak disentuh. */
export function healSkin(img: Img, list: Feature[], skin: [number, number, number], grow = Math.max(1, Math.round(img.height / 90))): Img {
  const { width: w, height: h } = img, d = new Uint8ClampedArray(img.data), all = new Uint8Array(w * h)
  for (const f of list) for (const i of f.px) all[i] = 1
  for (const f of list) {
    const m = grow + 2, x0 = Math.max(0, Math.floor(f.x - m)), y0 = Math.max(0, Math.floor(f.y - m)), W = Math.min(w, Math.ceil(f.x + f.w + m)) - x0, H = Math.min(h, Math.ceil(f.y + f.h + m)) - y0; if (W < 2 || H < 2) continue
    const fix = new Uint8Array(W * H), src = (i: number) => ((((i / W) | 0) + y0) * w + (i % W) + x0) * 4
    for (const i of f.px) { const x = (i % w) - x0, y = ((i / w) | 0) - y0; for (let v = -grow; v <= grow; v++) for (let u = -grow; u <= grow; u++) { const c = x + u, e = y + v; if (c < 0 || e < 0 || c >= W || e >= H || u * u + v * v > grow * grow + 1) continue; const k = e * W + c, p = src(k); if (all[p / 4] || (img.data[p + 3] > 200 && img.data[p] + img.data[p + 1] + img.data[p + 2] > 260)) fix[k] = 1 } }
    const ok = (i: number) => { const p = src(i); return !fix[i] && !all[p / 4] && d[p + 3] > 200 && Math.abs(d[p] - skin[0]) < 40 && Math.abs(d[p + 1] - skin[1]) < 40 && Math.abs(d[p + 2] - skin[2]) < 46 }
    for (let c = 0; c < 3; c++) { // rata-rata tetangga yang kulit atau yang sudah diisi, berulang sampai halus
      let v = new Float32Array(W * H).fill(-1); for (let i = 0; i < v.length; i++) if (ok(i)) v[i] = d[src(i) + c]
      for (let t = 0; t < Math.min(240, (W + H) * 2); t++) { const o = v.slice(); for (let i = 0; i < v.length; i++) if (fix[i]) { const x = i % W, y = (i / W) | 0; let a = 0, n = 0; for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y ? i - W : -1, y < H - 1 ? i + W : -1]) if (j >= 0 && o[j] >= 0) { a += o[j]; n++ } if (n) v[i] = a / n } }
      for (let i = 0; i < v.length; i++) if (fix[i]) d[src(i) + c] = v[i] < 0 ? skin[c] : v[i]
    }
    for (let i = 0; i < fix.length; i++) if (fix[i]) d[src(i) + 3] = 255
  }
  return { data: d, width: w, height: h }
}

/** Mata tertutup dari mata yang terbuka: bersihkan matanya, lalu gambar lagi mata itu dalam keadaan pipih. Alis tidak ikut. */
export function closeEyes(img: Img, f: Features): Img | null {
  if (!f.eyes.length || !f.open) return null
  const out = healSkin(img, [...f.eyes, ...f.lids], f.skin), w = img.width
  for (const e of f.eyes) {
    const th = Math.max(1.6, e.h * 0.13), y0 = e.y + e.h * 0.66
    for (let x = Math.max(0, Math.floor(e.x)); x < Math.min(w, e.x + e.w); x++) {
      const t = (x + 0.5 - e.x) / e.w, bow = Math.sin(Math.PI * t) * e.h * 0.16, taper = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t))), 0.5), c = y0 + bow, half = (th * (0.45 + 0.55 * taper)) / 2
      let ink = [40, 28, 30], m = 999; for (let y = Math.floor(e.y); y < e.y + e.h * 0.6; y++) { const p = (y * w + x) * 4, s = img.data[p] + img.data[p + 1] + img.data[p + 2]; if (img.data[p + 3] > 200 && s < m) { m = s; ink = [img.data[p], img.data[p + 1], img.data[p + 2]] } }
      if (m > 330) ink = [52, 36, 36]
      for (let y = Math.floor(c - half - 1); y <= c + half + 1; y++) { const a = Math.max(0, Math.min(1, half + 0.5 - Math.abs(y - c))), p = (y * w + x) * 4; if (y < 0 || y >= img.height || a <= 0) continue; for (let k = 0; k < 3; k++) out.data[p + k] = out.data[p + k] * (1 - a) + ink[k] * a }
    }
  }
  return out
}

/** Samakan warna kulit dengan acuan, supaya mulut dari gambar lain tidak terlihat belang. */
export function matchTone(img: Img, from: [number, number, number], to: [number, number, number]) {
  const g = from.map((v, i) => Math.min(1.3, Math.max(0.77, to[i] / Math.max(1, v))))
  if (g.every((v) => Math.abs(v - 1) < 0.004)) return
  for (let i = 0; i < img.data.length; i += 4) for (let c = 0; c < 3; c++) img.data[i + c] = img.data[i + c] * g[c]
}

/** Jarak tiap piksel ke kepala wayang (0 = di dalam). Dipakai untuk memotong leher dan kerah kepala baru di garis yang sama. */
export function headField(alpha: (x: number, y: number) => number, w: number, h: number): Float32Array {
  const D = new Float32Array(w * h).fill(1e6)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (alpha(x, y) > 100) D[y * w + x] = 0
  const f = (i: number, j: number, c: number) => { if (D[j] + c < D[i]) D[i] = D[j] + c }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (x) f(i, i - 1, 1); if (y) { f(i, i - w, 1); if (x) f(i, i - w - 1, 1.41); if (x < w - 1) f(i, i - w + 1, 1.41) } }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (x < w - 1) f(i, i + 1, 1); if (y < h - 1) { f(i, i + w, 1); if (x < w - 1) f(i, i + w + 1, 1.41); if (x) f(i, i + w - 1, 1.41) } }
  return D
}
/** Potong kepala dari gambar setengah badan. fit: letaknya di kepala wayang. Di atas dagu rambut boleh sedikit lebih lebar; di bawahnya mengikuti potongan leher wayang. */
export function cutHead(img: Img, head: Head, fit: Fit, field: Float32Array, fw: number, fh: number): { img: Img; x: number; y: number; w: number; h: number } | null {
  const out = new Uint8ClampedArray(img.data), hh = (head.chin - head.top) * fit.s, chin = head.chin * fit.s + fit.y; let x0 = img.width, x1 = -1, y0 = img.height, y1 = -1
  const D = (x: number, y: number) => { const a = Math.max(0, Math.min(fw - 1.001, x - 0.5)), b = Math.max(0, Math.min(fh - 1.001, y - 0.5)), i = Math.floor(b) * fw + Math.floor(a), u = a % 1, v = b % 1; return (field[i] * (1 - u) + field[i + 1] * u) * (1 - v) + ((field[i + fw] ?? 1e6) * (1 - u) + (field[i + fw + 1] ?? 1e6) * u) * v }
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    const p = (y * img.width + x) * 4; if (!out[p + 3]) continue
    const X = (x + 0.5) * fit.s + fit.x, Y = (y + 0.5) * fit.s + fit.y, t = Math.max(0, Math.min(1, (chin + hh * 0.02 - Y) / (hh * 0.2))), a = Math.max(0, Math.min(1, hh * 0.16 * t + 1 - D(X, Y)))
    out[p + 3] = Math.round(out[p + 3] * a); if (out[p + 3] > 3) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  }
  if (x1 < 0) return null
  const r = { x: Math.max(0, x0 - 1), y: Math.max(0, y0 - 1), w: 0, h: 0 }; r.w = Math.min(img.width, x1 + 2) - r.x; r.h = Math.min(img.height, y1 + 2) - r.y
  return { img: crop({ data: out, width: img.width, height: img.height }, r), x: r.x * fit.s + fit.x, y: r.y * fit.s + fit.y, w: r.w * fit.s, h: r.h * fit.s }
}
/** Gabungkan dua penyejajaran: dulu ke kepala netral, lalu ke kepala wayang. */
export const chainFit = (a: Fit, b: Fit): Fit => ({ s: a.s * b.s, x: a.x * b.s + b.x, y: a.y * b.s + b.y, err: Math.max(a.err, b.err) })
