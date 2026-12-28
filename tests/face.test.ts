import { describe, expect, it } from 'vitest'
import type { Character, FaceArt, FaceSet, MouthSlot } from '../src/shared/types'
import { clearPockets, cutFigure, guessJoints, removeBackground, turnaround, type Fig, type Img } from '../src/renderer/core/autocut'
import { pickArt, planArt } from '../src/renderer/core/artface'
import { emoLabel, emotionParams, EMOTIONS, EYE_SETS, expressions, MOUTH_SETS } from '../src/renderer/core/eval'
import { closeEyes, healSkin, listItems, readHead, takeItem } from '../src/renderer/core/faceart'
import { buildSet, refHead } from '../src/renderer/core/faceimport'

type RGB = [number, number, number]
const INK: RGB = [18, 14, 12], SKIN: RGB = [240, 190, 150], HAIR: RGB = [58, 40, 34], SHIRT: RGB = [60, 110, 170], PANTS: RGB = [70, 62, 60]
/** Kanvas kecil buatan sendiri: elips dan batang bergaris tepi di latar putih. */
function paper(W: number, H: number) {
  const d = new Uint8ClampedArray(W * H * 4).fill(255), im: Img = { data: d, width: W, height: H }
  const each = (x0: number, y0: number, x1: number, y1: number, f: (x: number, y: number) => RGB | null) => { for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(H - 1, y1); y++) for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(W - 1, x1); x++) { const c = f(x, y); if (c) d.set(c, (y * W + x) * 4) } }
  const oval = (cx: number, cy: number, rx: number, ry: number, c: RGB, line = 0) => each(cx - rx, cy - ry, cx + rx, cy + ry, (x, y) => { const v = Math.hypot((x - cx) / rx, (y - cy) / ry); return v > 1 ? null : line && Math.hypot((x - cx) / (rx - line), (y - cy) / (ry - line)) > 1 ? INK : c })
  const bar = (ax: number, ay: number, bx: number, by: number, r: number, c: RGB, line = 0) => each(Math.min(ax, bx) - r, Math.min(ay, by) - r, Math.max(ax, bx) + r, Math.max(ay, by) + r, (x, y) => { const vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1))), v = Math.hypot(x - ax - vx * t, y - ay - vy * t); return v > r ? null : v > r - line ? INK : c })
  return { im, oval, bar }
}
type Look = { mouth: 'garis' | 'buka'; brow?: number }
/** Kepala dan bahu dari depan. cx, cy = tengah wajah; s = skala. */
function bust(p: ReturnType<typeof paper>, cx: number, cy: number, s: number, look: Look) {
  const X = (v: number) => cx + v * s, Y = (v: number) => cy + v * s
  p.bar(X(-34), Y(82), X(34), Y(82), 20 * s, SHIRT, 2 * s); p.bar(X(0), Y(40), X(0), Y(62), 13 * s, SKIN, 2 * s)
  p.oval(X(0), Y(-14), 46 * s, 50 * s, HAIR, 2 * s); p.oval(X(0), Y(6), 38 * s, 46 * s, SKIN, 2 * s); p.bar(X(-26), Y(-34), X(26), Y(-34), 9 * s, HAIR)
  for (const g of [-1, 1]) { p.oval(X(g * 15), Y(2), 8 * s, 5.5 * s, [255, 255, 255], 1.6 * s); p.oval(X(g * 15), Y(2), 3 * s, 3.6 * s, INK); const b = look.brow ?? 0; p.bar(X(g * 8), Y(-12 + b), X(g * 23), Y(-12 - b), 1.7 * s, HAIR) }
  if (look.mouth === 'buka') { p.oval(X(0), Y(31), 10 * s, 6.5 * s, [150, 40, 40], 1.8 * s) } else p.bar(X(-8), Y(30), X(8), Y(30), 1.2 * s, INK)
}
const at = (im: Img, x: number, y: number) => { const i = (Math.round(y) * im.width + Math.round(x)) * 4; return [...im.data.slice(i, i + 4)] }
const near = (a: number[], b: RGB, tol = 30) => [0, 1, 2].every((c) => Math.abs(a[c] - b[c]) <= tol)

