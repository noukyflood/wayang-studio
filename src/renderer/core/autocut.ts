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
  const spread = () => { while (head < tail) { const i = q[head++], x = i % w; if (x > 0) visit(i - 1); if (x < w - 1) visit(i + 1); if (i >= w) visit(i - w); if (i < n - w) visit(i + w) } }
  spread()
  // Sela sempit (selangkangan, ketiak) bisa tersumbat piksel campuran. Tembus paling jauh 3 piksel kalau di baliknya memang ada warna latar
  for (let i = 0, end = tail; i < end; i++) for (const s of [1, -1, w, -w]) { const x = q[i] % w; let j = q[i] + s, t = 0; if (gone[j] || diff(j) > 90) continue; while (t < 3 && j >= 0 && j < n && Math.abs((j % w) - x) < 5 && !gone[j] && diff(j) > tol && diff(j) <= 90) { j += s; t++ } if (t && t <= 3 && j >= 0 && j < n && Math.abs((j % w) - x) < 5 && !gone[j] && diff(j) <= tol) { for (let m = q[i] + s; m !== j; m += s) gone[m] = 1; visit(j) } }
  spread()
  const off = (i: number) => Math.max(Math.abs(src.data[i * 4] - bg[0]), Math.abs(src.data[i * 4 + 1] - bg[1]), Math.abs(src.data[i * 4 + 2] - bg[2]))
  for (let i = 0; i < n; i++) {
    if (gone[i]) { d[i * 4 + 3] = 0; continue }
    const x = i % w // tepi: haluskan dan buang sisa warna latar
    if ((x > 0 && gone[i - 1]) || (x < w - 1 && gone[i + 1]) || (i >= w && gone[i - w]) || (i < n - w && gone[i + w])) {
      // Piksel tepi = campuran garis tokoh dan latar. Garisnya diambil dari tetangga yang paling beda dari latar, jadi tidak ada pinggiran putih
      const y = (i / w) | 0; let far = off(i), from = i
      for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const X = x + u, Y = y + v; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (!gone[j] && off(j) > far) { far = off(j); from = j } }
      const a = Math.min(1, off(i) / Math.max(40, tol * 2.5, far * 0.92))
      for (let c = 0; c < 3; c++) d[i * 4 + c] = a > 0.9 ? src.data[i * 4 + c] : src.data[from * 4 + c]
      d[i * 4 + 3] = a * 255
    }
  }
  return { data: d, width: w, height: h }
}

/** Judul atau tulisan di atas dan di bawah figur, bukan bagian tokohnya. */
const caption = (c: Fig, f: { y: number; h: number; w: number }) => c.y > f.y + f.h * 0.995 || (c.y + c.h < f.y + f.h * 0.03 && c.w > c.h * 2.2 && c.w > f.w * 0.3)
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
  const box = new Map(figs.map((f) => [f, { y: f.y, h: f.h, w: f.w }]))
  for (const c of comps) { // bagian kecil yang lepas ikut figur yang menaunginya
    if (figs.includes(c) || c.area < 12) continue
    const f = figs.find((f) => !caption(c, box.get(f)!) && c.x + c.w / 2 > f.x - f.w * 0.1 && c.x + c.w / 2 < f.x + f.w * 1.1 && c.y + c.h > f.y - f.h * 0.05 && c.y < f.y + f.h * 1.02); if (!f) continue
    const x1 = Math.max(f.x + f.w, c.x + c.w), y1 = Math.max(f.y + f.h, c.y + c.h); f.x = Math.min(f.x, c.x); f.y = Math.min(f.y, c.y); f.w = x1 - f.x; f.h = y1 - f.y; f.ids.push(...c.ids)
  }
  return { figs, label }
}

