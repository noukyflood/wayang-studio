import type { ActorLayer, Asset, Bone, Character, Ease, EmotionKey, Follow, ID, ImageLayer, PoseKey, Project, Scene, TransformKey, ViewKey, ViewName, ViewRig } from '../../shared/types'
import { uid } from '../../shared/types'
import { bersila, kursi, MORE, SPEED } from './activities'
import { imageMat, rider } from './attach'
import { evalCamera, evalPose, evalTransform, evalView, keyIndex, resolveView, type Pose, type Transform } from './eval'
import { apply, lerp, matScale, rotate, wrap } from './math'
import { arm, B, hold, keepArms, legLen, near, oneShot, onKnee, reach, rnd, settle, stand, unit, upper, type Ctx, type Dir, type Foot, type Made, type MFace, type MKey, type MMove, type Motion, type R, type S } from './motionkit'
import { place, RIDE, stockAsset } from './props'
import { edit, fail, findLayer, get, goto, putKey, scene, toast } from './state'
export { DIRS, GROUPS, type Dir, type Group, type Motion } from './motionkit'

interface Gait { T: number; stride: number; lift: number; lean: number; swing: number; elbow: number; crouch: number; head?: number }
function walk(c: Ctx, len: number, g: Gait): Made {
  const dur = Math.max(1, Math.round(len * c.fps)) / c.fps
  const { L } = legLen(c), half = Math.max(1, Math.round(dur / (g.T / 2))), T = (2 * dur) / half, A = c.side ? L * g.stride * (c.view === 'quarter' ? 0.8 : 1) : 0
  const pose = (t: number): Pose => {
    const feet = {} as Record<S, Foot>, r: R = { torso: c.side ? g.lean : 2.2 * Math.sin((2 * Math.PI * t) / T), head: c.side ? -(g.head ?? g.lean * 0.6) : 0 }; let drop = 0, sway = 0
    for (const s of ['R', 'L'] as const) {
      const u = (((t / T + (s === 'R' ? 0.25 : 0.75)) % 1) + 1) % 1
      let x: number, y = 0, ang = 0
      if (u < 0.5) { x = A * (1 - 4 * u); drop = Math.max(drop, L - Math.sqrt(Math.max(1, L * L - x * x))); if (u < 0.05) ang = -12; sway = Math.sign(c.rig.joints[`ankle${s}`].x) } else { const v = (u - 0.5) * 2; x = -A * Math.cos(Math.PI * v); y = -(c.side ? g.lift : 8 + g.lift * 0.12) * Math.sin(Math.PI * v) - (c.side && v < 0.05 ? 9 : 0); ang = lerp(26, -10, v) }
      feet[s] = [x, y, c.side ? ang : 0]
      const k = c.side ? x / (A || 1) : Math.sin(2 * Math.PI * (t / T + (s === 'R' ? 0 : 0.5)))
      Object.assign(r, c.side ? { [B('arm', s)]: g.swing * k - g.elbow * 0.12, [B('fore', s)]: -g.elbow - Math.max(0, -k) * g.swing * 0.5 } : arm(c, s, g.elbow * 0.12, g.elbow * 0.35 + Math.max(0, k) * g.swing * 0.9))
    }
    return stand(c, keepArms(c, r), c.side ? 0 : sway * 6, c.side ? g.crouch + drop : g.crouch * 0.08 + 1.5 * Math.abs(Math.cos((2 * Math.PI * t) / T)), feet)
  }
  // pose dihitung tepat di waktu framenya, bukan dibulatkan belakangan, supaya telapak tidak meluncur
  const n = Math.round(dur * c.fps), gap = Math.max(1, Math.min(Math.round(0.1 * c.fps), Math.floor((T * c.fps) / 12))), keys: MKey[] = []
  for (let i = gap; i <= n - gap; i += gap) keys.push({ t: i / c.fps, pose: pose(i / c.fps), ease: 'linear' })
  keys.push({ t: dur, pose: stand(c, keepArms(c, {})) })
  return { keys, move: [{ t: 0, dx: 0, dy: 0, k: 1, rot: 0, ease: 'linear' }, { t: dur, dx: ((4 * A) / T) * dur, dy: 0, k: 1, rot: 0 }] }
}
/** Langkah per detik untuk jalan mendekat/menjauh, dipakai menghitung perubahan ukuran. */
const DEPTH: Record<string, number> = { jalan: 0.16, mengendap: 0.07, lari: 0.38 }


