// Menyusun kepala dari gambar ekspresi: kepala utuh, lalu mata atau mulut dari gambar lain kalau perlu.
import type { Area, FaceArt, FaceRig, FaceSet, ID, MouthSlot, Viseme } from '../../shared/types'
import type { Face } from './eval'

export type Pic = CanvasImageSource
const SLOT: Record<Viseme, MouthSlot | null> = { X: null, A: 'tutup', B: 'I', C: 'E', D: 'A', E: 'O', F: 'U', G: 'I', H: 'E' }
/** Kalau ekspresi yang diminta tidak ada di lembar, pakai yang paling mirip. */
const NEAR: Record<string, string[]> = { senang: ['tertawa'], tertawa: ['senang'], sedih: ['menangis', 'malu', 'takut'], menangis: ['sedih'], marah: ['jijik'], takut: ['ngeri', 'kaget', 'sedih'], ngeri: ['takut', 'kaget'], kaget: ['ngeri', 'takut'], curiga: ['berpikir', 'sinis', 'marah'], berpikir: ['curiga', 'bingung'], bingung: ['berpikir', 'curiga'], jijik: ['marah'], malu: ['sedih'], ngantuk: ['malu', 'sedih'], sinis: ['senang', 'curiga'], lega: ['senang'], genit: ['senang'], 'mata-senyum': ['tertawa', 'senang'], melotot: ['kaget', 'ngeri'], berbinar: ['senang'], setengah: ['ngantuk', 'malu'], silang: ['jijik'], senyum: ['netral'], 'senyum-lebar': ['senang', 'tertawa'], menganga: ['kaget'], teriak: ['marah', 'kaget'], gertak: ['jijik', 'marah'], cemberut: ['sedih'] }
export function pickArt(s: FaceSet, name: string | undefined): FaceArt {
  const by = (n: string) => s.arts.find((a) => a.name === n), base = s.arts.find((a) => a.id === s.base) ?? s.arts[0]
  return (name && (by(name) ?? NEAR[name]?.map(by).find(Boolean))) || base
}
/** Gambar tambahan yang dipakai wajah, selain potongan wayang. */
export const faceAssets = (r: FaceRig): ID[] => [...(r.clean ? [r.clean.assetId] : []), ...(r.art ? artAssets(r.art) : [])]
export const useArt = (r: FaceRig): FaceSet | undefined => (r.art?.on && r.art.arts.length ? r.art : undefined)
export const artAssets = (s: FaceSet): ID[] => s.arts.flatMap((a) => (a.blink ? [a.assetId, a.blink.assetId] : [a.assetId]))
/** Batas semua gambar kepala, dalam satuan wayang. */
export function artBox(s: FaceSet): Area {
  const x = Math.min(...s.arts.map((a) => a.x)), y = Math.min(...s.arts.map((a) => a.y))
  return { x, y, w: Math.max(...s.arts.map((a) => a.x + a.w)) - x, h: Math.max(...s.arts.map((a) => a.y + a.h)) - y }
}

/** Kepala yang jauh lebih miring dari netral: matanya tidak bisa dipinjam sendirian tanpa ikut membawa rambut. */
export const tilted = (s: FaceSet, a: FaceArt): boolean => { const b = s.arts.find((q) => q.id === s.base) ?? s.arts[0]; if (!a.eyes || !b.eyes) return false; const [x, y] = apart(b, a); return Math.hypot(x, y) > b.h * 0.05 }
const apart = (b: FaceArt, a: FaceArt): [number, number] => [b.eyes!.x + b.eyes!.w / 2 - a.eyes!.x - a.eyes!.w / 2, b.eyes!.y + b.eyes!.h - a.eyes!.y - a.eyes!.h]

interface Plan { base: FaceArt; eyes: FaceArt; mouth: FaceArt; shut: boolean }
export function planArt(s: FaceSet, f: Pick<Face, 'emo' | 'eyes' | 'mouth' | 'v' | 'blink'>): Plan {
  const main = pickArt(s, f.emo), neutral = s.arts.find((a) => a.id === s.base) ?? s.arts[0], base = main.use === 'penuh' ? main : neutral, slot = SLOT[f.v], say = slot && s.say[slot]
  const eyes = f.eyes && f.eyes !== 'tutup' ? pickArt(s, f.eyes) : main.use === 'mulut' ? base : main
  const mouth = (say && s.arts.find((a) => a.id === say)) || (f.mouth ? pickArt(s, f.mouth) : main.use === 'mata' ? base : main)
  return { base, eyes, mouth, shut: f.eyes === 'tutup' || f.blink > 0.5 }
}
export const artKey = (s: FaceSet, f: Face) => { const p = planArt(s, f); return ['art', p.base.assetId, p.eyes.assetId, p.mouth.assetId, p.shut, s.pad, ...[p.base, p.eyes, p.mouth].flatMap((a) => [a.x, a.y, a.w])].join() }