/** Deretan 3 atau 4 sudut di satu lembar: figur setinggi hampir sama di baris teratas, dari kiri ke kanan. Kosong kalau bukan lembar sudut. */
export function turnaround(figs: Fig[]): Fig[] {
  const top = [...figs].sort((a, b) => a.y - b.y)[0]; if (!top) return []
  const row = figs.filter((f) => f.h > top.h * 0.82 && f.h < top.h * 1.22 && Math.abs(f.y - top.y) < top.h * 0.25).sort((a, b) => a.x - b.x)
  return row.length === 4 || row.length === 3 ? row : []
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
    const L = Math.hypot(tip.x - sh.x, tip.y - sh.y) || 1, nx = ((tip.y - sh.y) / L) * dir, ny = (-(tip.x - sh.x) / L) * dir // arah keluar badan, tegak lurus lengan
    const middle = (p: Pt): Pt => { // geser ke tengah lengan; kalau lengannya masih menempel ke badan, ukur dari tepi luarnya
      const lim = H * 0.075; let c = 0; while (c < lim && !on(p.x - nx * c, p.y - ny * c)) c++; if (c >= lim) return p
      let a = -c, b = c; while (a < lim && on(p.x + nx * (a + 1), p.y + ny * (a + 1))) a++; while (b < c + H * 0.11 && on(p.x - nx * (b + 1), p.y - ny * (b + 1))) b++
      if (a + b <= H * 0.095) return { x: p.x + (nx * (a - b)) / 2, y: p.y + (ny * (a - b)) / 2 }
      // menempel ke badan (lengan jauh di 3/4): tepi dalamnya adalah garis baju yang paling gelap
      let deep = H * 0.052, dark = 1e9; const tx = (tip.x - sh.x) / L, ty = (tip.y - sh.y) / L
      for (let c = H * 0.02; c < H * 0.075; c++) { let v = 0, n = 0; for (let t = -H * 0.012; t <= H * 0.012; t++) { let m = 765; for (const e of [-1, 0, 1]) { const x = Math.round(p.x + nx * (a - c + e) + tx * t), y = Math.round(p.y + ny * (a - c + e) + ty * t); if (on(x, y)) { const i = (y * w + x) * 4; m = Math.min(m, data[i] + data[i + 1] + data[i + 2]) } } v += m; n++ } if (v / n < dark) { dark = v / n; deep = c } }
      const m = a - deep / 2; return { x: p.x + nx * m, y: p.y + ny * m }
    }
    J[`shoulder${s}`] = sh; J[`elbow${s}`] = near ? at(0.44) : middle(at(0.44)); J[`wrist${s}`] = near ? at(0.82) : middle(at(0.82)); J[`handTip${s}`] = tip
    const legX = (y: number) => { if (near) { const r = widest(Math.round(y)); return (r[0] + r[1]) / 2 } const rs = runs(Math.round(y)).filter((r) => Math.abs((r[0] + r[1]) / 2 - cx) < H * 0.2); const r = rs.filter((r) => ((r[0] + r[1]) / 2 - cx) * dir > 0).sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0]; return r && rs.length > 1 ? (r[0] + r[1]) / 2 : cx + dir * half * 0.42 }
    const kx = legX(kneeY), ax = legX(ankY - H * 0.03)
    J[`hip${s}`] = { x: near ? cx : cx + (kx - cx) * 0.85, y: hipY }; J[`knee${s}`] = { x: kx, y: kneeY }; J[`ankle${s}`] = { x: ax, y: ankY }
    J[`toe${s}`] = { x: ax + (view === 'side' ? H * 0.06 : view === 'quarter' ? H * 0.04 : dir * H * 0.012), y: bot - H * 0.01 }
  }
  if (view === 'side') sideArm(img, J, H)
  return J
}

/** Buang sisa latar yang terkurung di sela jari dan selangkangan: bercak kecil, dikelilingi garis tepi, dan warnanya bukan kulit. Tempat lain tidak disentuh, supaya mata, gigi, dan baju putih aman. */
export function clearPockets(img: Img, J: Record<Joint, Pt>, bg: number[]): number {
  const { width: w, height: h, data: d } = img, H = Math.max(J.kneeR.y, J.kneeL.y) - J.headTop.y || h, mid = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }), seen = new Uint8Array(w * h), most = H * H * 0.0008; let gone = 0
  const sum = (i: number) => d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2], off = (i: number, q: number[]) => Math.hypot(d[i * 4] - q[0], d[i * 4 + 1] - q[1], d[i * 4 + 2] - q[2])
  const zone = (a: Pt, b: Pt, r: number) => { const vx = b.x - a.x, vy = b.y - a.y, list: number[] = []; for (let y = Math.max(2, Math.floor(Math.min(a.y, b.y) - r)); y < Math.min(h - 2, Math.max(a.y, b.y) + r); y++) for (let x = Math.max(2, Math.floor(Math.min(a.x, b.x) - r)); x < Math.min(w - 2, Math.max(a.x, b.x) + r); x++) { const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / (vx * vx + vy * vy || 1))); if (Math.hypot(x - a.x - vx * t, y - a.y - vy * t) <= r) list.push(y * w + x) } return list }
  const hands = (['L', 'R'] as const).flatMap((s) => zone(mid(J[`wrist${s}`], J[`handTip${s}`], 0.35), J[`handTip${s}`], H * 0.06)), own: number[][] = [[], [], []]
  for (const i of hands) if (d[i * 4 + 3] > 200 && sum(i) > 300) for (let c = 0; c < 3; c++) own[c].push(d[i * 4 + c])
  const skin = own[0].length > 20 ? own.map((v) => v.sort((p, q) => p - q)[v.length >> 1]) : null
  const clean = (list: number[], hand: boolean) => {
    const inside = new Set(list), sure = (i: number) => off(i, bg) < 60 && (!skin || off(i, bg) < off(i, skin) * 0.85)
    const is = (i: number) => d[i * 4 + 3] > 40 && off(i, bg) < 112 && (!skin || Math.abs(d[i * 4] - d[i * 4 + 2] - bg[0] + bg[2]) < 16 || (d[i * 4 + 1] > skin[1] + 14 && d[i * 4 + 2] > skin[2] + 14))
    for (const s of list) {
      if (seen[s] || !is(s)) continue
      const spot = [s]; seen[s] = 1; let all = true; for (let c = 0; c < spot.length; c++) { if (!inside.has(spot[c])) { all = false; continue } for (const m of [spot[c] - 1, spot[c] + 1, spot[c] - w, spot[c] + w]) if (!seen[m] && is(m)) { seen[m] = 1; spot.push(m) } }
      const pure = spot.length > most && spot.filter((i) => off(i, bg) < 20).length > spot.length * 0.8 // sela kaki yang tertutup sepatu: besar, tapi persis warna latar
      if (!all || spot.length > (pure ? H * H * 0.04 : most) || spot.length < (hand ? H * H * 0.00005 : 2) || (hand && !spot.some(sure))) continue
      const mine = new Set(spot), ring = new Set<number>(); for (const i of spot) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const m = i + y * w + x; if (!mine.has(m) && d[m * 4 + 3] > 40) ring.add(m) }
      if ([...ring].filter((m) => sum(m) < 330).length < ring.size * 0.4) continue // kilau di kain atau kulit tidak punya garis tepi
      for (const i of spot) { d[i * 4 + 3] = 0; gone++ }
      for (const m of ring) { const v = off(m, bg) / 441; if (v < 0.6 && !(skin && off(m, skin) < 45)) d[m * 4 + 3] *= v } // piksel campuran di tepinya ikut memudar
    }
  }
  clean(hands, true); clean(zone(J.hip, mid(J.ankleL, J.ankleR, 0.5), Math.max(H * 0.04, Math.abs(J.ankleL.x - J.ankleR.x) * 0.6)), false); return gone
}