export const MOTIONS: Motion[] = [
  { id: 'jalan', label: 'Jalan', group: 'Pindah', dur: 3, loop: true, walk: true, at: 0.165, make: (c, d) => walk(c, d, { T: 1.05, stride: 0.23, lift: 34, lean: 3, swing: 22, elbow: 14, crouch: 4 }) },
  { id: 'mengendap', label: 'Mengendap', group: 'Pindah', dur: 4, loop: true, walk: true, at: 0.2, make: (c, d) => walk(c, d, { T: 1.9, stride: 0.2, lift: 62, lean: 15, swing: 9, elbow: 62, crouch: 34 }) },
  { id: 'lari', label: 'Lari', group: 'Pindah', dur: 2, loop: true, walk: true, at: 0.16, make: (c, d) => walk(c, d, { T: 0.64, stride: 0.36, lift: 105, lean: 13, swing: 44, elbow: 82, crouch: 12 }) },

  { id: 'berdiri', label: 'Berdiri biasa', group: 'Badan', also: ['Duduk', 'Tidur', 'Kendaraan'], dur: 0.6, at: 1, posture: true, make: (c) => {
    const L = legLen(c).L, up: Pose = { r: {}, hx: 0, hy: 0 }, lying = Math.abs(c.base.r.hip ?? 0) > 30, low = c.base.hy > L * 0.3, t = c.snap ? 0 : lying ? 1.5 : low ? 0.85 : 0.6 // dari duduk atau tidur: badan condong dulu, baru bangkit
    const rise = stand(c, { torso: c.side ? 30 : 0, head: c.side ? -14 : 0, ...arm(c, 'R', 26, 40), ...arm(c, 'L', 22, 44) }, c.side ? -L * 0.1 : 0, L * (lying ? 0.45 : 0.3))
    return { keys: [...(!c.snap && (lying || low) ? [{ t: t - 0.45, pose: rise }] : []), { t, pose: up }], face: [{ t: Math.min(0.2, t), eyes: null }] }
  } },
  { id: 'duduk', label: 'Duduk di kursi', group: 'Duduk', dur: 0.7, at: 1, posture: true, prop: 'kursi', make: (c) => ({ keys: settle(c, 0.5, kursi(c)) }) },
  { id: 'bersila', label: 'Duduk bersila', group: 'Duduk', dur: 0.7, at: 1, posture: true, make: (c) => ({ keys: settle(c, 0.6, bersila(c)) }) },
  { id: 'jongkok', label: 'Jongkok', group: 'Duduk', dur: 0.6, at: 1, posture: true, make: (c) => { const { L } = legLen(c), p = stand(c, { torso: c.side ? 24 : 0, head: c.side ? -14 : 0 }, c.side ? -L * 0.14 : 0, L * 0.46); return hold(0.6, onKnee(c, onKnee(c, p, 'L', c.side ? 18 : -20), 'R', c.side ? 26 : -20)) } },
  { id: 'mengintip', label: 'Mengintip', group: 'Badan', dur: 0.9, at: 1, make: (c) => hold(0.9, stand(c, keepArms(c, { torso: c.side ? 24 : 15, head: c.side ? -16 : 7, ...(c.side ? { ...arm(c, 'R', 26, 64), ...arm(c, 'L', 18, 70) } : { ...arm(c, 'R', 12, 6), ...arm(c, 'L', 10, 4) }) }), c.side ? 6 : 22, c.side ? 16 : 6)) },

  { id: 'bicara', label: 'Bicara', group: 'Tangan', dur: 4, loop: true, at: 0.11, make: (c, d) => {
    const keys: MKey[] = []; let t = 0.15, i = 0
    const G = [() => arm(c, 'R', 18, 72, 8), () => arm(c, 'L', 16, 76, 6), () => ({ ...arm(c, 'R', 20, 64), ...arm(c, 'L', 20, 64) }), () => arm(c, 'R', 30, 88, 14), () => ({}) as R]
    let last = -1
    while (t < d - 0.6) {
      let g = Math.floor(rnd(c.seed, i) * G.length); if (g === last) g = (g + 1) % G.length; last = g
      const head = (rnd(c.seed, i + 50) - 0.5) * 9, torso = (rnd(c.seed, i + 90) - 0.5) * 4, r = { ...G[g](), head: (c.base.r.head ?? 0) + head, torso: (c.base.r.torso ?? 0) + torso }, move = 0.28 + rnd(c.seed, i + 20) * 0.12, rest = 0.25 + rnd(c.seed, i + 30) * 0.6
      const a = upper(c, r), b = upper(c, { ...r, head: r.head - head * 0.5 })
      keys.push({ t: Math.min(d - 0.35, t + move), pose: a }); if (t + move + rest < d - 0.35) keys.push({ t: t + move + rest, pose: b }); t += move + rest; i++
    }
    return { keys: [...keys, { t: d, pose: c.base }] }
  } },
  { id: 'menunjuk', label: 'Menunjuk', group: 'Tangan', dur: 0.4, at: 1, make: (c) => ({ keys: [{ t: 0.14, pose: upper(c, arm(c, 'R', 34, 74)) }, { t: 0.32, pose: upper(c, { ...arm(c, 'R', 88, 6), torso: c.side ? 4 : 0 }) }, { t: 0.4, pose: upper(c, { ...arm(c, 'R', 82, 6), torso: c.side ? 3 : 0 }) }] }) },
  { id: 'senter', label: 'Arahkan senter', group: 'Tangan', dur: 0.5, at: 1, make: (c) => hold(0.5, upper(c, c.side ? arm(c, 'R', 52, 32) : arm(c, 'R', 34, 58))) },
  { id: 'telepon', label: 'Telepon', group: 'Tangan', dur: 0.6, at: 1, make: (c) => hold(0.6, reach(c, upper(c, { head: c.side ? 4 : 5 }), 'R', near(c, 'R', c.side ? 6 : 104, c.side ? 44 : -14), 0)) },
  { id: 'berpikir', label: 'Berpikir', group: 'Tangan', dur: 0.6, at: 1, make: (c) => hold(0.6, c.side ? reach(c, upper(c, { head: 5 }), 'R', near(c, 'R', 34, 74)) : upper(c, { ...arm(c, 'R', 24, -170), head: -5 })) },
  { id: 'melambai', label: 'Melambai', group: 'Tangan', dur: 2, at: 0.35, make: (c) => oneShot(c, [[0.3, upper(c, arm(c, 'R', 112, 52))], ...[0, 1, 2, 3, 4].map((i): [number, Pose] => [0.52 + i * 0.22, upper(c, arm(c, 'R', 112, i % 2 ? 52 : 18, i % 2 ? 10 : -10))])], 1.9) },
  { id: 'mengetuk', label: 'Mengetuk pintu', group: 'Tangan', dur: 1.6, loop: true, at: 0.25, make: (c, d) => {
    const keys: MKey[] = [], up = upper(c, arm(c, 'R', 62, 62)), hit = upper(c, arm(c, 'R', 76, 40)); let t = 0.25
    keys.push({ t, pose: up }); while (t + 1.1 < d) { for (let i = 0; i < 3; i++) { keys.push({ t: t + 0.09, pose: hit }, { t: t + 0.2, pose: up }); t += 0.2 } t += 0.55; keys.push({ t, pose: up }) }
    return { keys: [...keys.filter((k) => k.t < d - 0.25), { t: d, pose: c.base }] }
  } },
  { id: 'bahu', label: 'Angkat bahu', group: 'Tangan', dur: 1.3, at: 0.4, make: (c) => { const p = upper(c, { ...arm(c, 'R', 26, 78, 24), ...arm(c, 'L', 26, 78, 24), head: (c.base.r.head ?? 0) + 7 }); return oneShot(c, [[0.28, p], [0.85, p]], 1.25) } },

  { id: 'angguk', label: 'Mengangguk', group: 'Kepala', dur: 1.1, at: 0.2, make: (c) => { const h = c.base.r.head ?? 0, p = (a: number, y: number) => (c.side ? upper(c, { head: h + a }) : { ...upper(c, { head: h + a * 0.35, torso: (c.base.r.torso ?? 0) + a * 0.12 }), hy: c.base.hy + y }); return oneShot(c, [[0.18, p(13, 5)], [0.38, p(-3, -1)], [0.58, p(11, 5)], [0.78, p(-1, 0)]], 1) } },
  { id: 'geleng', label: 'Menggeleng', group: 'Kepala', dur: 1.2, at: 0.15, make: (c) => { const h = c.base.r.head ?? 0, p = (a: number) => upper(c, { head: h + a }); return oneShot(c, [[0.17, p(8)], [0.4, p(-8)], [0.63, p(7)], [0.85, p(-4)]], 1.1) } },
  { id: 'nunduk', label: 'Menunduk', group: 'Kepala', dur: 0.7, at: 1, make: (c) => hold(0.7, upper(c, { head: c.side ? 22 : 9, torso: (c.base.r.torso ?? 0) + (c.side ? 5 : 2) })) },

  { id: 'terlonjak', label: 'Terlonjak', group: 'Reaksi', dur: 1.1, at: 0.24, make: (c) => {
    const up = keepArms(c, { ...arm(c, 'R', 46, 72, 10), ...arm(c, 'L', 46, 72, 10), torso: c.side ? -9 : 0, head: c.side ? -4 : 0 }), low = keepArms(c, { ...arm(c, 'R', 30, 84), ...arm(c, 'L', 30, 84), torso: c.side ? -5 : 0 })
    const f = (y: number): Partial<Record<S, Foot>> => ({ L: [0, y, c.side ? 14 : 0], R: [0, y, c.side ? 14 : 0] })
    if (Math.abs(c.base.hy) > 60) return oneShot(c, [[0.12, upper(c, up)], [0.6, upper(c, low)]], 1.05) // sedang duduk: badan atas saja
    return oneShot(c, [[0.09, stand(c, {}, 0, c.side ? 16 : 8)], [0.25, stand(c, up, 0, -46, f(-52))], [0.4, stand(c, low, 0, c.side ? 26 : 14)], [0.62, stand(c, low, 0, c.side ? 8 : 3)]], 1.1)
  } },
  { id: 'takut', label: 'Ketakutan', group: 'Reaksi', dur: 0.5, at: 1, make: (c) => {
    const r: R = { ...(c.side ? { ...arm(c, 'R', 48, 138), ...arm(c, 'L', 42, 142) } : { ...arm(c, 'R', 30, -172), ...arm(c, 'L', 30, -172) }), head: c.side ? 6 : 3 }
    return hold(0.5, Math.abs(c.base.hy) > 60 ? upper(c, r) : stand(c, { ...r, torso: c.side ? 10 : 0 }, 0, c.side ? 34 : 9))
  } },
  { id: 'gemetar', label: 'Gemetar', group: 'Reaksi', dur: 2, loop: true, at: 0.5, make: (c, d) => {
    const keys: MKey[] = [], n = Math.floor(d / 0.075), b = c.base.r
    for (let i = 1; i < n; i++) { const k = (i % 2 ? 1 : -1) * Math.min(1, i / 4, (n - i) / 4), j = 0.6 + rnd(c.seed, i) * 0.8; keys.push({ t: i * 0.075, ease: 'linear', pose: upper(c, { torso: (b.torso ?? 0) + k * j * 0.9, head: (b.head ?? 0) - k * j * 1.5, armR: (b.armR ?? 0) + k * j * 1.6, armL: (b.armL ?? 0) - k * j * 1.6, foreR: (b.foreR ?? 0) - k * j * 2, foreL: (b.foreL ?? 0) + k * j * 2 }) }) }
    return { keys: [...keys, { t: d, pose: c.base }] }
  } },
  { id: 'pingsan', label: 'Jatuh', group: 'Reaksi', dur: 1.1, at: 0.5, make: (c) => {
    const end = { ...arm(c, 'R', 38, 16), ...arm(c, 'L', 60, 24), head: 6 }
    return { keys: [{ t: 0.3, pose: stand(c, { torso: c.side ? 8 : 6, head: 12, ...arm(c, 'R', 10, 14), ...arm(c, 'L', 10, 14) }, 0, 46) }, { t: 0.85, pose: { r: end, hx: 0, hy: 0 } }],
      move: [{ t: 0, dx: 0, dy: 0, k: 1, rot: 0 }, { t: 0.28, dx: 0, dy: 0, k: 1, rot: -6, ease: 'smooth' }, { t: 0.85, dx: 0, dy: -46, k: 1, rot: -88 }] }
  } },
  { id: 'melayang', label: 'Melayang', group: 'Reaksi', dur: 4, loop: true, at: 0.25, make: (c, d) => {
    const n = Math.max(2, 2 * Math.round(d / 2.4)), h = d / n, r = keepArms(c, { ...arm(c, 'R', 12, 10), ...arm(c, 'L', 12, 10) }), toe: R = c.side ? { footL: 34, footR: 40, shinL: 14, shinR: 20 } : { footL: 8, footR: -8 }
    return { keys: Array.from({ length: n }, (_, i) => ({ t: (i + 1) * h, pose: { ...upper(c, { ...r, ...toe, head: (i % 2 ? -3 : 3) }), hx: 0, hy: 0 } })), move: Array.from({ length: n + 1 }, (_, i) => ({ t: i * h, dx: 0, dy: i === 0 ? 0 : i % 2 ? -74 : -44, k: 1, rot: 0 })) }
  } },
  ...MORE,
]

