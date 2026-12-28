import type { ActorLayer, Bone, Character, Ease, ID, PoseKey, Pt, TransformKey, ViewName, ViewRig } from '../../shared/types'
import { evalPose, evalTransform, evalView, resolveView, type Pose, type Transform } from './eval'
import { dist, lerp, wrap } from './math'
import { solveLimb } from './rig'
import { edit, findLayer, get, goto, putKey, scene, toast } from './state'

// Gerakan siap pakai. Kaki dihitung dari sendi tokohnya sendiri, jadi telapak menapak untuk tokoh apa pun.
export type Dir = 'kanan' | 'kiri' | 'mendekat' | 'menjauh' | 'tempat'
export const DIRS: [Dir, string][] = [['kanan', 'Ke kanan'], ['kiri', 'Ke kiri'], ['mendekat', 'Mendekat'], ['menjauh', 'Menjauh'], ['tempat', 'Di tempat']]
export interface MKey { t: number; pose: Pose; ease?: Ease } // t dalam detik sejak gerakan mulai
export interface MMove { t: number; dx: number; dy: number; k: number; rot: number; ease?: Ease } // dx, dy dalam satuan tokoh; dx positif = maju
export interface Made { keys: MKey[]; move?: MMove[] }
interface Ctx { rig: ViewRig; view: ViewName; side: boolean; base: Pose; seed: number; fps: number }
export interface Motion {
  id: string; label: string; group: 'Pindah' | 'Badan' | 'Tangan' | 'Kepala' | 'Reaksi' | 'Buatan sendiri'
  dur: number; loop?: boolean // loop: diulang sepanjang waktu yang dipilih
  walk?: boolean; at?: number // at: titik waktu (0..1) untuk gambar kecil
  make(c: Ctx, dur: number): Made
}

type S = 'L' | 'R'
type R = Pose['r']
const B = (n: string, s: S) => (n + s) as Bone
const out = (s: S) => (s === 'R' ? 1 : -1)
/** raise 0 = menggantung, 90 = mendatar, 180 = ke atas. bend = tekukan siku ke atas. Dari depan ke luar badan, dari samping ke arah hadap. */
const arm = (c: Ctx, s: S, raise: number, bend: number, hand = 0): R => { const k = c.side ? -1 : out(s); return { [B('arm', s)]: k * raise, [B('fore', s)]: k * bend, [B('hand', s)]: k * hand } }
const limb = (c: Ctx, b1: Bone, b2: Bone) => { const J = c.rig.joints, s = b1.slice(-1) as S; const [a, b, d] = b1.startsWith('leg') ? [J[`hip${s}`], J[`knee${s}`], J[`ankle${s}`]] : [J[`shoulder${s}`], J[`elbow${s}`], J[`wrist${s}`]]; void b2; return { l1: dist(a, b), l2: dist(b, d) } }
/** Tangan yang sudah terangkat (memegang senter, menunjuk) dibiarkan saat tokoh berjalan atau duduk. */
const keepArms = (c: Ctx, r: R): R => {
  const o = { ...r }
  for (const s of ['L', 'R'] as const) if (Math.abs(c.base.r[B('arm', s)] ?? 0) + Math.abs(c.base.r[B('fore', s)] ?? 0) * 0.5 > 38) for (const n of ['arm', 'fore', 'hand']) { const b = B(n, s), v = c.base.r[b]; if (v === undefined) delete o[b]; else o[b] = v }
  return o
}
type Foot = [dx: number, dy: number, ang?: number]
/** Pose utuh dengan telapak kaki di posisi yang diminta (selisih dari posisi berdiri). */
function stand(c: Ctx, r: R, hx = 0, hy = 0, feet: Partial<Record<S, Foot>> = {}): Pose {
  let p: Pose = { r: { ...r }, hx, hy }
  if (!hx && !hy && !feet.L && !feet.R) return p
  for (const s of ['L', 'R'] as const) {
    const leg = B('leg', s), shin = B('shin', s), a = c.rig.joints[`ankle${s}`], [dx, dy, ang = 0] = feet[s] ?? [0, 0]
    p.r[shin] = (c.side ? 1 : s === 'L' ? 1 : -1) * 25 // lutut selalu menekuk ke arah yang wajar
    p = solveLimb(c.rig, c.view, p, leg, shin, { x: a.x + dx, y: a.y + dy })
    p.r[B('foot', s)] = +wrap(-(p.r[leg] ?? 0) - (p.r[shin] ?? 0) + ang).toFixed(2)
  }
  return p
}
/** Bagian atas badan saja; kaki dan pinggul mengikuti pose sekarang, jadi bisa dipakai sambil duduk. */
const upper = (c: Ctx, r: R): Pose => ({ ...c.base, r: { ...c.base.r, ...r } })
/** Pergelangan tangan sampai ke titik di dekat kepala. */
function reach(c: Ctx, p: Pose, s: S, at: Pt, hand = 0): Pose {
  const k = c.side ? -1 : out(s), q = solveLimb(c.rig, c.view, { ...p, r: { ...p.r, [B('arm', s)]: k * 30, [B('fore', s)]: k * 110 } }, B('arm', s), B('fore', s), at)
  return { ...q, r: { ...q.r, [B('hand', s)]: k * hand } }
}
/** Titik di sekitar wajah. x dihitung dari tengah mulut: keluar untuk sudut depan, ke arah hadap untuk samping. */
const near = (c: Ctx, s: S, x: number, y: number): Pt => { const f = c.rig.face, u = f.mouthSize / 50, scr = Math.sign(c.rig.joints[`shoulder${s}`].x - c.rig.joints.neck.x) || out(s) * -1; return { x: (c.view === 'back' ? c.rig.joints.neck.x : f.mouth.x) + (c.side ? x * 0.6 : x * scr) * u, y: (c.view === 'back' ? c.rig.joints.neck.y - 30 : f.mouth.y) + c.base.hy + y * u } }
const legLen = (c: Ctx) => { const { l1, l2 } = limb(c, 'legR', 'shinR'); return { l1, l2, L: l1 + l2 } }
const rnd = (seed: number, i: number) => { let x = Math.imul(seed ^ (i * 374761393), 1274126177); x ^= x >>> 15; x = Math.imul(x, 2246822519); x ^= x >>> 13; return (x >>> 0) / 4294967296 }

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