describe('pilihan ekspresi', () => {
  it('mata dan mulut bisa diganti sendiri tanpa mengubah emosi', () => {
    const base = emotionParams('marah', 1), eyes = emotionParams('marah', 1, 'mata-senyum'), mouth = emotionParams('marah', 1, undefined, 'melet')
    expect(eyes).not.toEqual(base); expect(mouth).not.toEqual(base); expect(mouth.tongue).toBeGreaterThan(0); expect(mouth.wl).toBe(base.wl); expect(eyes.tongue).toBe(base.tongue)
    expect(Object.keys(EMOTIONS).length).toBeGreaterThanOrEqual(18); expect(Object.keys(EYE_SETS).length).toBeGreaterThanOrEqual(8); expect(Object.keys(MOUTH_SETS).length).toBeGreaterThanOrEqual(11)
    for (const n of [...Object.keys(EMOTIONS), 'nama-yang-tidak-ada']) for (const v of Object.values(emotionParams(n, 1))) expect(Number.isFinite(v)).toBe(true)
  })
  const art = (name: string, use: FaceArt['use'] = 'penuh'): FaceArt => ({ id: name, name, use, assetId: 'g-' + name, x: 0, y: 0, w: 100, h: 120, eyes: { x: 20, y: 40, w: 60, h: 15 }, mouth: { x: 35, y: 80, w: 30, h: 15 } })
  const set: FaceSet = { on: true, base: 'netral', arts: [art('netral'), art('tertawa'), art('berpikir', 'mata'), art('mulut-a', 'mulut'), art('gaya-sendiri')], say: { A: 'mulut-a' } as Partial<Record<MouthSlot, string>>, pad: 1 }
  it('memilih gambar yang tepat untuk emosi, kedip, dan bicara', () => {
    const plan = (o: object) => { const p = planArt(set, { v: 'X', blink: 0, ...o }); return [p.base.name, p.eyes.name, p.mouth.name, p.shut] }
    expect(plan({ emo: 'tertawa' })).toEqual(['tertawa', 'tertawa', 'tertawa', false]); expect(plan({ emo: 'tertawa', v: 'D' })).toEqual(['tertawa', 'tertawa', 'mulut-a', false])
    expect(plan({ emo: 'berpikir' })).toEqual(['netral', 'berpikir', 'netral', false]); expect(plan({ emo: 'netral', eyes: 'tertawa' })).toEqual(['netral', 'tertawa', 'netral', false])
    expect(plan({ emo: 'netral', blink: 1 })[3]).toBe(true); expect(plan({ emo: 'netral', eyes: 'tutup' })[3]).toBe(true)
    expect(pickArt(set, 'senang').name).toBe('tertawa'); expect(pickArt(set, 'entah').name).toBe('netral') // tidak ada di lembar: yang mirip, lalu netral
  })
  it('daftar ekspresi mengikuti gambar milik tokoh', () => {
    const c = { id: 'c', name: 'Raka', views: { front: { face: { art: set } } } } as unknown as Character
    expect(expressions(c)).toEqual(['netral', 'tertawa', 'berpikir', 'gaya-sendiri']); expect(expressions()).toContain('marah'); expect(emoLabel('mulut-a')).toBe('Mulut A'); expect(emoLabel('gaya-sendiri')).toMatch(/^Gaya/)
  })
})