// ---------- Gerakan buatan sendiri ----------
export interface SavedMotion { id: string; label: string; dur: number; keys: MKey[]; move?: MMove[] }
export const toMotion = (m: SavedMotion): Motion => ({ id: m.id, label: m.label, group: 'Buatan sendiri', dur: m.dur, at: 0.5, make: () => ({ keys: m.keys, move: m.move }) })
/** Rekam gerakan tokoh di frame a sampai b jadi bahan library. Posisi disimpan relatif, jadi bisa dipakai tokoh lain di tempat lain. */
export function capture(l: ActorLayer, a: number, b: number, fps: number, label: string): SavedMotion {
  const fr = (t: { f: number }[]) => [...new Set([a, ...t.map((k) => k.f).filter((f) => f > a && f < b), b])], t = (f: number) => +((f - a) / fps).toFixed(4)
  const T = l.tracks, o = evalTransform(T.transform, a), dir = evalView(T.view, a).flip ? -1 : 1
  const ease = (ks: { f: number; ease?: Ease }[], f: number) => ks.findLast((k) => k.f <= f)?.ease
  const move = fr(T.transform).map((f): MMove => { const v = evalTransform(T.transform, f); return { t: t(f), dx: ((v.x - o.x) * dir) / o.scale, dy: (v.y - o.y) / o.scale, k: v.scale / o.scale, rot: (v.rot - o.rot) * dir, ease: ease(T.transform, f) } })
  const still = move.every((m) => Math.abs(m.dx) + Math.abs(m.dy) + Math.abs(m.rot) < 0.01 && Math.abs(m.k - 1) < 0.001)
  return { id: 'sendiri-' + Math.random().toString(36).slice(2, 9), label, dur: t(b), keys: fr(T.pose).map((f) => ({ t: t(f), pose: structuredClone(evalPose(T.pose, f)), ease: ease(T.pose, f) })), ...(still ? {} : { move }) }
}

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0 }
export const context = (rig: ViewRig, view: ViewName, base: Pose, seed = 7, fps = 24): Ctx => { const c: Ctx = { rig, view, side: view === 'side' || view === 'quarter', base, seed, fps, prop: false, snap: false, brake: true, ride: 1 }; c.ride = unit(c); return c }
/** prop: pasang bendanya juga. snap: langsung di posisi itu. ride: besar motor di panggung, untuk yang dibonceng. brake: berhenti pelan di akhir. */
export interface BakeOpt { prop?: boolean; snap?: boolean; ride?: number; brake?: boolean }
const fitting = (c: Character, m: Motion, now: ViewName | undefined): ViewName | undefined => (!m.views || (now && m.views.includes(now)) ? undefined : m.views.find((x) => c.views[x]))