/** Gambar kecil untuk analisa: piksel berisi dan titik tergelap di tiap petak (garis tipis tidak hilang saat dikecilkan). */
function grid(img: Img) {
  const k = Math.max(1, img.height / 520), gw = Math.max(1, Math.ceil(img.width / k)), gh = Math.max(1, Math.ceil(img.height / k)), n = gw * gh, solid = new Uint8Array(n), low = new Float32Array(n).fill(765), d = img.data
  const px = (i: number) => (Math.min(img.height - 1, Math.round((((i / gw) | 0) + 0.5) * k)) * img.width + Math.min(img.width - 1, Math.round(((i % gw) + 0.5) * k))) * 4
  for (let i = 0; i < n; i++) { if (d[px(i) + 3] <= 40) continue; solid[i] = 1; const x = i % gw, y = (i / gw) | 0; for (let b = Math.floor(y * k); b < Math.min(img.height, (y + 1) * k); b++) for (let a = Math.floor(x * k); a < Math.min(img.width, (x + 1) * k); a++) { const o = (b * img.width + a) * 4; if (d[o + 3] > 40) low[i] = Math.min(low[i], d[o] + d[o + 1] + d[o + 2]) } }
  return { k, gw, gh, n, solid, low, px }
}
type Grid = ReturnType<typeof grid>

/** Tepi lengan di depan badan: dua garis gelap yang menyambung di kiri dan kanan sumbu lengan. null kalau gambarnya tidak punya garis tepi yang jelas. */
function sleeve(g: Grid, line: Pt[], base: number, wide = 2.4): { at: Pt[]; nx: number[]; ny: number[]; lo: number[]; hi: number[]; bend: number } | null {
  const at: Pt[] = []; let bend = 0
  for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i], L = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y))); if (i > 1 && !bend) bend = at.length; for (let t = 0; t < L; t++) at.push({ x: a.x + ((b.x - a.x) * t) / L, y: a.y + ((b.y - a.y) * t) / L }) }
  const m = at.length, R = Math.round(base * 2), nx: number[] = [], ny: number[] = []; if (m < 12) return null
  for (let s = 0; s < m; s++) { const a = at[Math.max(0, s - R)], b = at[Math.min(m - 1, s + R)], L = Math.hypot(b.x - a.x, b.y - a.y) || 1; nx.push(-(b.y - a.y) / L); ny.push((b.x - a.x) / L) }
  const read = (s: number, d: number) => { const x = Math.round(at[s].x + nx[s] * d), y = Math.round(at[s].y + ny[s] * d); return x < 0 || y < 0 || x >= g.gw || y >= g.gh || !g.solid[y * g.gw + x] ? -1 : g.low[y * g.gw + x] }
  const D0 = Math.max(2, Math.round(base * 0.45)), D1 = Math.round(base * wide), K = D1 - D0 + 1
  const side = (sg: number) => {
    let prev = new Float32Array(K); const back: Int8Array[] = [], pt: Float32Array[] = []
    for (let s = 0; s < m; s++) {
      const now = new Float32Array(K), from = new Int8Array(K), own = new Float32Array(K)
      for (let c = 0; c < K; c++) {
        const d = c + D0, v = read(s, d * sg)
        if (v < 0) own[c] = read(s, (d - 1) * sg) >= 0 ? 1 : -0.6 // tepi siluet sama sahnya dengan garis
        else { const a = read(s, (d - 3) * sg), b = read(s, (d + 3) * sg); own[c] = Math.max(0, Math.min(1, ((a < 0 ? v : a) + (b < 0 ? v : b) - 2 * v) / 170)) }
        let best = -1e9; for (const e of [0, -1, 1]) { const q = c + e; if (q < 0 || q >= K) continue; const w = prev[q] - Math.abs(e) * 0.12; if (w > best) { best = w; from[c] = e } }
        now[c] = best + own[c] - (0.04 * d) / base
      }
      back.push(from); pt.push(own); prev = now
    }
    let c = 0; for (let i = 1; i < K; i++) if (prev[i] > prev[c]) c = i
    const out = new Array<number>(m); let sum = 0; for (let s = m - 1; s >= 0; s--) { out[s] = c + D0; sum += pt[s][c]; c += back[s][c] }
    return { out, score: sum / m }
  }
  const a = side(-1), b = side(1); const calm = (w: number[]) => { const top = [...w].sort((p, q) => p - q)[w.length >> 1] * 1.4, v = w.map((x) => Math.min(x, top)); return v.map((_, i) => { let t = 0, c = 0; for (let e = -3; e <= 3; e++) if (v[i + e] !== undefined) { t += v[i + e]; c++ } return t / c }) } // pangkal lengan tidak ikut melebar ke motif kain
  return a.score > 0.42 && b.score > 0.42 ? { at, nx, ny, lo: calm(a.out), hi: calm(b.out), bend } : null
}

