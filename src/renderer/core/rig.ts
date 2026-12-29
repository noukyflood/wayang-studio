import { BONES, PARENT, PIVOT, TIP, type Bone, type Pt, type ViewName, type ViewRig } from '../../shared/types'
import type { Pose, Transform, View } from './eval'
import { angle, apply, chain, clamp, dist, mul, rotate, rotateAt, scale, translate, wrap, type Mat } from './math'

export type BoneMats = Record<Bone, Mat>

/** Pendekkan sepanjang tulang, tebalnya tetap. */
const stretch = (k: number, a: Pt, b: Pt): Mat => { const l = dist(a, b) || 1, x = (b.x - a.x) / l, y = (b.y - a.y) / l, m: Mat = [1 + (k - 1) * x * x, (k - 1) * x * y, (k - 1) * x * y, 1 + (k - 1) * y * y, 0, 0], q = apply(m, a); m[4] = a.x - q.x; m[5] = a.y - q.y; return m }

/** Di sudut belakang kiri dan kanan tertukar di layar, jadi arah putar dibalik supaya pose yang sama tetap benar. */
export const viewSign = (v: ViewName) => (v === 'back' ? -1 : 1)

export function boneMatrices(rig: ViewRig, view: ViewName, pose: Pose, idle = 0): BoneMats {
  const out = {} as BoneMats, stiff = {} as BoneMats // stiff: tanpa pemendekan, jadi anak tulangnya tidak ikut gepeng
  const sg = viewSign(view)
  for (const b of BONES) {
    const p = PARENT[b]
    let deg = (pose.r[b] ?? 0) * sg + (rig.bind[b] ?? 0)
    if (idle) deg += idle * (b === 'torso' ? 0.35 : b === 'head' ? -0.6 : b === 'armL' ? -0.9 : b === 'armR' ? 0.9 : 0)
    const local = rotateAt(deg, rig.joints[PIVOT[b]])
    const at = rig.joints[PIVOT[b]], tip = rig.joints[TIP[b]], k = pose.s?.[b], j = p && pose.s?.[p]
    let from = p ? stiff[p] : translate(pose.hx * sg, pose.hy)
    if (p && j !== undefined && j !== null) { const a = rig.joints[PIVOT[p]], z = rig.joints[TIP[p]]; from = mul(from, translate((j - 1) * (z.x - a.x), (j - 1) * (z.y - a.y))) }
    stiff[b] = mul(from, local); out[b] = k === undefined ? stiff[b] : mul(stiff[b], stretch(k, at, tip))
  }
  return out
}

export const actorMatrix = (tf: Transform, v: View): Mat => chain(translate(tf.x, tf.y), rotate(tf.rot), scale(tf.scale * (v.flip ? -1 : 1), tf.scale))

export const pivotPos = (rig: ViewRig, m: BoneMats, b: Bone): Pt => apply(m[b], rig.joints[PIVOT[b]])
export const tipPos = (rig: ViewRig, m: BoneMats, b: Bone): Pt => apply(m[b], rig.joints[TIP[b]])

/** Arah putar yang membuat lengan hasil potong gambar menggantung wajar saat pose = 0. */
export function autoBind(rig: ViewRig, view: ViewName): Partial<Record<Bone, number>> {
  const out: Partial<Record<Bone, number>> = {}
  const dir = (b: Bone) => angle(rig.joints[PIVOT[b]], rig.joints[TIP[b]])
  for (const s of ['L', 'R'] as const) {
    const arm = `arm${s}` as Bone, fore = `fore${s}` as Bone, hand = `hand${s}` as Bone
    const outward = rig.joints[`shoulder${s}`].x >= rig.joints.neck.x ? 1 : -1
    const want = view === 'side' ? 90 : 90 - outward * 8
    out[arm] = wrap(want - dir(arm))
    out[fore] = wrap(dir(arm) - dir(fore) + (view === 'side' ? -8 : outward * 3))
    out[hand] = clamp(wrap(dir(fore) - dir(hand)), -40, 40)
  }
  return out
}

/** IK dua tulang: putar b1 (paha/lengan atas) dan b2 supaya ujung b2 sampai ke target (koordinat sudut tokoh). */
export function solveLimb(rig: ViewRig, view: ViewName, pose: Pose, b1: Bone, b2: Bone, target: Pt): Pose {
  const sg = viewSign(view)
  const m = boneMatrices(rig, view, pose)
  const A = pivotPos(rig, m, b1), B = pivotPos(rig, m, b2), C = tipPos(rig, m, b2)
  const l1 = dist(A, B), l2 = dist(B, C)
  const d = clamp(dist(A, target), Math.abs(l1 - l2) + 1, l1 + l2 - 0.5)
  const bend = wrap(angle(B, C) - angle(A, B))
  // Pertahankan arah tekuk; kalau lurus, siku/lutut menekuk ke arah wajar
  const leg = b1.startsWith('leg')
  const natural = view === 'side' || view === 'quarter' ? (leg ? 1 : -1) : (b1.endsWith('L') ? 1 : -1) * (leg ? 1 : 1)
  const s = Math.abs(bend) > 4 ? Math.sign(bend) : natural * sg
  const cosB = clamp((d * d - l1 * l1 - l2 * l2) / (2 * l1 * l2), -1, 1)
  const newBend = (Math.acos(cosB) * 180) / Math.PI * s
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)
  const a1 = angle(A, target) - ((Math.acos(cosA) * 180) / Math.PI) * s
  const d1 = wrap(a1 - angle(A, B)), d2 = wrap(newBend - bend)
  return { ...pose, r: { ...pose.r, [b1]: near((pose.r[b1] ?? 0) + d1 * sg), [b2]: near((pose.r[b2] ?? 0) + d2 * sg) } }
}
const near = (d: number) => Math.round(wrap(d) * 100) / 100

/** Putar satu tulang supaya ujungnya mengarah ke target. */
export function aimBone(rig: ViewRig, view: ViewName, pose: Pose, b: Bone, target: Pt, grab?: Pt): Pose {
  const m = boneMatrices(rig, view, pose)
  const A = pivotPos(rig, m, b), T = grab ?? tipPos(rig, m, b)
  const d = wrap(angle(A, target) - angle(A, T))
  return { ...pose, r: { ...pose.r, [b]: near((pose.r[b] ?? 0) + d * viewSign(view)) } }
}