/** Pasang gerakan ke jalur tokoh mulai frame a. Mengembalikan frame terakhirnya. */
export function bake(c: Character, l: ActorLayer, m: Motion, a: number, dur: number, dir: Dir, p: { fps: number; height: number }, o: BakeOpt = {}): number { return bakeFull(c, l, m, a, dur, dir, p, o).end }
interface Baked { end: number; ctx?: Ctx; tilt?: [number, number][] }
function bakeFull(c: Character, l: ActorLayer, m: Motion, a: number, dur: number, dir: Dir, p: { fps: number; height: number }, o: BakeOpt = {}): Baked {
  if (m.views && (dir === 'mendekat' || dir === 'menjauh')) dir = 'tempat'
  const T = l.tracks; let tf0 = evalTransform(T.transform, a), base = structuredClone(evalPose(T.pose, a)), v = evalView(T.view, a)
  const fallen = m.posture && Math.abs(tf0.rot) > 60 ? resolveView(c, v.view) : null
  if (fallen) { // tergeletak karena "Jatuh": putarannya dipindah ke badan, jadi bisa bangkit atau berbaring dengan wajar
    const turn = tf0.rot * (v.flip ? -1 : 1), sg = fallen.name === 'back' ? -1 : 1, hip = fallen.rig.joints.hip, q = apply(rotate(turn), { x: hip.x + base.hx * sg, y: hip.y + base.hy })
    base = { ...base, r: { ...base.r, hip: +wrap((base.r.hip ?? 0) + turn * sg).toFixed(2) }, hx: +((q.x - hip.x) * sg).toFixed(1), hy: +(q.y - hip.y - 46).toFixed(1) }
    if (a > 0) putKey(T.transform, { f: a - 1, ...evalTransform(T.transform, a - 1), ease: 'hold' }); tf0 = { ...tf0, y: tf0.y + 46 * tf0.scale, rot: 0 }; T.transform = T.transform.filter((k) => k.f < a || Math.abs(k.rot) < 60); putKey(T.transform, { f: a, ...tf0 })
  }
  if (m.walk && dir !== 'tempat') {
    const now = resolveView(c, v.view)?.name, side = dir === 'kanan' || dir === 'kiri'
    const want: ViewName = side ? (now === 'quarter' || now === 'side' ? now : c.views.side ? 'side' : 'quarter') : dir === 'mendekat' ? (now === 'quarter' ? 'quarter' : 'front') : 'back'
    v = { view: fitting(c, m, want) ?? want, flip: side ? dir === 'kiri' : v.flip }
  }
  const turned = fitting(c, m, resolveView(c, v.view)?.name); if (turned) v = { ...v, view: turned }
  const lying = base.r.hip ?? 0, over = m.group === 'Tidur' && m.prop === 'kasur' && Math.abs(lying) > 30 && lying * (m.head ?? -1) < 0; if (over) v = { ...v, flip: !v.flip } // tengkurap ke telentang: berguling di tempat, kepalanya tetap di sisi yang sama
  const rv = resolveView(c, v.view); if (!rv) return { end: a }
  const depth = m.walk && (dir === 'mendekat' || dir === 'menjauh'), ctx = context(rv.rig, rv.name, base, hash(l.id) ^ a, p.fps)
  if (depth) ctx.side = false
  ctx.prop = !!o.prop; ctx.snap = (!!o.snap && !!m.posture) || over; ctx.brake = o.brake ?? true; if (o.ride) ctx.ride = o.ride / tf0.scale
  const made = m.make(ctx, dur); if (over) made.keys = [{ t: 0, pose: { ...made.keys[0].pose, hy: made.keys[0].pose.hy - 26 * unit(ctx) } }, { t: 0.32, pose: made.keys[0].pose }]
  const F = (t: number) => a + Math.round(t * p.fps), end = Math.max(a + 1, F(Math.max(made.keys.at(-1)!.t, made.move?.at(-1)?.t ?? 0)))
  if ((m.walk && dir !== 'tempat') || turned || over) { T.view = T.view.filter((k) => k.f < a || k.f > end); putKey(T.view, { f: a, ...v }) }
  if (made.face) wear(T.emotion, made.face, a, F)
  const pose: PoseKey[] = [{ f: a, ...base, ease: m.walk ? 'linear' : undefined }]
  for (const k of made.keys) { const f = F(k.t); if (f > a || ctx.snap) putKey(pose, { f, s: undefined, over: undefined, ...structuredClone(k.pose), ease: k.ease }); else if (k.t === 0) pose[0].ease = k.ease }
  const before = T.pose.filter((k) => k.f < a); if (ctx.snap && before.length && a > 0) putKey(before, { ...evalPose(T.pose, a - 1), f: a - 1, ease: 'hold' })
  T.pose = [...before, ...pose, ...T.pose.filter((k) => k.f > end)]
  const mv = made.move
  if (mv && !(m.walk && dir === 'tempat')) {
    const sg = v.flip ? -1 : 1, tr: TransformKey[] = []
    for (const k of mv) {
      let t: Transform = { ...tf0, x: tf0.x + k.dx * tf0.scale * sg, y: tf0.y + k.dy * tf0.scale, scale: +(tf0.scale * k.k).toFixed(4), rot: tf0.rot + k.rot * sg }
      if (depth) { const s = Math.exp(DEPTH[m.id] * k.t * (dir === 'mendekat' ? 1 : -1)), hz = Math.min(-p.height * 0.06, tf0.y - 40); t = { ...tf0, scale: +(tf0.scale * s).toFixed(4), y: hz + (tf0.y - hz) * s } }
      putKey(tr, { f: F(k.t), ...t, x: +t.x.toFixed(1), y: +t.y.toFixed(1), ease: k.ease })
    }
    T.transform = [...T.transform.filter((k) => k.f < a), ...tr, ...T.transform.filter((k) => k.f > end)]
  }
  return { end, ctx, tilt: made.tilt }
}
/** Mata terpejam atau mulut menganga selama gerakan. Emosinya sendiri tidak diganti. */
function wear(t: EmotionKey[], face: MFace[], a: number, F: (t: number) => number) {
  const at = (f: number) => t[Math.max(0, keyIndex(t, f))], was = at(a); if (!was) return
  const own = { eyes: was.eyes === 'tutup' || was.eyes === 'setengah' ? undefined : was.eyes, mouth: was.mouth }
  for (const x of face) {
    const f = F(x.t), cur = at(f), next = { eyes: x.eyes === undefined ? cur.eyes : x.eyes ?? own.eyes, mouth: x.mouth === undefined ? cur.mouth : x.mouth ?? own.mouth }; if (cur.eyes === next.eyes && cur.mouth === next.mouth) continue
    if (f - 4 > cur.f) putKey(t, { ...cur, f: f - 4, ease: undefined })
    putKey(t, { ...cur, ...next, f })
    for (const k of t) if (k.f > f && k.eyes === cur.eyes && k.mouth === cur.mouth) Object.assign(k, next); else if (k.f > f) break // ganti emosi sesudahnya tetap dengan mata ini
  }
}
/** Angkat lengan yang memegang senter dari frame a sampai sebelum b. Kaki, badan, dan lengan lain tetap seperti semula, jadi bisa sambil jalan. */
export function raiseArm(c: Character, l: ActorLayer, s: 'L' | 'R', a: number, b: number, last: number) {
  const old = l.tracks.pose, R = 8, up = a > 0, down = b <= last, frames = new Set([a, ...(down ? [b] : [])])
  if (up) for (let i = 2; i <= R; i += 2) if (a + i < b) frames.add(a + i)
  if (down) for (let i = 2; i <= R; i += 2) if (b - i > a) frames.add(b - i)
  const weight = (f: number) => { const w = Math.max(0, Math.min(1, up ? (f - a) / R : 1, down ? (b - f) / R : 1)); return w * w * (3 - 2 * w) }
  // menyisipkan keyframe di tengah gerakan halus akan mengubah lengkungnya, jadi ruas itu dicatat rapat
  const dense = new Set<number>()
  old.forEach((k, i) => { const n = old[i + 1]; if (!n || (k.ease ?? 'smooth') !== 'smooth' || ![...frames].some((f) => f > k.f && f < n.f) || JSON.stringify([k.r, k.hx, k.hy]) === JSON.stringify([n.r, n.hx, n.hy])) return; dense.add(k.f); for (let f = k.f + 2; f < n.f; f += 2) { frames.add(f); dense.add(f) } for (const f of frames) if (f > k.f && f < n.f) dense.add(f) })
  l.tracks.pose = [...new Set([...old.map((k) => k.f), ...frames])].sort((x, y) => x - y).map((f) => {
    const p = structuredClone(evalPose(old, f)), ease = dense.has(f) ? 'linear' as const : old.findLast((k) => k.f <= f)?.ease, w = f >= a && f <= b ? weight(f) : 0, v = w ? resolveView(c, evalView(l.tracks.view, f).view) : null
    if (v) { const x = context(v.rig, v.name, p); for (const [n, d] of Object.entries(x.side ? arm(x, s, 52, 32) : arm(x, s, 34, 58))) p.r[n as Bone] = +lerp(p.r[n as Bone] ?? 0, d!, w).toFixed(2) }
    return { f, ...p, ...(ease ? { ease } : {}) }
  })
}
/** Mulai dan lama gerakan: bagian yang ditandai di timeline, atau dari playhead. Gerakan sekali jalan memakai lamanya sendiri. */
export function span(m: Motion, seconds: number): [number, number] {
  const { frame, range, project } = get(), s = scene(), fps = project!.fps, a = range ? range[0] : frame
  if (!m.loop) return [a, m.dur]
  return [a, Math.max(0.25, (range ? range[1] - 1 - a : Math.min(Math.round(seconds * fps), s.length - 1 - a)) / fps)]
}
/** Motor yang sedang dinaiki tokoh lain, untuk yang mau dibonceng. */
export const rides = (p: Project, s: Scene, not?: ID) => s.layers.filter((l): l is ImageLayer & { follow: Follow } => l.type === 'image' && !!l.follow && !l.follow.hand && l.follow.who !== not && (l.prop ?? p.assets.find((a) => a.id === l.assetId)?.stock) === 'motor' && !!rider(s, l.follow.who))
/** Yang dibonceng mengikuti jalur penyetir, digeser ke jok belakang. */
function pillion(l: ActorLayer, lead: ActorLayer, k: number, a: number, end: number, join: number) {
  const T = l.tracks, src = lead.tracks.transform, me = evalTransform(T.transform, a), at = (f: number): TransformKey => { const r = evalTransform(src, f), side = evalView(lead.tracks.view, f).flip ? -1 : 1; return { ...me, f, x: +(r.x + side * RIDE.back.x * k * r.scale).toFixed(1), y: r.y, rot: r.rot, ease: src.findLast((q) => q.f <= f)?.ease } }
  const keys = [...new Set([join, ...src.map((q) => q.f).filter((f) => f > join && f < end), end])].map(at)
  T.transform = [...T.transform.filter((q) => q.f < a), ...(join > a ? [{ ...me, f: a }] : []), ...keys, ...T.transform.filter((q) => q.f > end)]
}
/** Pasang benda di bawah atau di tangan tokoh. Benda yang sudah ada di situ dipakai lagi. */
function furnish(p: Project, s: Scene, l: ActorLayer, m: Motion, a: number, b: Baked, dir: Dir, stock: Asset[], mine?: ImageLayer) {
  const c = b.ctx!, last = s.length - 1, kind = m.prop!, q = place(kind, c.view, unit(c), m.head, m.hand), asset = stock[0], who = l.characterId, moves = kind === 'motor' || !!q.hand, end = Math.min(b.end, last)
  const chars = (id: ID) => p.characters.find((x) => x.id === id), idx = () => s.layers.indexOf(l), roll = kind === 'motor' && dir === 'tempat' ? Math.round((SPEED / RIDE.wheel) * (180 / Math.PI)) : undefined
  for (const x of stock) if (!p.assets.some((y) => y.id === x.id)) p.assets.push(x)
  const t0: TransformKey = mine ? { ...mine.tracks.transform[0], f: 0, opacity: 1, ease: undefined } : { f: 0, x: q.x, y: q.y, scale: q.scale, rot: 0, opacity: 1 }, kindOf = (x: ImageLayer) => (x.prop ?? p.assets.find((y) => y.id === x.assetId)?.stock)?.split('-')[0]
  const made: ImageLayer = { id: uid(), type: 'image', name: asset.name, assetId: asset.id, prop: q.art, tracks: { transform: [t0] }, follow: { who, ...(q.hand ? { hand: q.hand } : {}), from: a, to: moves ? end : a, ...(roll ? { roll } : {}) }, ...((mine ? mine.flip : q.flip) ? { flip: true } : {}) }
  const old = s.layers.filter((x): x is ImageLayer => x.type === 'image' && !x.hidden && kindOf(x) === kind)
  if (kind === 'motor') { // motor yang sama dinaiki lagi, atau disambung jalannya
    const same = old.find((x) => x.follow?.who === who && x.follow.from <= a && (x.follow.to ?? last) >= a - 2 && x.follow.roll === roll); if (same) { same.follow!.to = end; return }
  } else if (q.hand) {
    const same = old.find((x) => x.follow?.who === who && x.follow.hand === q.hand && x.follow.from <= a && (x.follow.to ?? last) >= a - 2); if (same) { same.follow!.to = end; const t = same.tracks.transform.filter((k) => k.f <= a); same.tracks.transform = [...t, ...tipping(t0, b, a, c, p.fps), ...gone(t0, end, last)]; return }
  } else {
    const w = imageMat(chars, { ...s, layers: [...s.layers, made] }, made, a, p.fps), here = old.find((x) => { const o = imageMat(chars, s, x, a, p.fps); return Math.hypot(o[4] - w[4], o[5] - w[5]) < 90 * matScale(w) }); if (here) return
  }
  if (q.hand) made.tracks.transform = [...(a > 0 ? [{ ...t0, opacity: 0, ease: 'hold' as const }] : []), { ...t0, f: a }, ...tipping(t0, b, a, c, p.fps), ...gone(t0, end, last)]
  s.layers.splice(idx() + (q.front ? 1 : 0), 0, made)
}
const gone = (t: TransformKey, end: number, last: number): TransformKey[] => (end < last ? [{ ...t, f: end, ease: 'hold' }, { ...t, f: end + 1, opacity: 0, ease: 'hold' }] : [])
const tipping = (t: TransformKey, b: Baked, a: number, c: Ctx, fps: number): TransformKey[] => (b.tilt ?? []).flatMap(([x, y]) => { const rot = t.rot + (c.side ? -34 : c.view === 'back' ? -30 : 30), F = (v: number) => a + Math.round(v * fps); return [{ ...t, f: F(x - 0.12) }, { ...t, f: F(x + 0.2), rot }, { ...t, f: F(y), rot }, { ...t, f: F(y + 0.3) }] })

