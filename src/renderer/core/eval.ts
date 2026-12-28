import type { ActorLayer, CameraKey, Character, EmotionKey, EmotionName, ImageLayer, KeyBase, PoseKey, Scene, TransformKey, ViewKey, ViewName, ViewRig, Viseme } from '../../shared/types'
import { clamp, lerp } from './math'

/** Keyframe terakhir pada atau sebelum f (pencarian biner; -1 kalau belum ada). */
export function keyIndex(keys: KeyBase[], f: number): number {
  let lo = 0, hi = keys.length - 1, r = -1
  while (lo <= hi) { const m = (lo + hi) >> 1; if (keys[m].f <= f) { r = m; lo = m + 1 } else hi = m - 1 }
  return r
}

function sample<K extends KeyBase, R>(keys: K[], f: number, mix: (a: K, b: K, t: number) => R): R | null {
  if (!keys.length) return null
  const i = keyIndex(keys, f)
  if (i < 0) return mix(keys[0], keys[0], 0)
  const a = keys[i], b = keys[i + 1]
  if (!b || a.f === f || a.ease === 'hold') return mix(a, a, 0)
  let t = (f - a.f) / (b.f - a.f)
  if ((a.ease ?? 'smooth') === 'smooth') t = t * t * (3 - 2 * t)
  return mix(a, b, t)
}

export type Transform = Omit<TransformKey, 'f' | 'ease'>
export type Pose = Omit<PoseKey, 'f' | 'ease'>
export type Camera = Omit<CameraKey, 'f' | 'ease'>
export type View = { view: ViewName; flip: boolean }

export const IDENTITY: Transform = { x: 0, y: 0, scale: 1, rot: 0, opacity: 1 }
export const evalTransform = (keys: TransformKey[], f: number): Transform =>
  sample(keys, f, (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), scale: lerp(a.scale, b.scale, t), rot: lerp(a.rot, b.rot, t), opacity: lerp(a.opacity, b.opacity, t) })) ?? { ...IDENTITY }

export const evalPose = (keys: PoseKey[], f: number): Pose =>
  sample(keys, f, (a, b, t) => {
    const r: Pose['r'] = { ...a.r }
    if (t > 0) for (const k of new Set([...Object.keys(a.r), ...Object.keys(b.r)]) as Set<keyof Pose['r']>) r[k] = lerp(a.r[k] ?? 0, b.r[k] ?? 0, t)
    return { r, hx: lerp(a.hx, b.hx, t), hy: lerp(a.hy, b.hy, t) }
  }) ?? { r: {}, hx: 0, hy: 0 }

export const evalView = (keys: ViewKey[], f: number): View => {
  const k = keys[Math.max(0, keyIndex(keys, f))]
  return k ? { view: k.view, flip: k.flip } : { view: 'front', flip: false }
}

export const evalMouth = (keys: { f: number; v: Viseme }[], f: number): Viseme => { const i = keyIndex(keys, f); return i < 0 ? 'X' : keys[i].v }

export const evalCamera = (keys: CameraKey[], f: number): Camera =>
  sample(keys, f, (a, b, t) => ({
    x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), rot: lerp(a.rot, b.rot, t), shake: lerp(a.shake, b.shake, t),
    zoom: Math.exp(lerp(Math.log(a.zoom), Math.log(b.zoom), t)), // zoom terasa rata kalau logaritmik
  })) ?? { x: 0, y: 0, zoom: 1, rot: 0, shake: 0 }

/** Getaran kamera: sama persis di preview dan export karena hanya bergantung pada nomor frame. */
export function cameraWithShake(c: Camera, f: number, fps: number): Camera {
  if (!c.shake) return c
  const t = f / fps, s = c.shake
  return {
    ...c,
    x: c.x + s * (Math.sin(t * 31.7) * 0.6 + Math.sin(t * 53.3 + 1) * 0.4),
    y: c.y + s * (Math.sin(t * 37.1 + 2) * 0.6 + Math.sin(t * 47.9 + 4) * 0.4),
    rot: c.rot + s * 0.02 * Math.sin(t * 29.3 + 3),
  }
}

