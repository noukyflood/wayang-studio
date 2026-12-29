import type { Bone, Ease, Pt, ViewName, ViewRig } from '../../shared/types'
import type { Pose } from './eval'
import { dist, wrap } from './math'
import type { PropKind } from './props'
import { boneMatrices, pivotPos, solveLimb } from './rig'

// Gerakan siap pakai. Kaki dihitung dari sendi tokohnya sendiri, jadi telapak menapak untuk tokoh apa pun.
export type Dir = 'kanan' | 'kiri' | 'mendekat' | 'menjauh' | 'tempat'
export const DIRS: [Dir, string][] = [['kanan', 'Ke kanan'], ['kiri', 'Ke kiri'], ['mendekat', 'Mendekat'], ['menjauh', 'Menjauh'], ['tempat', 'Di tempat']]
export interface MKey { t: number; pose: Pose; ease?: Ease } // t dalam detik sejak gerakan mulai
export interface MMove { t: number; dx: number; dy: number; k: number; rot: number; ease?: Ease } // dx, dy dalam satuan tokoh; dx positif = maju
export interface Made { keys: MKey[]; move?: MMove[]; face?: MFace[]; tilt?: [number, number][] } // tilt: selama waktu ini bendanya dimiringkan ke mulut
/** Mata atau mulut selama gerakan, misalnya terpejam waktu tidur. null = kembali seperti sebelum gerakan. */
export interface MFace { t: number; eyes?: string | null; mouth?: string | null }
export interface Ctx {
  rig: ViewRig; view: ViewName; side: boolean; base: Pose; seed: number; fps: number
  prop: boolean // bendanya ikut dipasang
  snap: boolean // langsung di posisi akhir, tanpa gerakan menuju ke sana
  brake: boolean // berhenti pelan di akhir
  ride: number // besar motor dibanding tokoh bawaan, dalam satuan tokoh ini
}
export const GROUPS = ['Pindah', 'Badan', 'Duduk', 'Tidur', 'Kendaraan', 'Kegiatan', 'Tangan', 'Kepala', 'Reaksi', 'Buatan sendiri'] as const
export type Group = (typeof GROUPS)[number]
export interface Motion {
  id: string; label: string; group: Group; also?: Group[] // also: ikut muncul di kelompok lain
  dur: number; loop?: boolean // loop: diulang sepanjang waktu yang dipilih
  walk?: boolean; at?: number // at: titik waktu (0..1) untuk gambar kecil
  views?: ViewName[] // sudut yang cocok; kalau tokohnya sedang di sudut lain, sudutnya ikut diganti
  posture?: boolean // berakhir di posisi baru (duduk, tidur), bukan kembali ke pose awal
  prop?: PropKind; hand?: 'L' | 'R'; head?: 1 | -1 // benda yang ikut dipasang, tangan yang memegangnya, arah kepala waktu berbaring
  make(c: Ctx, dur: number): Made
}