/** Dari samping: telapak dicari lewat warna kulit wajah, lalu siku dan bahu digeser ke tengah lengan bajunya. */
function sideArm(img: Img, J: Record<Joint, Pt>, H: number) {
  const g = grid(img), { k, gw, gh, solid, px } = g, d = img.data, face: number[][] = [[], [], []]
  for (let y = Math.round((J.headTop.y + H * 0.07) / k); y < J.neck.y / k; y++) for (let x = 0; x < gw; x++) { const i = y * gw + x, p = px(i); if (solid[i] && d[p] + d[p + 1] + d[p + 2] > 330) for (let c = 0; c < 3; c++) face[c].push(d[p + c]) }
  if (face[0].length < 60) return
  const skin = face.map((a) => a.sort((p, q) => p - q)[a.length >> 1]), is = (i: number) => solid[i] && [0, 1, 2].every((c) => Math.abs(d[px(i) + c] - skin[c]) < 38)
  const y0 = Math.round((J.shoulderR.y + H * 0.03) / k), y1 = Math.min(gh, Math.round((J.hip.y + H * 0.16) / k)), seen = new Uint8Array(gw * gh); let hand: number[] = []
  for (let s = y0 * gw; s < y1 * gw; s++) { if (seen[s] || !is(s)) continue; const list = [s]; seen[s] = 1; for (let c = 0; c < list.length; c++) { const i = list[c], x = i % gw; for (const m of [x > 0 ? i - 1 : -1, x < gw - 1 ? i + 1 : -1, i - gw, i + gw]) if (m >= y0 * gw && m < y1 * gw && !seen[m] && is(m)) { seen[m] = 1; list.push(m) } } if (list.length > hand.length) hand = list }
  const U = H / k, ys = hand.map((i) => (i / gw) | 0), a = Math.min(...ys), b = Math.max(...ys); if (hand.length < U * U * 0.0004 || b < J.hip.y / k - U * 0.04) return
  const mid = (lo: number, hi: number) => { const xs = hand.filter((i) => { const y = (i / gw) | 0; return y >= lo && y <= hi }).map((i) => i % gw); return ((Math.min(...xs) + Math.max(...xs)) / 2) }
  const bare = b - a > U * 0.15, wy = bare ? Math.round(b - U * 0.085) : a // lengan pendek: kulitnya menyambung sampai lengan bawah
  const wr: Pt = { x: mid(wy, wy + U * 0.012), y: wy }, tip: Pt = { x: mid(b - U * 0.015, b), y: b }, sh: Pt = { x: J.shoulderR.x / k, y: J.shoulderR.y / k }, from = { x: (sh.x + wr.x) / 2 * 0.4 + sh.x * 0.6, y: sh.y + U * 0.03 }
  const v = sleeve(g, [from, wr], U * 0.026, 2.8), c = (t: number): Pt => { const s = Math.round(t * (v!.at.length - 1)), o = (v!.hi[s] - v!.lo[s]) / 2; return { x: v!.at[s].x + v!.nx[s] * o, y: v!.at[s].y + v!.ny[s] * o } }
  const ey = Math.round(sh.y + (wy - sh.y) * 0.5), top = v ? c(0.12) : from, el = bare && a < ey - 1 ? { x: mid(ey - 1, ey + 1), y: ey } : v ? c(0.46) : { x: sh.x + (wr.x - sh.x) * 0.5, y: sh.y + (wr.y - sh.y) * 0.5 }
  for (const s of ['R', 'L'] as const) { const up = (p: Pt): Pt => ({ x: p.x * k, y: p.y * k }); J[`shoulder${s}`] = up({ x: top.x, y: sh.y + U * 0.012 }); J[`elbow${s}`] = up(el); J[`wrist${s}`] = up(wr); J[`handTip${s}`] = up(tip) }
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

  const T = idx.get('torso')!; for (let i = 0; i < Math.floor(neck.y) * gw; i++) if (label[i] === T) label[i] = idx.get('head')! // dagu ikut kepala
  if (!o.armsOver) for (const s of sides) { // di bawah ketiak, semua yang di luar celah adalah lengan
    const A = idx.get(`arm${s}`)!, near = (x: number, y: number) => { let b = A, m = 1e9; for (const q of ['arm', 'fore', 'hand'] as const) { const v = segD({ x, y }, j(PIVOT[`${q}${s}`]), j(TIP[`${q}${s}`])); if (v < m) { m = v; b = idx.get(`${q}${s}`)! } } return b }
    const S = j(`shoulder${s}`), dir = Math.sign(S.x - (neck.x + hip.x) / 2) || 1, gap: number[] = [], end = Math.min(gh - 1, Math.round(hip.y)); let pit = -1
    for (let y = Math.round(S.y); y <= end; y++) { gap[y] = -1; let x = Math.round(neck.x + ((hip.x - neck.x) * (y - neck.y)) / Math.max(1, hip.y - neck.y)); while (x >= 0 && x < gw && solid[y * gw + x]) x += dir; let e = x; while (e >= 0 && e < gw && !solid[y * gw + e]) e += dir; if (e >= 0 && e < gw && label[y * gw + e] >= A && label[y * gw + e] <= A + 2) { gap[y] = x; if (pit < 0) pit = y } }
    if (pit < 0) continue
    let out = Math.round(S.x); while (out >= 0 && out < gw && solid[Math.round(S.y) * gw + out]) out += dir
    for (let y = Math.round(S.y); y <= end; y++) { const line = y < pit ? out + ((gap[pit] - out) * (y - S.y)) / Math.max(1, pit - S.y) : gap[y]; if (y >= pit && line < 0) continue; for (let x = 0; x < gw; x++) { const i = y * gw + x, far = (x - line) * dir; if (!label[i]) continue; if (far >= 0 && label[i] === T) label[i] = near(x, y); else if (far < 0 && label[i] >= A && label[i] <= A + 2) label[i] = T } }
  }
  const masks = new Map<Bone, Uint8Array>(bones.map((b) => [b, new Uint8Array(n)]))
  for (let i = 0; i < n; i++) if (label[i]) masks.get(bones[label[i] - 1])![i] = 1

  let fill: Img | null = null
  if (o.armsOver) { // lengan menempel di depan badan: ambil lengannya, lalu tambal badan di baliknya
    const cover = armRegion(img, k, gw, gh, solid, arms.map((b) => ({ a: j(PIVOT[b]), b: j(TIP[b]), r: base * (b.startsWith('arm') ? 1.2 : b.startsWith('hand') ? 1.3 : 0.95) })))
    for (let i = 0; i < n; i++) if (cover[i]) masks.get(arms[cover[i] - 1])![i] = 1
    const wide = cover.slice(); for (let z = 0; z < 2; z++) { const add: number[] = []; for (let i = 0; i < n; i++) if (!wide[i] && solid[i] && edge[i] > 2.5 && (wide[i - 1] || wide[i + 1] || wide[i - gw] || wide[i + gw])) add.push(i); for (const i of add) wide[i] = 1 }
    for (let z = 0; z < 3; z++) { const add: number[] = []; for (let i = 0; i < n; i++) if (!wide[i] && solid[i] && edge[i] > 4) { const x = i % gw, p = (Math.min(img.height - 1, Math.round((((i / gw) | 0) + 0.5) * k)) * img.width + Math.min(img.width - 1, Math.round((x + 0.5) * k))) * 4; if (img.data[p] + img.data[p + 1] + img.data[p + 2] < 330 && (wide[i - 1] || wide[i + 1] || wide[i - gw] || wide[i + gw])) add.push(i) } for (const i of add) wide[i] = 1 } // hapus juga sisa garis tepi lengan di badan
    fill = patchBody(img, k, gw, gh, wide, solid, label, idx.get('torso')!)
    // Piksel lengan yang menjorok keluar badan tidak ikut jadi badan. Tepi badan diambil dari baris yang tepinya terlihat, baris di antaranya disambung lurus
    const rim = [1, -1].map((dir) => { const e = new Float32Array(gh).fill(-1); let last = -1; for (let y = 0; y < gh; y++) { let x = dir > 0 ? 0 : gw - 1; while (x >= 0 && x < gw && !solid[y * gw + x]) x += dir; if (x < 0 || x >= gw || cover[y * gw + x]) continue; e[y] = x; for (let z = last + 1; z < y; z++) e[z] = last < 0 ? x : e[last] + ((x - e[last]) * (z - last)) / (y - last); last = y } for (let z = last + 1; z < gh; z++) e[z] = last < 0 ? (dir > 0 ? 0 : gw) : e[last]; return e })
    for (let i = 0; i < n; i++) { const x = i % gw, y = (i / gw) | 0; if (cover[i] && (x < rim[0][y] - 1.5 || x > rim[1][y] + 1.5)) for (const m of bones) if (!armSet.has(idx.get(m)!)) masks.get(m)![i] = 0 }
  }
  // Tumpang tindih bulat di tiap sendi, supaya tidak ada celah saat ditekuk
  const joinAt = (child: Bone, parent: Bone, r: number, rp = r) => {
    const p = j(PIVOT[child]), C = masks.get(child)!, P = masks.get(parent)!, add: [Uint8Array, number][] = []
    for (let y = Math.max(0, Math.floor(p.y - r)); y <= Math.min(gh - 1, p.y + r); y++) for (let x = Math.max(0, Math.floor(p.x - r)); x <= Math.min(gw - 1, p.x + r); x++) { const i = y * gw + x; const d = Math.hypot(x - p.x, y - p.y); if (d > r) continue; if (P[i] && !C[i]) add.push([C, i]); else if (C[i] && !P[i] && d <= rp) add.push([P, i]) }
    for (const [m, i] of add) m[i] = 1
  }
  for (const s of sides) {
    const girth = (n: Joint, bone: Bone) => { // setengah lebar lengan di sendi, diukur tegak lurus tulangnya
      const p = j(n), a = j(PIVOT[bone]), b = j(TIP[bone]), L = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = -(b.y - a.y) / L, uy = (b.x - a.x) / L, on = (t: number) => { const i = Math.round(p.y + uy * t) * gw + Math.round(p.x + ux * t); return arms.some((q) => masks.get(q)![i]) }
      let l = 0, r = 0; while (l < base * 2 && on(-l - 1)) l++; while (r < base * 2 && on(r + 1)) r++; return Math.min(base * 1.8, Math.max(base * 0.8, Math.max(l, r) * 1.05)) }
    const el = o.armsOver ? girth(`elbow${s}`, `arm${s}`) : Math.min(thickAt(j(`elbow${s}`)) || base, base * 2) + 1, kn = Math.min(thickAt(j(`knee${s}`)) || base * 1.4, gh * 0.09), wr = o.armsOver ? girth(`wrist${s}`, `fore${s}`) * 0.9 : Math.min(thickAt(j(`wrist${s}`)) || base, el * 1.2)
    if (!o.armsOver) { // pangkal lengan ikut membawa kain bahu selebar lengannya, jadi tetap utuh waktu tangan diangkat
      const a = j(`shoulder${s}`), b = j(`elbow${s}`), sh = Math.min(thickAt(a) || el, el * 1.8), w = Math.max(sh * 0.8, Math.min(el * 1.6, thickAt(mix(a, b, 0.8)) * 1.12)), A = masks.get(`arm${s}`)!, B = masks.get('torso')!
      joinAt(`arm${s}`, 'torso', sh, sh * 0.6)
      for (let i = 0; i < n; i++) if (B[i] && !A[i] && segD({ x: i % gw, y: (i / gw) | 0 }, a, mix(a, b, 0.8)) <= w) A[i] = 1
    } joinAt(`fore${s}`, `arm${s}`, el); joinAt(`hand${s}`, `fore${s}`, wr)
    joinAt(`leg${s}`, 'hip', kn * 1.15); joinAt(`leg${s}`, 'torso', kn * 0.9); joinAt(`shin${s}`, `leg${s}`, kn); joinAt(`foot${s}`, `shin${s}`, Math.min(thickAt(j(`ankle${s}`)) || kn * 0.7, kn))
  }
  joinAt('head', 'torso', Math.min(thickAt(neck) || base * 1.5, gh * 0.06)); joinAt('torso', 'hip', gh * 0.035)
  return { gw, gh, k, masks, fill }
}