// ---------- Emosi ----------
export interface FaceParams {
  browY: number; browA: number; browCurve: number // tinggi, kemiringan (positif = marah), lengkung
  open: number; lower: number; lid: number // bukaan mata, kelopak bawah naik, kemiringan kelopak
  pupil: number; smile: number; mouthW: number; mouthOpen: number
  asym: number // satu alis naik
  sweat: number; tears: number
}
const base: FaceParams = { browY: 0, browA: 0, browCurve: 0.35, open: 0.88, lower: 0, lid: 0, pupil: 1, smile: 0.12, mouthW: 1, mouthOpen: 0, asym: 0, sweat: 0, tears: 0 }
export const EMOTIONS: Record<EmotionName, { label: string; p: Partial<FaceParams> }> = {
  netral: { label: 'Netral', p: {} },
  senang: { label: 'Senang', p: { browY: 0.25, browCurve: 0.6, lower: 0.32, open: 0.95, smile: 1, mouthW: 1.15 } },
  sedih: { label: 'Sedih', p: { browY: 0.05, browA: -0.8, browCurve: 0.1, open: 0.72, lid: -0.45, smile: -0.8, mouthW: 0.85, tears: 1 } },
  marah: { label: 'Marah', p: { browY: -0.45, browA: 1, browCurve: 0, open: 0.82, lid: 0.7, pupil: 0.85, smile: -0.75, mouthW: 1.05 } },
  takut: { label: 'Takut', p: { browY: 0.45, browA: -0.75, browCurve: 0.2, open: 1.2, pupil: 0.62, smile: -0.5, mouthW: 0.95, mouthOpen: 0.14, sweat: 1 } },
  kaget: { label: 'Kaget', p: { browY: 0.95, browCurve: 0.75, open: 1.35, pupil: 0.6, smile: 0, mouthW: 0.72, mouthOpen: 0.55 } },
  curiga: { label: 'Curiga', p: { browY: -0.2, browA: 0.35, asym: 0.75, open: 0.58, lower: 0.25, smile: -0.25, mouthW: 0.85 } },
  jijik: { label: 'Jijik', p: { browY: -0.25, browA: 0.6, asym: 0.3, open: 0.62, lower: 0.35, smile: -0.95, mouthW: 0.8 } },
  ngantuk: { label: 'Ngantuk', p: { browY: 0.1, browA: -0.2, open: 0.4, smile: -0.1, mouthW: 0.85 } },
  tertawa: { label: 'Tertawa', p: { browY: 0.45, browCurve: 0.7, open: 0.15, lower: 0.6, smile: 1, mouthW: 1.2, mouthOpen: 0.75 } },
  menangis: { label: 'Menangis', p: { browY: 0.1, browA: -1, browCurve: 0.05, open: 0.15, lower: 0.55, smile: -1, mouthW: 0.95, mouthOpen: 0.4, tears: 1 } },
  ngeri: { label: 'Ngeri', p: { browY: 0.75, browA: -1, browCurve: 0.15, open: 1.4, pupil: 0.42, smile: -0.45, mouthW: 1, mouthOpen: 0.95, sweat: 1 } },
}
export const emotionParams = (emo: EmotionName, amount: number): FaceParams => {
  const p = EMOTIONS[emo].p, out = { ...base }
  for (const k in p) { const key = k as keyof FaceParams; out[key] = lerp(base[key], p[key]!, amount) }
  return out
}
export interface Face { p: FaceParams; gx: number; gy: number; v: Viseme; blink: number }
export function evalEmotion(keys: EmotionKey[], f: number): Omit<Face, 'v' | 'blink'> {
  return sample(keys, f, (a, b, t) => {
    const pa = emotionParams(a.emo, a.amount)
    if (t > 0) { const pb = emotionParams(b.emo, b.amount); for (const k in pa) { const key = k as keyof FaceParams; pa[key] = lerp(pa[key], pb[key], t) } }
    return { p: pa, gx: lerp(a.gx, b.gx, t), gy: lerp(a.gy, b.gy, t) }
  }) ?? { p: { ...base }, gx: 0, gy: 0 }
}

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0 }
const rnd = (seed: number, i: number) => { let x = Math.imul(seed ^ (i * 374761393), 1274126177); x ^= x >>> 15; x = Math.imul(x, 2246822519); x ^= x >>> 13; return (x >>> 0) / 4294967296 }

/** Kedip otomatis: 0 = terbuka, 1 = tertutup. */
export function blinkAt(id: string, f: number, fps: number): number {
  const SLOT = 3.4, t = f / fps, i = Math.floor(t / SLOT), seed = hash(id)
  const at = i * SLOT + 0.4 + rnd(seed, i) * (SLOT - 0.9)
  const d = t - at
  if (d < 0 || d > 0.2) return 0
  return clamp(d < 0.06 ? d / 0.06 + 0.35 : 1 - (d - 0.1) / 0.1, 0, 1)
}

// ---------- Satu frame utuh ----------
export interface ActorState { layer: ActorLayer; tf: Transform; pose: Pose; view: View; face: Face; idle: number }
export function evalActor(layer: ActorLayer, f: number, fps: number): ActorState {
  const e = evalEmotion(layer.tracks.emotion, f)
  return {
    layer, tf: evalTransform(layer.tracks.transform, f), pose: evalPose(layer.tracks.pose, f), view: evalView(layer.tracks.view, f),
    face: { ...e, v: evalMouth(layer.tracks.mouth, f), blink: layer.autoBlink ? blinkAt(layer.id, f, fps) : 0 },
    idle: layer.autoIdle ? Math.sin((f / fps) * Math.PI * 2 * 0.28 + (hash(layer.id) % 7)) : 0,
  }
}
export interface ImageState { layer: ImageLayer; tf: Transform }
export const evalScene = (scene: Scene, f: number, fps: number) => ({
  camera: cameraWithShake(evalCamera(scene.camera, f), f, fps),
  layers: scene.layers.filter((l) => !l.hidden).map((l): ActorState | ImageState => (l.type === 'actor' ? evalActor(l, f, fps) : { layer: l, tf: evalTransform(l.tracks.transform, f) })),
})

/** Kalau sudut yang diminta belum dibuat, pakai sudut terdekat yang ada. */
const FALLBACK: Record<ViewName, ViewName[]> = { front: ['front', 'quarter', 'side', 'back'], quarter: ['quarter', 'front', 'side', 'back'], side: ['side', 'quarter', 'front', 'back'], back: ['back', 'front', 'quarter', 'side'] }
export function resolveView(c: Character, v: ViewName): { name: ViewName; rig: ViewRig } | null {
  for (const n of FALLBACK[v]) if (c.views[n]) return { name: n, rig: c.views[n]! }
  return null
}
