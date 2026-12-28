import type { ActorLayer, CameraKey, ID, Project, Scene } from '../../shared/types'
import { evalCamera, evalPose, evalTransform, evalView, resolveView, type Camera } from './eval'
import { apply } from './math'
import { actorMatrix, boneMatrices, pivotPos, tipPos } from './rig'
import { edit, get, putKey } from './state'

export type Framing = 'wide' | 'full' | 'medium' | 'close' | 'all'
interface Rect { x0: number; y0: number; x1: number; y1: number }

/** Kotak tokoh di koordinat panggung, mengikuti posenya di frame itu. */
function actorRect(p: Project, l: ActorLayer, f: number, part: 'full' | 'medium' | 'close'): Rect | null {
  const c = p.characters.find((x) => x.id === l.characterId), v = evalView(l.tracks.view, f), r = c && resolveView(c, v.view); if (!r) return null
  const tf = evalTransform(l.tracks.transform, f), bm = boneMatrices(r.rig, r.name, evalPose(l.tracks.pose, f)), m = actorMatrix(tf, v)
  const top = apply(m, tipPos(r.rig, bm, 'head')), neck = apply(m, pivotPos(r.rig, bm, 'head')), hip = apply(m, pivotPos(r.rig, bm, 'hip')), H = Math.hypot(top.x - neck.x, top.y - neck.y)
  if (part === 'close') return { x0: neck.x - H * 0.9, x1: neck.x + H * 0.9, y0: Math.min(top.y, neck.y) - H * 0.35, y1: neck.y + H * 0.45 }
  if (part === 'medium') return { x0: neck.x - H * 1.5, x1: neck.x + H * 1.5, y0: Math.min(top.y, neck.y) - H * 0.4, y1: Math.max(hip.y, neck.y + H) }
  const feet = (['footL', 'footR'] as const).map((b) => apply(m, tipPos(r.rig, bm, b)).y)
  return { x0: Math.min(neck.x, hip.x) - H * 1.7, x1: Math.max(neck.x, hip.x) + H * 1.7, y0: Math.min(top.y, neck.y, hip.y) - H * 0.45, y1: Math.max(...feet, hip.y) + H * 0.35 }
}
/** Tahan kamera di dalam gambar latar supaya tepi gambar tidak kelihatan. */
export function keepInside(p: Project, s: Scene, f: number, c: Camera): Camera {
  const bg = s.layers.find((l) => l.type === 'image' && l.locked && !l.hidden), a = bg?.type === 'image' ? p.assets.find((x) => x.id === bg.assetId) : undefined
  if (!bg || !a) return c
  const t = evalTransform(bg.tracks.transform, f), W = a.w * t.scale, H = a.h * t.scale, zoom = Math.max(c.zoom, Math.min(p.width / W, 1), Math.min(p.height / H, 1)), hw = p.width / zoom / 2, hh = p.height / zoom / 2
  const hold = (v: number, m: number, half: number, view: number) => (half <= view ? m : Math.min(m + half - view, Math.max(m - half + view, v)))
  return { ...c, zoom, x: hold(c.x, t.x, W / 2, hw), y: hold(c.y, t.y, H / 2, hh) }
}
export function frameShot(p: Project, s: Scene, f: number, kind: Framing, id?: ID): Camera | null {
  const flat = { rot: 0, shake: 0 }
  if (kind === 'wide') return { x: 0, y: 0, zoom: 1, ...flat }
  const actors = s.layers.filter((l): l is ActorLayer => l.type === 'actor' && !l.hidden && (kind === 'all' || l.id === id))
  const rs = actors.flatMap((l) => actorRect(p, l, f, kind === 'all' ? 'medium' : kind) ?? []); if (!rs.length) return null
  const b = { x0: Math.min(...rs.map((r) => r.x0)), x1: Math.max(...rs.map((r) => r.x1)), y0: Math.min(...rs.map((r) => r.y0)), y1: Math.max(...rs.map((r) => r.y1)) }
  const zoom = Math.min(12, p.width / (b.x1 - b.x0), p.height / (b.y1 - b.y0))
  return round(keepInside(p, s, f, { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, zoom, ...flat }))
}
const round = (c: Camera): Camera => ({ ...c, x: Math.round(c.x), y: Math.round(c.y), zoom: +c.zoom.toFixed(3) })

/** Pasang bidikan di frame ini. Potong: kamera langsung pindah. Halus: bergerak dari keyframe sebelumnya. */
export function applyShot(c: Camera, cut: boolean, f = get().frame) {
  edit((_, s) => {
    if (cut && f > 0) { putKey(s.camera, { ...evalCamera(s.camera, f - 1), f: f - 1, ease: 'hold' }) }
    putKey(s.camera, { ...c, f, ease: undefined })
  })
}
export type Move = 'in' | 'out' | 'left' | 'right' | 'jolt'
/** Gerak kamera siap pakai dari frame a sampai b, berangkat dari bidikan di frame a. */
export function moveKeyframes(p: Project, s: Scene, kind: Move, a: number, b: number): CameraKey[] {
  const c = { ...evalCamera(s.camera, a), shake: 0 }, at = (f: number, x: Partial<Camera>, ease?: CameraKey['ease']): CameraKey => ({ ...round(keepInside(p, s, f, { ...c, ...x })), f, ease })
  if (kind === 'in') return [at(a, {}), at(b, { zoom: c.zoom * 1.25 })]
  if (kind === 'out') return [at(a, { zoom: c.zoom * 1.25 }), at(b, {})]
  if (kind === 'jolt') { const n = Math.max(2, Math.round(p.fps / 8)), e = a + Math.round(p.fps * 0.8); return [at(a, {}, 'linear'), at(a + n, { zoom: c.zoom * 1.35, shake: 16 }), at(e, { zoom: c.zoom * 1.3, shake: 0 })] }
  const zoom = Math.max(c.zoom, 1.15), d = (p.width / zoom) * 0.09 * (kind === 'left' ? 1 : -1)
  return [at(a, { zoom, x: c.x + d }), at(b, { zoom, x: c.x - d })]
}
export function applyMove(kind: Move) {
  const { frame, range } = get()
  edit((p, s) => {
    const a = range ? range[0] : frame, b = Math.max(a + 2, range ? range[1] - 1 : s.length - 1), ks = moveKeyframes(p, s, kind, a, b), z = ks[ks.length - 1].f
    s.camera = [...s.camera.filter((k) => k.f < a || k.f > z), ...ks].sort((x, y) => x.f - y.f)
  })
}
