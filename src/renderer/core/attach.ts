import type { ActorLayer, Asset, Character, Follow, ID, ImageLayer, Scene, Spin, TransformKey } from '../../shared/types'
import { evalActor, evalTransform, evalView, resolveView, type Transform } from './eval'
import { angle, apply, chain, clamp, invert, matScale, mul, rotate, scale, translate, type Mat } from './math'
import { actorMatrix, boneMatrices, pivotPos, tipPos } from './rig'

// Gambar yang menempel ke tokoh: motor yang dinaiki, gelas di tangan. Posisinya dihitung terhadap tokoh, jadi ikut pindah, membesar, dan berbalik arah.
export type CharOf = (id: ID) => Character | undefined
export const rider = (s: Scene, who: ID) => s.layers.find((l): l is ActorLayer => l.type === 'actor' && l.characterId === who)

/** Tempat menempel di frame f, atau null kalau tokohnya tidak ada di adegan. Yang di tangan selalu tegak, tidak ikut miring dengan telapaknya. */
export function anchor(chars: CharOf, s: Scene, g: Follow, f: number, fps: number): Mat | null {
  const a = rider(s, g.who); if (!a) return null
  const t = clamp(f, g.from, g.to ?? Infinity), tf = evalTransform(a.tracks.transform, t), v = evalView(a.tracks.view, t), M = actorMatrix(tf, v)
  if (!g.hand) return M
  const c = chars(a.characterId), r = c && resolveView(c, v.view); if (!r) return M
  const q = evalActor(a, t, fps), bm = boneMatrices(r.rig, r.name, q.pose, q.idle), n = `hand${g.hand}` as const, w = pivotPos(r.rig, bm, n), h = tipPos(r.rig, bm, n), p = apply(M, { x: w.x + (h.x - w.x) * 0.6, y: w.y + (h.y - w.y) * 0.6 })
  return mul(translate(p.x, p.y), chain(rotate(tf.rot), scale(tf.scale * (v.flip ? -1 : 1), tf.scale)))
}
const own = (l: ImageLayer, t: Transform): Mat => chain(translate(t.x, t.y), rotate(t.rot), scale(t.scale * (l.flip ? -1 : 1), t.scale))
/** Letak gambar di panggung pada frame f. */
export function imageMat(chars: CharOf, s: Scene, l: ImageLayer, f: number, fps: number): Mat {
  const m = own(l, evalTransform(l.tracks.transform, f)), a = l.follow && anchor(chars, s, l.follow, f, fps)
  return a ? mul(a, m) : m
}
/** Pindahkan semua keyframe gambar ke acuan lain tanpa mengubah tampilannya. */
function rebase(l: ImageLayer, by: Mat, follow: Follow | undefined): ImageLayer {
  const mirror = by[0] * by[3] - by[1] * by[2] < 0, flip = !!l.flip !== mirror, o: ImageLayer = { ...l, flip, tracks: { transform: l.tracks.transform.map((k): TransformKey => {
    const m = mul(by, own(l, k)), x = flip ? -1 : 1
    return { ...k, x: +m[4].toFixed(2), y: +m[5].toFixed(2), scale: +matScale(m).toFixed(5), rot: +angle({ x: 0, y: 0 }, { x: m[0] * x, y: m[1] * x }).toFixed(2) }
  }) } }
  if (follow) o.follow = follow; else delete o.follow
  if (!flip) delete o.flip
  return o
}
/** Lepas dari tokohnya: diam di tempat seperti yang terlihat di frame f. */
export const detach = (chars: CharOf, s: Scene, l: ImageLayer, f: number, fps: number): ImageLayer => { const a = l.follow && anchor(chars, s, l.follow, f, fps); return rebase(l, a || [1, 0, 0, 1, 0, 0], undefined) }
/** Tempelkan ke tokoh tanpa membuat gambarnya bergeser di frame f. */
export function attach(chars: CharOf, s: Scene, l: ImageLayer, g: Follow, f: number, fps: number): ImageLayer { const w = detach(chars, s, l, f, fps), a = anchor(chars, s, g, f, fps); return a ? rebase(w, invert(a), g) : w }

/** Bagian gambar menempel saat adegan dibagi di frame at. Yang belum atau sudah tidak dinaiki jadi gambar diam, karena gerak tokohnya ada di adegan lain. */
export function cutFollow(chars: CharOf, s: Scene, l: ImageLayer, at: number, fps: number): [ImageLayer, ImageLayer] {
  const g = l.follow; if (!g || !rider(s, g.who)) return [l, l]
  const a = g.from >= at ? detach(chars, s, l, g.from, fps) : l
  const b = g.to !== undefined && g.to < at ? detach(chars, s, l, g.to, fps) : { ...l, follow: { ...g, from: g.from - at, ...(g.to !== undefined ? { to: g.to - at } : {}) } }
  return [a, b]
}
export const spins = (a: Asset | undefined): Spin[] => a?.spin ?? []
/** Sudut roda di frame f. Dihitung dari letaknya di panggung, jadi roda tidak pernah selip dan tetap sama walau adegan dipotong. */
export function spinAngle(m: Mat, r: number, l: ImageLayer, f: number, fps: number): number {
  const side = m[0] * m[3] - m[1] * m[2] < 0 ? -1 : 1, g = l.follow, turn = ((side * m[4]) / Math.max(1, r * matScale(m))) * (180 / Math.PI)
  return turn + (g?.roll ? (g.roll * (clamp(f, g.from, g.to ?? Infinity) - g.from)) / fps : 0)
}