/** gear: pasang bendanya juga (motor, kursi, gelas). snap: mulai langsung di posisi itu. */
export async function applyMotion(id: ID, m: Motion, dir: Dir, seconds: number, o: { gear?: boolean; snap?: boolean } = {}) {
  const p = get().project!, home = get().dir, was = scene().id, l = findLayer(scene(), id) as ActorLayer, c = p.characters.find((x) => x.id === l.characterId), gear = o.gear ?? true
  if (!c || !resolveView(c, 'front')) return toast('Tokoh ini belum punya gambar wayang.')
  const last = scene().length - 1, [a, dur] = span(m, seconds); let end = a
  if (a >= last) return toast('Playhead sudah di akhir adegan. Mundurkan dulu, atau panjangkan adegannya.')
  if (m.id === 'dibonceng' && !rides(p, scene(), c.id).length) return toast('Pasang dulu "Naik motor" ke tokoh yang menyetir, baru yang ini dibonceng.')
  const want = gear && m.prop ? place(m.prop, fitting(c, m, resolveView(c, evalView(l.tracks.view, a).view)?.name) ?? resolveView(c, evalView(l.tracks.view, a).view)!.name, 1).art : null
  // gambar bawaan yang sudah diganti gambar sendiri dipakai lagi, juga di adegan lain
  const mine = want ? p.scenes.flatMap((s) => s.layers).findLast((x): x is ImageLayer => x.type === 'image' && x.prop === want && !!x.follow && p.assets.some((y) => y.id === x.assetId && y.stock !== want)) : undefined
  let stock: Asset[] = []; if (want) try { stock = mine ? p.assets.filter((x) => x.id === mine.assetId) : await stockAsset(want, p.assets) } catch (e) { return fail(e) }
  if (get().dir !== home || scene().id !== was || !findLayer(scene(), id)) return
  edit((q, s) => {
    const n = findLayer(s, id) as ActorLayer, bike = m.id === 'dibonceng' ? rides(q, s, c.id).toSorted((x, y) => Number(y.follow.from <= a) - Number(x.follow.from <= a))[0] : undefined
    if (bike) {
      const lead = rider(s, bike.follow.who)!, k = evalTransform(bike.tracks.transform, a).scale, f = evalTransform(lead.tracks.transform, a), now = evalPose(n.tracks.pose, a), on = !!o.snap || now.hy > 60, stop = Math.min(last, a + Math.round(dur * q.fps))
      const face = evalView(lead.tracks.view, a).flip; if (evalView(n.tracks.view, a).flip !== face) putKey(n.tracks.view, { ...evalView(n.tracks.view, a), f: a, flip: face })
      end = bake(c, n, m, a, (stop - a) / q.fps, 'tempat', q, { ride: k * f.scale, snap: o.snap }); pillion(n, lead, k, a, end, on ? a : Math.min(end, a + Math.round(0.62 * q.fps)))
      const from = s.layers.indexOf(n), to = s.layers.indexOf(lead); if (from > to) { s.layers.splice(from, 1); s.layers.splice(to, 0, n) } // duduk di belakang penyetir
      return
    }
    const b = bakeFull(c, n, m, a, dur, dir, q, { prop: gear, snap: o.snap, brake: a + Math.round(dur * q.fps) < last }); end = b.end
    if (stock.length && b.ctx) furnish(q, s, n, m, a, b, dir, stock, mine)
  })
  if (!get().range) goto(Math.min(end, last))
  const z = Math.min(end, last), cam = evalCamera(scene().camera, z), x = evalTransform((findLayer(scene(), id) as ActorLayer).tracks.transform, z).x, gone = m.walk && dir !== 'tempat' && Math.abs(x - cam.x) > get().project!.width / 2 / cam.zoom
  toast(end > last ? `${m.label} terpotong akhir adegan. Panjangkan adegan ${((end - last) / p.fps).toFixed(1)} detik supaya selesai.` : `${m.label} dipasang di frame ${a} sampai ${end}.${gone ? ' Di ujungnya tokoh sudah di luar layar: mulai dari sisi seberang, persingkat lamanya, atau pilih arah Di tempat.' : ''}`)
}
/** Pose khas sebuah gerakan untuk gambar kecil di panel. */
export function poster(m: Motion, rig: ViewRig, view: ViewName): { pose: Pose; rot: number } {
  const base: Pose = { r: {}, hx: 0, hy: 0 }, d = m.make(context(rig, view, base), m.dur), t = (m.at ?? 0.5) * m.dur
  return { pose: evalPose([{ f: 0, ...base }, ...d.keys.map((k) => ({ f: k.t * 1000, ...k.pose, ease: k.ease }))], t * 1000), rot: m.id === 'pingsan' ? -88 : 0 }
}
let saved: SavedMotion[] | null = null
export const loadMotions = async (): Promise<SavedMotion[]> => (saved ??= JSON.parse(await window.api.loadMotions()) as SavedMotion[])
const store = async (l: SavedMotion[]) => { await window.api.saveMotions(JSON.stringify(l)); return (saved = l) }
export const keepMotion = async (l: ActorLayer, a: number, b: number, fps: number, label: string) => store([...(await loadMotions()), capture(l, a, b, fps, label)])
export const forgetMotion = async (id: string) => store((await loadMotions()).filter((m) => m.id !== id))
