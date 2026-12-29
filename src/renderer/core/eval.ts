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
    const o: Pose = { r, hx: lerp(a.hx, b.hx, t), hy: lerp(a.hy, b.hy, t) }
    if (a.s || b.s) { const s: Pose['s'] = {}; for (const k of new Set([...Object.keys(a.s ?? {}), ...Object.keys(b.s ?? {})]) as Set<keyof Pose['r']>) s[k] = lerp(a.s?.[k] ?? 1, b.s?.[k] ?? 1, t); o.s = s }
    const over = t < 0.5 ? a.over : b.over; if (over?.length) o.over = [...over]
    return o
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
  wl: number; wr: number; cross: number; blush: number // mata kiri/kanan layar dipejamkan, mata silang, pipi merah
  teeth: number; tongue: number; skew: number; pout: number // gigi rapat, lidah keluar, senyum miring, bibir manyun
}
const base: FaceParams = { wl: 0, wr: 0, cross: 0, blush: 0, teeth: 0, tongue: 0, skew: 0, pout: 0, browY: 0, browA: 0, browCurve: 0.35, open: 0.88, lower: 0, lid: 0, pupil: 1, smile: 0.12, mouthW: 1, mouthOpen: 0, asym: 0, sweat: 0, tears: 0 }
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
  malu: { label: 'Malu', p: { browY: 0.15, browA: -0.55, open: 0.5, lower: 0.15, smile: 0.35, mouthW: 0.7, blush: 1 } },
  berpikir: { label: 'Berpikir', p: { browY: 0.05, browA: 0.3, asym: 0.9, open: 0.72, smile: -0.2, mouthW: 0.6, skew: 0.5 } },
  bingung: { label: 'Bingung', p: { browY: 0.35, browA: -0.5, asym: 0.7, open: 0.95, smile: -0.35, mouthW: 0.7, skew: -0.6 } },
  sinis: { label: 'Sinis', p: { browY: -0.1, browA: 0.55, asym: 0.5, open: 0.6, lower: 0.2, smile: 0.55, mouthW: 0.95, skew: 1 } },
  lega: { label: 'Lega', p: { browY: 0.3, browA: -0.3, open: 0.05, smile: 0.7, mouthW: 0.9 } },
  genit: { label: 'Genit', p: { browY: 0.35, browCurve: 0.6, wr: 1, smile: 0.9, mouthW: 1.05, skew: 0.5 } },
}
/** Pilihan mata dan mulut tambahan, bisa dicampur dengan emosi apa pun. */
export const EYE_SETS: Record<string, { label: string; p: Partial<FaceParams> }> = {
  tutup: { label: 'Terpejam', p: { open: 0 } }, 'mata-senyum': { label: 'Senyum', p: { open: 0.1, lower: 0.6, browY: 0.35, browCurve: 0.6, smile: 1 } },
  melotot: { label: 'Melotot', p: { open: 1.4, pupil: 0.5, browY: 0.6, browCurve: 0.6 } }, setengah: { label: 'Setengah', p: { open: 0.45 } }, berbinar: { label: 'Berbinar', p: { open: 1.2, pupil: 1.55, browY: 0.45, browCurve: 0.6 } },
  'kedip-kiri': { label: 'Kedip kiri', p: { wl: 1, browY: 0.2 } }, 'kedip-kanan': { label: 'Kedip kanan', p: { wr: 1, browY: 0.2 } }, silang: { label: 'Kesakitan', p: { cross: 1, browY: -0.1, browA: 0.4 } },
}
export const MOUTH_SETS: Record<string, { label: string; p: Partial<FaceParams> }> = {
  datar: { label: 'Datar', p: { smile: 0 } }, senyum: { label: 'Senyum', p: { smile: 0.85, mouthW: 1.05 } }, 'senyum-lebar': { label: 'Senyum lebar', p: { smile: 1, mouthOpen: 0.42, mouthW: 1.2 } }, nyengir: { label: 'Nyengir', p: { smile: 1, mouthOpen: 0.3, teeth: 1, mouthW: 1.2 } },
  miring: { label: 'Miring', p: { smile: 0.6, skew: 1 } }, cemberut: { label: 'Cemberut', p: { smile: -1 } }, manyun: { label: 'Manyun', p: { pout: 1, smile: -0.2 } }, menganga: { label: 'Menganga', p: { smile: 0, mouthOpen: 0.9, mouthW: 0.75 } },
  teriak: { label: 'Teriak', p: { smile: -0.25, mouthOpen: 1.15, mouthW: 1.15 } }, gertak: { label: 'Gigi rapat', p: { smile: -0.5, mouthOpen: 0.3, teeth: 1, mouthW: 1.05 } }, melet: { label: 'Melet', p: { smile: 0.8, tongue: 1, mouthW: 1.05 } },
}
const MOUTH_KEYS = ['smile', 'mouthW', 'mouthOpen', 'teeth', 'tongue', 'skew', 'pout'] as const, isMouth = (k: string) => (MOUTH_KEYS as readonly string[]).includes(k)
const nice = (s: string) => /^mulut-./.test(s) ? (s === 'mulut-tutup' ? 'Mulut tutup' : 'Mulut ' + s.slice(6).toUpperCase()) : s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, ' ')
export const emoLabel = (n: string) => EMOTIONS[n as EmotionName]?.label ?? EYE_SETS[n]?.label ?? MOUTH_SETS[n]?.label ?? nice(n)
/** Ekspresi yang bisa dipilih untuk satu tokoh: dari gambarnya sendiri kalau ada, kalau tidak dari daftar bawaan. */
export const expressions = (c?: Character): string[] => { const own = new Set<string>(); for (const v of ['front', 'quarter', 'side'] as const) { const a = c?.views[v]?.face.art; if (a?.on) for (const x of a.arts) if (x.use !== 'mulut') own.add(x.name) } return own.size ? [...own] : Object.keys(EMOTIONS) }
export const emotionParams = (emo: string, amount: number, eyes?: string, mouth?: string): FaceParams => {
  const out = { ...base }, put = (p: Partial<FaceParams>, on: (k: string) => boolean) => { for (const k in p) if (on(k)) { const key = k as keyof FaceParams; out[key] = lerp(base[key], p[key]!, amount) } }
  const all = EMOTIONS[emo as EmotionName] ?? EMOTIONS.netral
  put((eyes && (EYE_SETS[eyes] ?? EMOTIONS[eyes as EmotionName]) || all).p, (k) => !isMouth(k)); put((mouth && (MOUTH_SETS[mouth] ?? EMOTIONS[mouth as EmotionName]) || all).p, isMouth)
  return out
}
export interface Face { p: FaceParams; gx: number; gy: number; v: Viseme; blink: number; emo?: string; eyes?: string; mouth?: string }
export function evalEmotion(keys: EmotionKey[], f: number): Omit<Face, 'v' | 'blink'> {
  return sample(keys, f, (a, b, t) => {
    const pa = emotionParams(a.emo, a.amount, a.eyes, a.mouth)
    if (t > 0) { const pb = emotionParams(b.emo, b.amount, b.eyes, b.mouth); for (const k in pa) { const key = k as keyof FaceParams; pa[key] = lerp(pa[key], pb[key], t) } }
    return { p: pa, gx: lerp(a.gx, b.gx, t), gy: lerp(a.gy, b.gy, t), emo: a.emo, eyes: a.eyes, mouth: a.mouth } // gambar ekspresi berganti tepat di keyframe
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