/** Lengan di depan badan. Kalau gambarnya punya garis tepi gelap, ikuti garis itu; kalau tidak, pakai tebal perkiraan. Hasil: nomor tulang + 1. */
function armRegion(img: Img, k: number, gw: number, gh: number, solid: Uint8Array, segs: { a: Pt; b: Pt; r: number }[]): Uint8Array {
  const n = gw * gh, out = new Uint8Array(n), ink = new Uint8Array(n), q: number[] = []
  const at = (x: number, y: number) => { let best = 0, bd = 1e9; segs.forEach(({ a, b, r }, i) => { const vx = b.x - a.x, vy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / (vx * vx + vy * vy || 1))), d = Math.hypot(x - a.x - vx * t, y - a.y - vy * t) / r; if (d < bd) { bd = d; best = i + 1 } }); return [best, bd] as const }
  const g = grid(img), tone: number[] = []; for (let i = 0; i < n; i++) if (g.solid[i]) tone.push(g.low[i]); tone.sort((a, b) => a - b)
  const dusk = tone.filter((v) => v < 170).length > tone.length * 0.45, limit = dusk ? Math.min(170, Math.max(70, tone[Math.floor(tone.length * 0.03)] + 55)) : 170 // baju gelap: garis tepinya harus lebih gelap dari kainnya
  for (let i = 0; i < n; i++) if (g.low[i] < limit) ink[i] = 1
  const near = Array.from({ length: n }, (_, i) => (solid[i] ? at(i % gw, (i / gw) | 0) : ([0, 9] as const)))
  const dark = (i: number) => { const p = (Math.min(img.height - 1, Math.round((((i / gw) | 0) + 0.5) * k)) * img.width + Math.min(img.width - 1, Math.round(((i % gw) + 0.5) * k))) * 4; return img.data[p] + img.data[p + 1] + img.data[p + 2] < (dusk ? limit + 30 : 300) }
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
  const strips = new Set<number>(), fixed = new Uint8Array(n)
  for (let z = 0; z + 2 < segs.length; z += 3) {
    const v = sleeve(g, [segs[z].a, segs[z + 1].a, segs[z + 1].b], segs[z + 1].r / 0.95); if (!v) continue; strips.add(z / 3)
    const put = (x: number, y: number, b: number) => { const a = Math.round(x), c = Math.round(y); if (a >= 0 && c >= 0 && a < gw && c < gh && solid[c * gw + a]) fixed[c * gw + a] = b }
    v.at.forEach((p, s) => { for (let d = -v.lo[s] - 1; d <= v.hi[s] + 1; d += 0.5) for (const e of [0, 0.5]) put(p.x + v.nx[s] * d + v.ny[s] * e, p.y + v.ny[s] * d - v.nx[s] * e, s < v.bend ? z + 1 : z + 2) })
    const r = (v.lo[0] + v.hi[0]) / 2, o = (v.hi[0] - v.lo[0]) / 2, c = { x: v.at[0].x + v.nx[0] * o, y: v.at[0].y + v.ny[0] * o } // pangkal lengan membulat
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r && (x * -v.ny[0] + y * v.nx[0]) * ((segs[z].b.x - segs[z].a.x) * -v.ny[0] + (segs[z].b.y - segs[z].a.y) * v.nx[0]) <= 0) put(c.x + x, c.y + y, z + 1)
  }
  const strip = (bone: number) => bone % 3 !== 0 && strips.has(Math.floor((bone - 1) / 3))
  let h = 0
  // Lengan bawah boleh merambat ke telapak dan ke kulit di bawah lengan baju; lengan atas tetap di areanya sendiri
  const flood = () => { for (; h < q.length; h++) { const i = q[h], from = near[i][0]; for (const m of nb(i)) if (m >= 0 && !out[m] && !ink[m] && near[m][1] < 2.3 && (near[m][0] === from || ((from - 1) % 3 !== 0 && Math.floor((near[m][0] - 1) / 3) === Math.floor((from - 1) / 3)))) { out[m] = 1; q.push(m) } } }
  const share = (bone: number, lo: number, hi: number) => { let a = 0, t = 0; for (let i = 0; i < n; i++) if (near[i][0] === bone && near[i][1] >= lo && near[i][1] < hi) { t++; if (out[i]) a++ } return a / Math.max(1, t) }
  segs.forEach((_, i) => { if (i % 3 !== 2 && !strip(i + 1)) seed(i + 1) }); flood()
  segs.forEach((_, i) => { if (i % 3 === 2 && share(i + 1, 0, 0.8) < 0.2) seed(i + 1) }); flood() // telapak biasanya sudah terjangkau dari lengan bawah
  // Telapak yang garis tepinya bocor ke celana: kenali dari warnanya
  const tint = (bone: number) => {
    const core: number[][] = [[], [], []], d = img.data; for (let i = 0; i < n; i++) if (near[i][0] === bone && near[i][1] < 0.5 && g.low[i] >= limit) for (let c = 0; c < 3; c++) core[c].push(d[g.px(i) + c]); if (core[0].length < 6) return false
    const c = core.map((a) => a.sort((p, q) => p - q)[a.length >> 1]), is = (i: number) => solid[i] && near[i][1] < 2.6 && Math.floor((near[i][0] - 1) / 3) === Math.floor((bone - 1) / 3) && !fixed[i] && [0, 1, 2].every((z) => Math.abs(d[g.px(i) + z] - c[z]) < 42)
    let best: number[] = []; const seen = new Uint8Array(n)
    for (let s = 0; s < n; s++) { if (seen[s] || !is(s)) continue; const list = [s]; seen[s] = 1; for (let z = 0; z < list.length; z++) for (const m of nb(list[z])) if (m >= 0 && !seen[m] && is(m)) { seen[m] = 1; list.push(m) } if (list.length > best.length) best = list }
    const all = near.reduce((t, v) => t + (v[0] === bone && v[1] < 0.8 ? 1 : 0), 0); if (best.length < all * 0.3 || best.length > all * 4) return false
    for (let i = 0; i < n; i++) if (near[i][0] === bone) out[i] = 0
    for (const i of best) out[i] = bone
    for (let z = 0; z < 3; z++) { const add: number[] = []; for (let i = 0; i < n; i++) if (!out[i] && solid[i] && !fixed[i] && (g.low[i] < limit + 20 || (z < 1 && g.low[i] > limit + 130)) && [-gw - 1, -gw, -gw + 1, -1, 1, gw - 1, gw, gw + 1].filter((m) => out[i + m] === bone).length > 2) add.push(i); for (const i of add) out[i] = bone }
    return true
  }
  const known = new Set<number>(); segs.forEach((_, i) => { if (i % 3 === 2 && (share(i + 1, 1.7, 2.3) > 0.3 || share(i + 1, 0, 0.8) < 0.15) && tint(i + 1)) known.add(i + 1) })
  segs.forEach((_, i) => { if (!known.has(i + 1) && !strip(i + 1) && share(i + 1, 1.7, 2.3) > 0.3 || !known.has(i + 1) && !strip(i + 1) && share(i + 1, 0, 0.8) < 0.15) for (let m = 0; m < n; m++) if (near[m][0] === i + 1) out[m] = near[m][1] <= 1 ? 1 : 0 }) // tanpa garis tepi: pakai tebal perkiraan
  for (let z = 0; z < 2 + (k < 2 ? 2 : 0); z++) { const add: number[] = []; for (let i = 0; i < n; i++) if (!out[i] && solid[i] && ink[i] && (z === 0 || dark(i))) { const x = i % gw; if ((x > 0 && out[i - 1]) || (x < gw - 1 && out[i + 1]) || out[i - gw] || out[i + gw]) add.push(i) } for (const i of add) out[i] = 1 }
  const grown = (m: Uint8Array, on: number) => { const r = m.slice(); for (let i = 0; i < n; i++) if (m[i] !== on && solid[i]) { const x = i % gw; if ((x > 0 && m[i - 1] === on) || (x < gw - 1 && m[i + 1] === on) || m[i - gw] === on || m[i + gw] === on) r[i] = on } return r }
  let m: Uint8Array = out.map((v) => (v ? 1 : 0)); for (const on of [1, 1, 0, 0, 0, 1]) m = grown(m, on) // motif kain dan garis lipatan sering melubangi lengan
  const open = new Uint8Array(n), st: number[] = []; const seep = (i: number) => { if (!m[i] && !open[i]) { open[i] = 1; st.push(i) } }
  for (let x = 0; x < gw; x++) { seep(x); seep(n - 1 - x) } for (let y = 0; y < gh; y++) { seep(y * gw); seep(y * gw + gw - 1) }
  while (st.length) for (const j of nb(st.pop()!)) if (j >= 0) seep(j)
  for (let i = 0; i < n; i++) { const b = at(i % gw, (i / gw) | 0)[0]; out[i] = fixed[i] || (solid[i] && !open[i] && near[i][1] < 2.6 && !strip(b) ? b : 0) }
  return out
}

