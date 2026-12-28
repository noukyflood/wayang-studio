// Data kerja editor wayang dan wajah bergambar, semuanya dalam piksel kanvas kerja.
import { uid, type ArtBox, type Bone, type FaceArt, type FaceRig, type ID, type Joint, type MouthSlot, type Pt, type ViewName } from '../../shared/types'
import type { Fig, Img } from './autocut'
import { artBox, artKey, drawArt, useArt } from './artface'
import type { Face } from './eval'
import type { Fit } from './faceart'
import { buildSet, refHead, type Piece, type Ref, type Source } from './faceimport'

export type Pic = HTMLCanvasElement | HTMLImageElement
export interface WPart { id: string; bone: Bone; canvas: HTMLCanvasElement; x: number; y: number; w: number; h: number; z: number; shade?: number; hidden?: boolean; assetId?: string; touched: boolean; copy?: boolean }
export interface Work {
  raw?: HTMLCanvasElement // gambar masuk, sebelum hapus latar
  sheet?: Img; figs: Fig[]; label?: Int32Array; pick: number; turn?: boolean; tol: number; holes: Pt[] // turn: figur untuk sudut ini ditemukan dari deretan sudut
  fig?: HTMLCanvasElement; figAsset?: string
  joints: Record<Joint, Pt>; parts: WPart[]; face: FaceRig // semuanya dalam piksel kanvas kerja
  pics: Map<ID, Pic> // gambar wajah: ekspresi, kedipan, dan kulit bersih
  k: number; ox: number; oy: number // satuan = (px - o) * k
  thick: number; armsOver: boolean; oneSide: boolean; dirty: boolean
}
export const canvasOf = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c }
export const toCanvas = (i: Img) => { const c = canvasOf(i.width, i.height); c.getContext('2d')!.putImageData(new ImageData(i.data as Uint8ClampedArray<ArrayBuffer>, i.width, i.height), 0, 0); return c }
export const pixels = (c: HTMLCanvasElement): Img => c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height)
export const sizeOf = (im: Pic) => ('naturalWidth' in im ? { w: im.naturalWidth, h: im.naturalHeight } : { w: im.width, h: im.height })
export const asCanvas = (im: Pic) => { if ('getContext' in im) return im; const { w, h } = sizeOf(im), c = canvasOf(w, h); c.getContext('2d')!.drawImage(im, 0, 0); return c }

/** Kepala wayang sebagai acuan, dengan batas potongan leher yang sekarang. */
export function headRef(w: Work): Ref {
  const c = canvasOf(w.fig!.width, w.fig!.height), x = c.getContext('2d', { willReadFrequently: true })!; for (const p of w.parts) if (p.bone === 'head' && !p.copy) x.drawImage(p.canvas, p.x, p.y, p.w, p.h)
  const a = pixels(c).data, W = c.width; return refHead(pixels(w.fig!), w.joints, w.parts.some((p) => p.bone === 'head') ? (px, py) => a[(py * W + px) * 4 + 3] : () => 255)
}
export const addPic = (w: Work, p: Piece): ArtBox => { const id = uid(); w.pics.set(id, toCanvas(p.img)); return { assetId: id, x: p.x, y: p.y, w: p.w, h: p.h } }

/** Pasang gambar ekspresi ke wayang. Nama yang sudah ada diganti, yang baru ditambahkan. Mengembalikan jumlah yang terpasang. */
export function addArt(w: Work, view: ViewName, list: Source[]): number {
  const ref = headRef(w), old = w.face.art, base = old?.arts.find((a) => a.id === old.base), pic = base && w.pics.get(base.assetId), own = list.some((s) => s.kind === 'kepala' && s.name === 'netral')
  // Tanpa gambar netral baru: acuannya netral yang sudah terpasang, atau kepala dari gambar wayangnya sendiri
  const known: Fit | undefined = own ? undefined : base && pic ? { s: base.w / sizeOf(pic).w, x: base.x, y: base.y, err: 0 } : { s: 1, x: 0, y: 0, err: 0 }
  const set = buildSet(ref, own ? list : [{ img: base && pic ? pixels(asCanvas(pic)) : ref.top, name: 'netral', kind: 'kepala' }, ...list], view, known); if (!set.cuts.length) return 0
  const arts = old ? [...old.arts] : [], ids = set.cuts.map(() => uid()), say: Partial<Record<MouthSlot, ID>> = { ...old?.say }; let n = 0
  set.cuts.forEach((c, i) => {
    if (known && i === set.base && base) { ids[i] = base.id; return }
    const prev = arts.findIndex((a) => a.name === c.name); if (prev >= 0) ids[i] = arts[prev].id
    const art: FaceArt = { id: ids[i], name: c.name, use: c.use, ...addPic(w, c), eyes: c.eyes, mouth: c.mouth, blink: c.blink && addPic(w, c.blink) }
    if (prev >= 0) arts[prev] = art; else arts.push(art); if (!(known && i === set.base)) n++
  })
  for (const slot of Object.keys(set.say) as MouthSlot[]) { const i = set.say[slot]!; if (say[slot] === undefined || set.cuts[i].use === 'mulut') say[slot] = ids[i] }
  w.face = { ...w.face, art: { on: true, base: own || !base ? ids[set.base] : base.id, arts, say, pad: old?.pad ?? 1 } }; w.dirty = true
  return n
}
const cache = new WeakMap<Work, { key: string; canvas: HTMLCanvasElement }>()
/** Kepala dari gambar ekspresi, siap digambar di kotak x, y, w, h. */
export function artPicture(w: Work, f: Face): { canvas: HTMLCanvasElement; x: number; y: number; w: number; h: number } | null {
  const art = useArt(w.face); if (!art) return null
  const box = artBox(art), base = art.arts.find((a) => a.id === art.base) ?? art.arts[0], pic = w.pics.get(base.assetId), k = Math.min(4, 1400 / Math.max(box.w, box.h), Math.max(1, pic ? sizeOf(pic).w / base.w : 1)), key = artKey(art, f) + k
  let c = cache.get(w)
  if (c?.key !== key) { const cv = c?.canvas ?? canvasOf(1, 1); cv.width = Math.ceil(box.w * k); cv.height = Math.ceil(box.h * k); const x = cv.getContext('2d')!; x.setTransform(k, 0, 0, k, -box.x * k, -box.y * k); drawArt(x, art, f, (id) => w.pics.get(id)); cache.set(w, (c = { key, canvas: cv })) }
  return { canvas: c.canvas, x: box.x, y: box.y, w: c.canvas.width / k, h: c.canvas.height / k }
}