const union = (a: Area | undefined, b: Area | undefined): Area | null => { if (!a || !b) return a ?? b ?? null; const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y } }
let mask: HTMLCanvasElement | undefined, layer: HTMLCanvasElement | undefined
/** Ganti satu daerah di ctx dengan daerah yang sama dari gambar lain, tepinya dihaluskan. Bagian transparan ikut terganti, jadi garis profil bibir di sudut samping juga berubah. */
function swap(ctx: CanvasRenderingContext2D, r: Area, pad: number, draw: (x: CanvasRenderingContext2D) => void) {
  const t = ctx.getTransform(), k = t.a, x0 = Math.floor((r.x - pad) * k + t.e), y0 = Math.floor((r.y - pad) * k + t.f), w = Math.ceil((r.w + pad * 2) * k) + 2, h = Math.ceil((r.h + pad * 2) * k) + 2; if (w < 3 || h < 3) return
  mask ??= document.createElement('canvas'); layer ??= document.createElement('canvas')
  for (const c of [mask, layer]) { c.width = w; c.height = h }
  const m = mask.getContext('2d')!, l = layer.getContext('2d')!, soft = Math.max(1, pad * k * 0.55)
  m.filter = `blur(${soft / 2}px)`; m.fillStyle = '#000'; m.beginPath(); m.roundRect(soft, soft, w - soft * 2, h - soft * 2, Math.min(w, h) * 0.32); m.fill(); m.filter = 'none'
  l.setTransform(k, 0, 0, k, t.e - x0, t.f - y0); l.imageSmoothingQuality = 'high'; draw(l); l.setTransform(1, 0, 0, 1, 0, 0); l.globalCompositeOperation = 'destination-in'; l.drawImage(mask, 0, 0); l.globalCompositeOperation = 'source-over'
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'destination-out'; ctx.drawImage(mask, x0, y0); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(layer, x0, y0); ctx.restore()
}
/** ctx sudah di koordinat kepala. Mengembalikan false kalau ada gambar yang belum siap. */
export function drawArt(ctx: CanvasRenderingContext2D, s: FaceSet, f: Face, pic: (id: ID) => Pic | null | undefined): boolean {
  const { base, eyes, mouth, shut } = planArt(s, f), H = base.h, pad = H * 0.045 * s.pad
  let ok = true; const put = (x: CanvasRenderingContext2D, a: { assetId: ID } & Area, dx = 0, dy = 0) => { const im = pic(a.assetId); if (im) x.drawImage(im, a.x + dx, a.y + dy, a.w, a.h); else ok = false }
  /** Kepala yang menunduk atau miring: geser gambar sumber mengikuti letak matanya. */
  const shift = (a: FaceArt): [number, number] => { if (!a.eyes || !base.eyes) return [0, 0]; const [dx, dy] = apart(base, a); return Math.hypot(dx, dy) > H * 0.07 ? [dx, dy] : [0, 0] }
  const move = (r: Area | undefined, [x, y]: [number, number]) => r && { ...r, x: r.x + x, y: r.y + y }
  ctx.imageSmoothingQuality = 'high'; put(ctx, base)
  if (eyes !== base) { const d = shift(eyes), r = union(base.eyes, move(eyes.eyes, d)); if (r) swap(ctx, r, pad, (x) => { put(x, eyes, ...d); if (shut && eyes.blink) put(x, eyes.blink, ...d) }) }
  else if (shut && eyes.blink) put(ctx, eyes.blink)
  if (mouth !== base) { const d = shift(mouth), r = union(base.mouth, move(mouth.mouth, d)); if (r) swap(ctx, r, pad, (x) => { if (mouth.h < H * 0.55) put(x, base); put(x, mouth, ...d) }) } // kartu mulut hanya tambalan kecil, jadi wajahnya ikut digambar di bawahnya
  return ok
}