describe('membaca wajah dari gambar', () => {
  const p = paper(220, 260); bust(p, 110, 110, 1.4, { mouth: 'buka' }); const im = removeBackground(p.im, 24), H = readHead(im)
  it('menemukan dua mata, alis, dan mulut di tempatnya', () => {
    const f = H.f; expect(near(f.skin, SKIN, 12)).toBe(true); expect(f.eyes.length).toBe(2); expect(f.open).toBe(true)
    for (const [i, x] of [[0, 110 - 21], [1, 110 + 21]]) { const e = [...f.eyes].sort((a, b) => a.cx - b.cx)[i]; expect(Math.abs(e.cx - x)).toBeLessThan(5); expect(Math.abs(e.cy - 113)).toBeLessThan(5) }
    expect(f.brows.length).toBe(2); for (const b of f.brows) expect(b.cy).toBeLessThan(100); expect(Math.abs(f.mouth!.cx - 110)).toBeLessThan(5); expect(Math.abs(f.mouth!.cy - 153)).toBeLessThan(6)
  })
  it('menghapus mata dan mulut asli tanpa menyentuh rambut, dan membuat mata terpejam', () => {
    const clean = healSkin(im, [...H.f.eyes, ...H.f.brows, H.f.mouth!], H.f.skin); for (const [x, y] of [[89, 113], [131, 113], [110, 153], [89, 93]]) expect(near(at(clean, x, y), SKIN, 24)).toBe(true)
    expect(at(clean, 110, 45)).toEqual(at(im, 110, 45)); const shut = closeEyes(im, H.f)!; expect(shut).toBeTruthy(); let white = 0; for (let y = 106; y < 121; y++) for (let x = 78; x < 142; x++) { const c = at(shut, x, y); if (c[3] > 100 && Math.min(c[0], c[1], c[2]) > 235) white++ } expect(white).toBe(0)
  })
})

describe('import lembar ekspresi', () => {
  const p = paper(1000, 620), body = (cx: number) => { p.bar(cx - 46, 240, cx - 100, 395, 13, SHIRT, 2); p.bar(cx + 46, 240, cx + 100, 395, 13, SHIRT, 2); for (const g of [-1, 1]) p.bar(cx + g * 18, 390, cx + g * 24, 575, 15, PANTS, 2); p.bar(cx, 235, cx, 370, 44, SHIRT, 2); bust(p, cx, 110, 1, { mouth: 'garis' }) }
  body(150); const looks: Look[] = [{ mouth: 'garis' }, { mouth: 'buka' }, { mouth: 'garis', brow: 5 }]; looks.forEach((l, i) => bust(p, 420 + i * 230, 150, 1.7, l))
  p.oval(900, 420, 60, 70, SKIN, 2); p.oval(900, 440, 16, 10, [150, 40, 40], 2); for (let y = 340; y < 410; y++) for (let x = 830; x < 970; x++) p.im.data.set([255, 255, 255, 255], (y * 1000 + x) * 4) // kartu mulut: dipotong lurus di atas, dagu melengkung di bawah
  const im = removeBackground(p.im, 24), { items, label } = listItems(im), of = (k: string) => items.filter((i) => i.kind === k)
  it('memisahkan badan dan kepala', () => { expect(of('badan').length).toBe(1); expect(of('kepala').length).toBe(3); expect(of('mulut').length).toBe(1); expect(new Set(of('kepala').map((i) => i.row)).size).toBe(1) })
  it('menyamakan ukuran dan letak semua kepala dengan badannya', () => {
    const fig = takeItem(im, label, of('badan')[0]), J = guessJoints(fig, 'front'), cut = cutFigure(fig, J, { thick: 1, armsOver: false, oneSide: false }), m = cut.masks.get('head')!
    const ref = refHead(fig, J, (x, y) => m[Math.min(cut.gh - 1, Math.floor(y / cut.k)) * cut.gw + Math.min(cut.gw - 1, Math.floor(x / cut.k))] * 255), names = ['netral', 'senang', 'marah']
    const r = buildSet(ref, of('kepala').sort((a, b) => a.x - b.x).map((i, n) => ({ img: takeItem(im, label, i), name: names[n], kind: 'kepala' as const })), 'front'), real = ref.head.f.eyes.map((e) => e.cx).sort((a, b) => a - b)
    expect(r.cuts.map((c) => c.name)).toEqual(names); expect(r.cuts[r.base].name).toBe('netral')
    for (const c of r.cuts) { expect(c.use).toBe('penuh'); expect(c.blink).toBeTruthy(); expect(Math.abs(c.eyes!.x + c.eyes!.w / 2 - (real[0] + real[1]) / 2)).toBeLessThan(4); expect(Math.abs(c.eyes!.y + c.eyes!.h / 2 - ref.head.f.eyes[0].cy)).toBeLessThan(9); expect(c.mouth!.y).toBeGreaterThan(c.eyes!.y + c.eyes!.h) }
  })
  it('deret empat sudut dikenali, pose lain tidak ikut', () => {
    const f = (x: number, y: number, h: number): Fig => ({ x, y, w: h * 0.3, h, area: h * h * 0.1, ids: [1] }), row = [0, 1, 2, 3].map((i) => f(i * 200, 10, 430)); expect(turnaround([...row, f(100, 600, 200), f(300, 600, 200)]).length).toBe(4)
  })
})