const oneShot = (c: Ctx, keys: [number, Pose, Ease?][], end: number): Made => ({ keys: [...keys.map(([t, pose, ease]) => ({ t, pose, ease })), { t: end, pose: c.base }] })
const hold = (t: number, pose: Pose): Made => ({ keys: [{ t, pose }] })

export const MOTIONS: Motion[] = [
  { id: 'jalan', label: 'Jalan', group: 'Pindah', dur: 3, loop: true, walk: true, at: 0.165, make: (c, d) => walk(c, d, { T: 1.05, stride: 0.23, lift: 34, lean: 3, swing: 22, elbow: 14, crouch: 4 }) },
  { id: 'mengendap', label: 'Mengendap', group: 'Pindah', dur: 4, loop: true, walk: true, at: 0.2, make: (c, d) => walk(c, d, { T: 1.9, stride: 0.2, lift: 62, lean: 15, swing: 9, elbow: 62, crouch: 34 }) },
  { id: 'lari', label: 'Lari', group: 'Pindah', dur: 2, loop: true, walk: true, at: 0.16, make: (c, d) => walk(c, d, { T: 0.64, stride: 0.36, lift: 105, lean: 13, swing: 44, elbow: 82, crouch: 12 }) },

  { id: 'berdiri', label: 'Berdiri biasa', group: 'Badan', dur: 0.6, at: 1, make: () => ({ keys: [{ t: 0.6, pose: { r: {}, hx: 0, hy: 0 } }], move: [{ t: 0, dx: 0, dy: 0, k: 1, rot: 0 }, { t: 0.6, dx: 0, dy: 0, k: 1, rot: NaN }] }) },
  { id: 'duduk', label: 'Duduk di kursi', group: 'Badan', dur: 0.8, at: 1, make: (c) => {
    const { l1 } = legLen(c), q = c.view === 'quarter' ? 0.72 : 0.95, arms = keepArms(c, c.side ? { ...arm(c, 'R', 24, 42), ...arm(c, 'L', 20, 48) } : { ...arm(c, 'R', 14, -34), ...arm(c, 'L', 14, -34) })
    if (c.side) { const hy = l1 * 0.93, f: Foot = [l1 * q, 0]; return { keys: [{ t: 0.4, pose: stand(c, { ...arms, torso: 20, head: -8 }, -l1 * 0.12, hy * 0.5, { L: [l1 * q * 0.75, 0], R: [l1 * q * 0.75, 0] }) }, { t: 0.8, pose: stand(c, { ...arms, torso: -2 }, 0, hy, { L: f, R: f }) }] } }
    const o = (s: S) => Math.sign(c.rig.joints[`ankle${s}`].x) * l1 * 0.36
    return hold(0.8, stand(c, arms, 0, l1 * 0.56, { L: [o('L'), 0], R: [o('R'), 0] }))
  } },
  { id: 'bersila', label: 'Duduk bersila', group: 'Badan', dur: 0.9, at: 1, make: (c) => {
    const J = c.rig.joints, hy = -J.hipR.y - 70, r: R = keepArms(c, c.side ? { ...arm(c, 'R', 26, 34), ...arm(c, 'L', 22, 38) } : { ...arm(c, 'R', 24, -20), ...arm(c, 'L', 24, -20) })
    for (const s of ['L', 'R'] as const) { const k = c.side ? -1 : out(s); r[B('leg', s)] = k * (s === 'R' ? 80 : 76); r[B('shin', s)] = -k * (s === 'R' ? 158 : 150); r[B('foot', s)] = k * 30 }
    return { keys: [{ t: 0.45, pose: stand(c, { torso: c.side ? 18 : 0 }, 0, hy * 0.45) }, { t: 0.9, pose: { r, hx: 0, hy } }] }
  } },
  { id: 'jongkok', label: 'Jongkok', group: 'Badan', dur: 0.6, at: 1, make: (c) => { const { L } = legLen(c); return hold(0.6, stand(c, keepArms(c, { ...(c.side ? { ...arm(c, 'R', 34, 62), ...arm(c, 'L', 30, 68) } : { ...arm(c, 'R', 26, -30), ...arm(c, 'L', 26, -30) }), torso: c.side ? 24 : 0, head: c.side ? -14 : 0 }), c.side ? -L * 0.14 : 0, L * 0.46)) } },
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
export const context = (rig: ViewRig, view: ViewName, base: Pose, seed = 7, fps = 24): Ctx => ({ rig, view, side: view === 'side' || view === 'quarter', base, seed, fps })

/** Pasang gerakan ke jalur tokoh mulai frame a. Mengembalikan frame terakhirnya. */
export function bake(c: Character, l: ActorLayer, m: Motion, a: number, dur: number, dir: Dir, p: { fps: number; height: number }): number {
  const T = l.tracks, tf0 = evalTransform(T.transform, a), base = structuredClone(evalPose(T.pose, a)); let v = evalView(T.view, a)
  if (m.walk && dir !== 'tempat') {
    const now = resolveView(c, v.view)?.name, side = dir === 'kanan' || dir === 'kiri'
    const want: ViewName = side ? (now === 'quarter' || now === 'side' ? now : c.views.side ? 'side' : 'quarter') : dir === 'mendekat' ? (now === 'quarter' ? 'quarter' : 'front') : 'back'
    v = { view: want, flip: side ? dir === 'kiri' : v.flip }
  }
  const rv = resolveView(c, v.view); if (!rv) return a
  const depth = m.walk && (dir === 'mendekat' || dir === 'menjauh'), ctx = context(rv.rig, rv.name, base, hash(l.id) ^ a, p.fps)
  if (depth) ctx.side = false
  const made = m.make(ctx, dur), F = (t: number) => a + Math.round(t * p.fps), end = Math.max(a + 1, F(Math.max(made.keys.at(-1)!.t, made.move?.at(-1)?.t ?? 0)))
  if (m.walk && dir !== 'tempat') { T.view = T.view.filter((k) => k.f < a || k.f > end); putKey(T.view, { f: a, ...v }) }
  const pose: PoseKey[] = [{ f: a, ...base, ease: m.walk ? 'linear' : undefined }]
  for (const k of made.keys) { const f = F(k.t); if (f > a) putKey(pose, { f, ...structuredClone(k.pose), ease: k.ease }); else if (k.t === 0) pose[0].ease = k.ease }
  T.pose = [...T.pose.filter((k) => k.f < a), ...pose, ...T.pose.filter((k) => k.f > end)]
  const mv = made.move
  if (mv && !(m.walk && dir === 'tempat')) {
    const sg = v.flip ? -1 : 1, tr: TransformKey[] = []
    for (const k of mv) {
      let t: Transform = { ...tf0, x: tf0.x + k.dx * tf0.scale * sg, y: tf0.y + k.dy * tf0.scale, scale: +(tf0.scale * k.k).toFixed(4), rot: Number.isNaN(k.rot) ? 0 : tf0.rot + k.rot * sg }
      if (Number.isNaN(k.rot) && Math.abs(tf0.rot) > 60) t.y = tf0.y + 46 * tf0.scale // bangun dari posisi terbaring
      if (depth) { const s = Math.exp(DEPTH[m.id] * k.t * (dir === 'mendekat' ? 1 : -1)), hz = Math.min(-p.height * 0.06, tf0.y - 40); t = { ...tf0, scale: +(tf0.scale * s).toFixed(4), y: hz + (tf0.y - hz) * s } }
      putKey(tr, { f: F(k.t), ...t, x: +t.x.toFixed(1), y: +t.y.toFixed(1), ease: k.ease })
    }
    if (m.id !== 'berdiri' || Math.abs(tf0.rot) > 0.5) T.transform = [...T.transform.filter((k) => k.f < a), ...tr, ...T.transform.filter((k) => k.f > end)]
  }
  return end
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
export function applyMotion(id: ID, m: Motion, dir: Dir, seconds: number) {
  const p = get().project!, l = findLayer(scene(), id) as ActorLayer, c = p.characters.find((x) => x.id === l.characterId)
  if (!c || !resolveView(c, 'front')) return toast('Tokoh ini belum punya gambar wayang.')
  const last = scene().length - 1, [a, dur] = span(m, seconds); let end = a
  if (a >= last) return toast('Playhead sudah di akhir adegan. Mundurkan dulu, atau panjangkan adegannya.')
  edit((q, s) => { end = bake(c, findLayer(s, id) as ActorLayer, m, a, dur, dir, q) })
  if (!get().range) goto(Math.min(end, last))
  toast(end > last ? `${m.label} terpotong akhir adegan. Panjangkan adegan ${((end - last) / p.fps).toFixed(1)} detik supaya selesai.` : `${m.label} dipasang di frame ${a} sampai ${end}.`)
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