export type S = 'L' | 'R'
export type R = Pose['r']
export const B = (n: string, s: S) => (n + s) as Bone
export const out = (s: S) => (s === 'R' ? 1 : -1)
/** raise 0 = menggantung, 90 = mendatar, 180 = ke atas. bend = tekukan siku ke atas. Dari depan ke luar badan, dari samping ke arah hadap. */
export const arm = (c: Ctx, s: S, raise: number, bend: number, hand = 0): R => { const k = c.side ? -1 : out(s); return { [B('arm', s)]: k * raise, [B('fore', s)]: k * bend, [B('hand', s)]: k * hand } }
export const limb = (c: Ctx, b1: Bone, b2: Bone) => { const J = c.rig.joints, s = b1.slice(-1) as S; const [a, b, d] = b1.startsWith('leg') ? [J[`hip${s}`], J[`knee${s}`], J[`ankle${s}`]] : [J[`shoulder${s}`], J[`elbow${s}`], J[`wrist${s}`]]; void b2; return { l1: dist(a, b), l2: dist(b, d) } }
/** Sedang duduk, jongkok, berbaring, atau naik motor. */
export const settled = (c: Ctx) => c.base.hy > 60 || Math.abs(c.base.r.hip ?? 0) > 30 || Math.abs(c.base.r.legR ?? 0) + Math.abs(c.base.r.legL ?? 0) > 80
/** Tangan yang sudah terangkat (memegang senter, menunjuk) dibiarkan saat tokoh berjalan atau duduk. */
export const keepArms = (c: Ctx, r: R): R => {
  const o = { ...r }; if (settled(c)) return o // tangan orang duduk bertumpu di lutut, bukan sedang memegang sesuatu
  for (const s of ['L', 'R'] as const) if (Math.abs(c.base.r[B('arm', s)] ?? 0) + Math.abs(c.base.r[B('fore', s)] ?? 0) * 0.5 > 38) for (const n of ['arm', 'fore', 'hand']) { const b = B(n, s), v = c.base.r[b]; if (v === undefined) delete o[b]; else o[b] = v }
  return o
}
export type Foot = [dx: number, dy: number, ang?: number]
/** Pose utuh dengan telapak kaki di posisi yang diminta (selisih dari posisi berdiri). */
export function stand(c: Ctx, r: R, hx = 0, hy = 0, feet: Partial<Record<S, Foot>> = {}): Pose {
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
export const upper = (c: Ctx, r: R): Pose => ({ ...c.base, r: { ...c.base.r, ...r } })
/** Pergelangan tangan sampai ke titik di dekat kepala. */
export function reach(c: Ctx, p: Pose, s: S, at: Pt, hand = 0): Pose {
  const k = c.side ? -1 : out(s), q = solveLimb(c.rig, c.view, { ...p, r: { ...p.r, [B('arm', s)]: k * 30, [B('fore', s)]: k * 110 } }, B('arm', s), B('fore', s), at)
  return { ...q, r: { ...q.r, [B('hand', s)]: k * hand } }
}
/** Titik di sekitar wajah. x dihitung dari tengah mulut: keluar untuk sudut depan, ke arah hadap untuk samping. */
export const near = (c: Ctx, s: S, x: number, y: number): Pt => { const f = c.rig.face, u = f.mouthSize / 50, scr = Math.sign(c.rig.joints[`shoulder${s}`].x - c.rig.joints.neck.x) || out(s) * -1; return { x: (c.view === 'back' ? c.rig.joints.neck.x : f.mouth.x) + (c.side ? x * 0.6 : x * scr) * u, y: (c.view === 'back' ? c.rig.joints.neck.y - 30 : f.mouth.y) + c.base.hy + y * u } }
export const legLen = (c: Ctx) => { const { l1, l2 } = limb(c, 'legR', 'shinR'); return { l1, l2, L: l1 + l2 } }
export const rnd = (seed: number, i: number) => { let x = Math.imul(seed ^ (i * 374761393), 1274126177); x ^= x >>> 15; x = Math.imul(x, 2246822519); x ^= x >>> 13; return (x >>> 0) / 4294967296 }

export const oneShot = (c: Ctx, keys: [number, Pose, Ease?][], end: number): Made => ({ keys: [...keys.map(([t, pose, ease]) => ({ t, pose, ease })), { t: end, pose: c.base }] })
export const hold = (t: number, pose: Pose): Made => ({ keys: [{ t, pose }] })
/** Besar tokoh ini dibanding tokoh bawaan, dari panjang kakinya. */
export const unit = (c: Ctx) => legLen(c).L / 394

// ---------- Pose duduk dan berbaring ----------
// Titik kaki memakai satuan tokoh dengan lantai di y = 0. Untuk sudut depan dan belakang, kanan tokoh selalu di x minus.
export type Spot = [x: number, y: number, ang?: number]
export interface SeatOpt { hx?: number; s?: Pose['s']; over?: S[]; hip?: number }
/** Pinggul setinggi h dari lantai, lalu kaki dicari sendiri supaya telapaknya sampai ke titik yang diminta. */
export function seat(c: Ctx, r: R, h: number, feet: Partial<Record<S, Spot>> = {}, o: SeatOpt = {}): Pose {
  const sg = c.view === 'back' ? -1 : 1
  let p: Pose = { r: { ...r, ...(o.hip ? { hip: o.hip } : {}) }, hx: o.hx ?? 0, hy: -c.rig.joints.hip.y - h, ...(o.s ? { s: o.s } : {}), ...(o.over && c.view !== 'back' ? { over: o.over } : {}) }
  for (const s of ['L', 'R'] as const) {
    const f = feet[s]; if (!f) continue
    const leg = B('leg', s), shin = B('shin', s); p.r[shin] = (c.side || s === 'L' ? 1 : -1) * 25
    p = solveLimb(c.rig, c.view, p, leg, shin, { x: f[0] * sg, y: f[1] }); p.r[B('foot', s)] = +wrap(-(o.hip ?? 0) - (p.r[leg] ?? 0) - (p.r[shin] ?? 0) + (f[2] ?? 0)).toFixed(2)
  }
  return p
}
/** Letak sendi di pose itu, dalam ruang yang sama dengan titik kaki di atas. */
export const joint = (c: Ctx, p: Pose, b: Bone): Pt => { const q = pivotPos(c.rig, boneMatrices(c.rig, c.view, p), b); return { x: c.view === 'back' ? -q.x : q.x, y: q.y } }
/** Pergelangan tangan ke titik itu. palm: arah jari, 0 = ke bawah, 90 = ke depan (samping) atau ke luar (depan). wing: siku ke luar dan lengan bawah kembali ke badan; di sudut depan dan belakang memang selalu begitu. */
export function hand(c: Ctx, p: Pose, s: S, at: [number, number], palm = 0, wing = !c.side): Pose {
  const k = c.side ? -1 : out(s), sg = c.view === 'back' ? -1 : 1, a = B('arm', s), f = B('fore', s)
  const q = solveLimb(c.rig, c.view, { ...p, r: { ...p.r, [a]: k * 30, [f]: k * (wing ? -70 : 110) } }, a, f, { x: at[0] * sg, y: at[1] })
  return { ...q, r: { ...q.r, [B('hand', s)]: +wrap(k * palm - (q.r.hip ?? 0) - (q.r.torso ?? 0) - (q.r[a] ?? 0) - (q.r[f] ?? 0)).toFixed(2) } }
}
/** Tangan bertumpu di lutut. Kalau lengannya tidak sampai, di paha sejauh yang terjangkau. */
export function onKnee(c: Ctx, p: Pose, s: S, dx = -16, dy = -34, palm = c.side ? 66 : 0): Pose {
  const u = unit(c), k = joint(c, p, B('shin', s)), h = joint(c, p, B('leg', s)), a = joint(c, p, B('arm', s)), { l1, l2 } = limb(c, B('arm', s), B('fore', s)), to = (t: number): [number, number] => [h.x + (k.x - h.x) * t + (c.side ? dx : dx * -out(s)) * u, h.y + (k.y - h.y) * t + dy * u]
  let t = 1; while (t > 0.35 && Math.hypot(to(t)[0] - a.x, to(t)[1] - a.y) > (l1 + l2) * 0.985) t -= 0.05
  return hand(c, p, s, to(t), t < 1 && c.side ? Math.min(90, palm + 14) : palm)
}
export const hipX = (c: Ctx, s: S) => c.rig.joints[`hip${s}`].x * (c.view === 'back' ? -1 : 1)
/** Turun pelan dari berdiri. Kalau sudah duduk atau berbaring, langsung berpindah. */
export function settle(c: Ctx, t: number, pose: Pose, mid?: Pose): MKey[] {
  if (c.snap) return [{ t: 0, pose }]
  const L = legLen(c).L; if (settled(c)) return [...(mid ? [{ t: t * 0.5, pose: mid }] : []), { t, pose }]
  const dip = stand(c, { torso: c.side ? 20 : 0, head: c.side ? -8 : 0, ...arm(c, 'R', 22, 30), ...arm(c, 'L', 22, 30) }, c.side ? -L * 0.08 : 0, L * 0.34)
  return [{ t: 0.4, pose: dip }, ...(mid ? [{ t: 0.4 + t * 0.5, pose: mid }] : []), { t: 0.4 + t, pose }]
}