/** Tambal badan di balik lengan dengan warna yang paling sering muncul di ketinggian itu. */
function patchBody(img: Img, k: number, gw: number, gh: number, cover: Uint8Array, solid: Uint8Array, label: Uint8Array, torso: number): Img {
  const out = new Uint8ClampedArray(gw * gh * 4), R = Math.round(gh * 0.11)
  const px = (x: number, y: number) => (Math.min(img.height - 1, Math.round((y + 0.5) * k)) * img.width + Math.min(img.width - 1, Math.round((x + 0.5) * k))) * 4
  // Kain bermotif: pinjam motif dari bagian baju yang terlihat di kiri dan kanan lengan, dicerminkan bolak-balik
  const main = ([a, b, y]: [number, number, number]) => { const c = new Map<number, [number, number]>(); for (let x = a; x <= b; x++) { const p = px(x, y), k = ((img.data[p] >> 4) << 8) | ((img.data[p + 1] >> 4) << 4) | (img.data[p + 2] >> 4), e = c.get(k); if (e) e[0]++; else c.set(k, [1, p]) } return [...c.values()].sort((p, q) => q[0] - p[0])[0][1] } // kain polos: warna terbanyak di sisi itu
  const bare = (y: number, least: number, trim: number): [number, number, number][] => { // potongan baju yang terlihat di baris ini, atau di baris terdekat yang cukup lebar
    for (let d = 0; d < R * 2; d++) for (const b of d ? [y - d, y + d] : [y]) {
      if (b < 0 || b >= gh) continue; const list: [number, number, number][] = []; let s = -1
      for (let x = 0; x <= gw; x++) { const i = b * gw + x, on = x < gw && label[i] === torso && solid[i] && !cover[i]; if (on && s < 0) s = x; if (!on && s >= 0) { if (x - s >= least) list.push([s + trim, x - trim - 1, b]); s = -1 } }
      if (list.length) return list
    }
    return []
  }
  const borrow = (runs: [number, number, number][], x: number, y: number) => { const r = runs.length > 1 && runs[1][0] - x < x - runs[0][1] ? runs[1] : runs[0], L = Math.max(1, r[1] - r[0]), t = Math.abs(x > r[1] ? x - r[1] : r[0] - x) % (L * 2), u = t > L ? L * 2 - t : t; return px(x > r[1] ? r[1] - u : r[0] + u, r[2]) }
  for (let y = 0; y < gh; y++) for (const up of [true, false]) { // badan dan bagian bawahnya dihitung terpisah, supaya warna celana tidak naik ke baju
    const mine = (i: number) => (label[i] === torso) === up
    let any = false; for (let x = 0; x < gw && !any; x++) any = cover[y * gw + x] > 0 && mine(y * gw + x)
    if (!any) continue
    const cnt = new Map<number, { n: number; i: number; k: number }>(); let all = 0
    for (let b = Math.max(0, y - R); b <= Math.min(gh - 1, y + R); b++) for (let x = 2; x < gw - 2; x++) {
      const i = b * gw + x; if (!solid[i] || !mine(i) || cover[i] || cover[i - 2] || cover[i + 2]) continue
      const p = px(x, b), r = img.data[p], g = img.data[p + 1], c = img.data[p + 2]; if (r + g + c < 75) continue // garis tepi
      all += 1
      const d = Math.abs(b - y), key = ((r >> 4) << 8) | ((g >> 4) << 4) | (c >> 4), w = up ? 1 / (1 + d / 14) : 1 / (1 + d * d / 4), e = cnt.get(key); if (e) { e.n += w; e.k++ } else cnt.set(key, { n: w, i: p, k: 1 })
    }
    const best = [...cnt.values()].sort((a, b) => b.n - a.n)[0]; if (!best) continue
    const many = [...cnt.values()].sort((a, b) => b.k - a.k); let got = 0, kinds = 0; while (got < all * 0.75) got += many[kinds++].k // kain polos cukup sedikit warna
    const plain = kinds <= 6, runs = up ? (plain ? bare(y, 6, 2) : bare(y, 9, 3)) : [], tone = plain ? runs.map(main) : []
    for (let x = 0; x < gw; x++) { const i = y * gw + x; if (cover[i] && mine(i)) { const o = i * 4, s = tone.length ? tone[runs.length > 1 && runs[1][0] - x < x - runs[0][1] ? 1 : 0] : runs.length ? borrow(runs, x, y) : best.i; out[o] = img.data[s]; out[o + 1] = img.data[s + 1]; out[o + 2] = img.data[s + 2]; out[o + 3] = 255 } }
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