describe('memotong baju gelap bermotif', () => {
  // Tampak samping: lengan di belakang tengah badan, kain gelap, garis tepi lebih gelap lagi
  const W = 200, H = 520, p = paper(W, H), CLOTH: RGB = [74, 48, 34]
  p.bar(100, 300, 100, 480, 26, PANTS, 2); p.bar(100, 480, 118, 484, 16, INK); p.bar(100, 140, 100, 268, 34, CLOTH, 2); p.bar(104, 88, 104, 112, 12, SKIN, 2); p.oval(100, 50, 34, 40, HAIR, 2); p.oval(110, 58, 24, 32, SKIN, 2)
  for (let y = 120; y < 290; y += 17) for (let x = 72; x < 130; x += 13) p.oval(x + (y % 2) * 5, y, 3.5, 2.5, [190, 120, 60])
  p.bar(86, 142, 84, 262, 15, CLOTH, 2); for (let y = 140; y < 262; y += 19) p.oval(80 + (y % 3) * 4, y, 3, 3, [190, 120, 60]); p.bar(85, 278, 86, 298, 10, SKIN, 2)
  const im = removeBackground(p.im, 24), J = guessJoints(im, 'side'), r = cutFigure(im, J, { thick: 1, armsOver: true, oneSide: true }), has = (b: 'armR' | 'foreR' | 'handR' | 'torso', x: number, y: number) => r.masks.get(b)![Math.floor(y / r.k) * r.gw + Math.floor(x / r.k)]
  it('sisa latar di sela jari hilang, putih di tempat lain dan kilau kulit tetap', () => {
    const c: Img = { ...im, data: im.data.slice() }, box = (x0: number, y0: number, w: number, h: number, v: RGB) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) c.data.set([...v, 255], (y * W + x) * 4) }
    box(82, 292, 7, 9, INK); box(84, 294, 3, 5, [252, 250, 246]); box(80, 284, 3, 4, [252, 224, 196]); box(100, 200, 3, 5, [255, 255, 255]); box(112, 58, 3, 5, [255, 255, 255])
    expect(clearPockets(c, J, [255, 255, 255])).toBe(15); expect(at(c, 85, 296)[3]).toBe(0); for (const [x, y] of [[81, 286], [101, 202], [113, 60]]) expect(at(c, x, y)[3]).toBe(255)
  })
  it('siku dan pergelangan jatuh di lengan, bukan di tengah badan', () => { expect(Math.abs(J.elbowR.x - 85)).toBeLessThan(5); expect(Math.abs(J.wristR.x - 85)).toBeLessThan(7); expect(Math.abs(J.handTipR.y - 307)).toBeLessThan(8) })
  it('lengan utuh sampai garis bajunya, dada tidak ikut, badan di baliknya tidak bolong', () => {
    let arm = 0, chest = 0, hole = 0
    for (let y = 150; y < 250; y++) { for (let x = 74; x < 96; x++) if (has('armR', x, y) || has('foreR', x, y)) arm++; for (let x = 108; x < 130; x++) if (has('armR', x, y) || has('foreR', x, y)) chest++; for (let x = 72; x < 130; x++) if (!has('torso', x, y)) hole++ }
    expect(arm / (100 * 22)).toBeGreaterThan(0.97); expect(chest).toBe(0); expect(hole).toBe(0); expect(has('handR', 86, 292)).toBe(1)
  })
})
