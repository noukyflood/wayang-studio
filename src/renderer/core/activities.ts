import type { Bone } from '../../shared/types'
import type { Pose } from './eval'
import { apply, lerp } from './math'
import { arm, B, hand, hipX, hold, joint, legLen, oneShot, onKnee, out, rnd, seat, settle, settled, stand, unit, upper, type Ctx, type Made, type MKey, type Motion, type R, type S } from './motionkit'
import { RIDE, SIT } from './props'
import { boneMatrices } from './rig'

// Kegiatan sehari-hari: duduk santai, tidur, naik motor, ngopi. Semua pose dihitung dari sendi tokohnya, sama seperti berjalan.
type Two = [number, number]
/** Titik di badan atau kepala dalam pose itu. x dan y seperti saat berdiri; untuk sudut depan, kanan tokoh di x minus. */
const at = (c: Ctx, p: Pose, b: Bone, x: number, y: number): Two => { const sg = c.view === 'back' ? -1 : 1, q = apply(boneMatrices(c.rig, c.view, p)[b], { x: x * sg, y }); return [q.x * sg, q.y] }
/** Di sekitar mulut: x ke depan (samping) atau ke kiri tokoh (depan). */
const lips = (c: Ctx, p: Pose, x: number, y: number): Two => { const f = c.rig.face, n = c.rig.joints.neck, k = f.mouthSize / 50, m = c.view === 'back' ? { x: n.x, y: n.y - 34 * k } : f.mouth; return at(c, p, 'head', m.x + x * k, m.y + y * k) }
/** Di depan dada, y dihitung dari leher ke bawah. */
const chest = (c: Ctx, p: Pose, x: number, y: number): Two => at(c, p, 'torso', c.rig.joints.neck.x + x * unit(c), c.rig.joints.neck.y + y * unit(c))
/** Tangan yang ujung jarinya (part = 1) atau tengah telapaknya (0.6) tepat di titik itu, berapa pun panjang tangannya. */
function touch(c: Ctx, p: Pose, s: S, to: Two, palm: number, part = 1): Pose {
  const J = c.rig.joints, w = J[`wrist${s}`], h = J[`handTip${s}`], n = Math.hypot(h.x - w.x, h.y - w.y) * part, a = ((c.side ? -1 : out(s)) * palm * Math.PI) / 180
  return hand(c, p, s, [to[0] + Math.sin(a) * n, to[1] - Math.cos(a) * n], palm)
}
const floor = (c: Ctx, s: S) => c.rig.joints[`ankle${s}`].y
/** Kaki dilipat dengan sudut langsung. raise: arah paha (90 = ke depan/luar), back: tekukan lutut, sole: arah telapak di layar. */
const fold = (c: Ctx, s: S, raise: number, back: number, sole: number, hip = 0): R => { const k = c.side ? -1 : out(s); return { [B('leg', s)]: k * raise, [B('shin', s)]: -k * back, [B('foot', s)]: -k * raise + k * back - hip + (c.side ? sole : k * sole) } }
const both = (f: (s: S) => R): R => ({ ...f('L'), ...f('R') })

// ---------- Duduk ----------
export function kursi(c: Ctx): Pose {
  const u = unit(c), h = (SIT.kursi + 35) * u, { l1 } = legLen(c)
  if (c.side) { const q = l1 * (c.view === 'quarter' ? 0.86 : 0.97); let p = seat(c, { torso: -3, head: 3 }, h, { L: [hipX(c, 'L') + q - 10 * u, floor(c, 'L')], R: [hipX(c, 'R') + q, floor(c, 'R')] }, { over: ['R'] }); p = onKnee(c, p, 'L', -34); return onKnee(c, p, 'R', -26) }
  let p = seat(c, {}, h, { L: [66 * u, floor(c, 'L')], R: [-66 * u, floor(c, 'R')] }, { s: { legL: 0.27, legR: 0.27 }, over: ['L', 'R'] }); p = onKnee(c, p, 'L', 6, -26); return onKnee(c, p, 'R', 6, -26)
}
export function bersila(c: Ctx): Pose {
  const u = unit(c), h = 60 * u
  let p: Pose = c.side ? { ...seat(c, { torso: 2, ...fold(c, 'L', 84, 166, 176), ...fold(c, 'R', 87, 165, 172) }, h), s: { legL: 0.94, legR: 0.86, shinL: 0.72, shinR: 0.8, footL: 0.4, footR: 0.5 }, over: ['R'] }
    : { ...seat(c, both((s) => fold(c, s, s === 'R' ? 84 : 80, s === 'R' ? 166 : 162, s === 'R' ? 74 : 70)), h), s: { legL: 0.8, legR: 0.8, shinL: 0.98, shinR: 0.98, footL: 0.7, footR: 0.7 }, ...(c.view === 'back' ? {} : { over: ['L', 'R'] }) }
  p = onKnee(c, p, 'L', c.side ? -44 : -26, -30); return onKnee(c, p, 'R', c.side ? -30 : -26, -30)
}
function cangkruk(c: Ctx): Pose {
  const u = unit(c), h = (SIT.bangku + 35) * u, up = -(SIT.bangku + 42) * u
  if (c.side) {
    let p = seat(c, { torso: -5, head: 6 }, h, { R: [hipX(c, 'R') + 104 * u, up], L: [hipX(c, 'L') + (c.view === 'quarter' ? 176 : 200) * u, floor(c, 'L')] }, { over: ['R'] })
    p = onKnee(c, p, 'L', -40); const k = joint(c, p, 'shinR'); return hand(c, p, 'R', [k.x + 74 * u, k.y + 6 * u], 34)
  }
  let p = seat(c, { torso: -3, head: 3 }, h, { R: [-128 * u, up], L: [70 * u, floor(c, 'L')] }, { s: { legL: 0.27, legR: 0.8, shinR: 0.86 }, over: ['L', 'R'] })
  p = onKnee(c, p, 'L', 4, -26); const k = joint(c, p, 'shinR'); return hand(c, p, 'R', [k.x - 34 * u, k.y + 34 * u], 6, true)
}
function selonjor(c: Ctx, lift = 0): Pose {
  const u = unit(c), { L } = legLen(c), h = 58 * u + lift
  if (c.side) {
    let p = seat(c, { torso: -15, head: 8 }, h, { L: [hipX(c, 'L') + L * 0.985 - 12 * u, -40 * u - lift, -74], R: [hipX(c, 'R') + L * 0.985, -42 * u - lift, -80] }, { over: ['R'] })
    p = hand(c, p, 'L', [-118 * u, -66 * u - lift], -14); return hand(c, p, 'R', [-104 * u, -58 * u - lift], -8)
  }
  let p: Pose = { ...seat(c, both((s) => fold(c, s, c.view === 'back' ? 86 : 58, 6, c.view === 'back' ? 80 : 20)), h), s: { legL: 0.52, legR: 0.52, shinL: 0.44, shinR: 0.44 }, ...(c.view === 'back' ? {} : { over: ['L', 'R'] }) }
  p = hand(c, p, 'L', [118 * u, -72 * u - lift], 12, true); return hand(c, p, 'R', [-118 * u, -72 * u - lift], 12, true)
}
function pelukLutut(c: Ctx): Pose {
  const u = unit(c), h = 58 * u
  if (c.side) {
    let p = seat(c, { torso: 10, head: 14 }, h, { L: [hipX(c, 'L') + 172 * u, floor(c, 'L')], R: [hipX(c, 'R') + 156 * u, floor(c, 'R')] }, { over: ['R'] })
    for (const s of ['L', 'R'] as const) { const k = joint(c, p, B('shin', s)), a = joint(c, p, B('foot', s)); p = hand(c, p, s, [lerp(k.x, a.x, 0.42) + 22 * u, lerp(k.y, a.y, 0.42)], 70) }
    return p
  }
  let p: Pose = { ...seat(c, { head: 0, ...both((s) => fold(c, s, 170, 176, 0)) }, h), s: { legL: 0.86, legR: 0.86, shinL: 0.98, shinR: 0.98 }, ...(c.view === 'back' ? {} : { over: ['L', 'R'] }) }
  const y = -150 * u; p = hand(c, p, 'L', [-6 * u, y + 8 * u], -84); return hand(c, p, 'R', [6 * u, y], -84)
}
function simpuh(c: Ctx): Pose {
  const u = unit(c), h = 112 * u
  if (c.side) { let p: Pose = { ...seat(c, { torso: 2, head: 2, ...fold(c, 'L', 65, 154, 160), ...fold(c, 'R', 67, 156, 164) }, h), over: ['R'] }; p = onKnee(c, p, 'L', -62, -40); return onKnee(c, p, 'R', -54, -38) }
  let p: Pose = { ...seat(c, both((s) => fold(c, s, 4, 176, 180)), h), s: { legL: 0.42, legR: 0.42, shinL: 0.24, shinR: 0.24, footL: 0.4, footR: 0.4 }, ...(c.view === 'back' ? {} : { over: ['L', 'R'] }) }
  p = onKnee(c, p, 'L', -10, -46); return onKnee(c, p, 'R', -10, -46)
}

// ---------- Tidur ----------
const bed = (c: Ctx) => (c.prop ? SIT.kasur * unit(c) : 0)
function telentang(c: Ctx): Pose {
  const u = unit(c), { L } = legLen(c), b = bed(c), h = 52 * u + b
  if (!c.side) { let p = seat(c, { head: 0, ...both((s) => arm(c, s, 8, 4)) }, 78 * u + b, {}, { hip: -90 }); p = hand(c, p, 'L', chest(c, p, 6, 190), 96, true); return p }
  let p = seat(c, { head: 7 }, h, { L: [L * 0.975, -40 * u - b, -78], R: [246 * u, -44 * u - b, 0] }, { hip: -90, over: ['R'] })
  p = hand(c, p, 'L', at(c, p, 'head', c.rig.joints.neck.x - 34 * u, c.rig.joints.neck.y - 96 * u), 250); return hand(c, p, 'R', chest(c, p, 52, 212), 104)
}
function miring(c: Ctx): Pose {
  const u = unit(c), b = bed(c)
  if (c.side) { const p = seat(c, { head: 10 }, 60 * u + b, { L: [210 * u, -70 * u - b, -40], R: [190 * u, -46 * u - b, -40] }, { hip: -90, over: ['R'] }); return hand(c, hand(c, p, 'L', lips(c, p, 34, 40), 200), 'R', lips(c, p, 30, 54), 200) }
  // kaki rapat dan menekuk ke arah yang sama
  const close = (s: S): R => { const x = c.rig.joints[`ankle${s}`].x, t = (Math.asin(Math.max(-1, Math.min(1, (x - Math.sign(x) * 14 * u) / legLen(c).L))) * 180) / Math.PI; return { [B('leg', s)]: t - 9, [B('shin', s)]: 17, [B('foot', s)]: -8 } }
  let p = seat(c, { head: -5, ...both(close) }, 84 * u + b, {}, { hip: -90 })
  p = hand(c, p, 'R', lips(c, p, -62, 44), 150, true); return hand(c, p, 'L', chest(c, p, -40, 156), -92)
}
function tengkurap(c: Ctx): Pose {
  const u = unit(c), { L } = legLen(c), b = bed(c)
  if (!c.side) return { ...seat(c, both((s) => ({ ...arm(c, s, 158, 34) })), 78 * u + b, {}, { hip: 90 }) }
  const p = seat(c, { torso: -4, head: -24 }, 58 * u + b, { L: [-L * 0.975, -44 * u - b, 148], R: [-L * 0.97, -40 * u - b, 152] }, { hip: 90, over: ['R'] })
  const q = lips(c, p, 0, 0), y = -(16 * u + b); return hand(c, hand(c, p, 'L', [q[0] + 6 * u, y - 6 * u], 92, true), 'R', [q[0] - 14 * u, y], 92, true)
}

// ---------- Kendaraan ----------
/** Duduk di motor. bob: goyangan kecil karena jalan. */
export function ridePose(c: Ctx, bob = 0, look = 0): Pose {
  const m = c.ride, p = seat(c, { torso: 7 + bob * 0.25, head: -5 + look }, (RIDE.seat + 34) * m + bob, { L: [RIDE.foot.x * m + 8, RIDE.foot.y * m], R: [RIDE.foot.x * m, RIDE.foot.y * m] }, { over: ['R'] })
  return hand(c, hand(c, p, 'L', [(RIDE.grip.x + 6) * m, (RIDE.grip.y - 4) * m], 84), 'R', [RIDE.grip.x * m, RIDE.grip.y * m], 84)
}
function backPose(c: Ctx, bob = 0, look = 0): Pose {
  const m = c.ride, b = RIDE.back, p = seat(c, { torso: 5 + bob * 0.25, head: -3 + look }, (b.seat + 34) * m + bob, { L: [(b.foot.x - b.x) * m + 8, b.foot.y * m], R: [(b.foot.x - b.x) * m, b.foot.y * m] }, { over: ['R'] })
  return hand(c, hand(c, p, 'L', [96 * m, -(RIDE.seat + 104) * m], 84), 'R', [88 * m, -(RIDE.seat + 96) * m], 84)
}
export const SPEED = 900 // satuan tokoh per detik
/** Jarak tempuh: menambah kecepatan di awal, mengerem di akhir. */
export const travel = (t: number, d: number, up: number, down: number) => SPEED * (t < up ? (t * t) / (2 * up) : t > d - down ? d - up / 2 - down / 2 - (d - t) ** 2 / (2 * Math.max(0.001, down)) : t - up / 2)
const steps = (d: number, up: number, down: number, from: number) => { const t = new Set([0, from]); for (let i = 1; i <= 5; i++) { if (up) t.add(from + (up * i) / 5); if (down) t.add(from + d - down + (down * i) / 5) } t.add(from + d); return [...t].sort((a, b) => a - b) }
function riding(c: Ctx, d: number, pose: (c: Ctx, bob?: number, look?: number) => Pose): MKey[] {
  const keys: MKey[] = c.snap || settled(c) ? [{ t: 0, pose: pose(c) }] : [{ t: 0.28, pose: stand(c, { torso: 6, ...arm(c, 'R', 34, 30), ...arm(c, 'L', 34, 30) }, 0, 22) }, { t: 0.62, pose: pose(c) }]
  for (let t = keys.at(-1)!.t + 0.24, i = 0; t < d - 0.12; t += 0.24, i++) keys.push({ t, pose: pose(c, (rnd(c.seed, i) - 0.5) * 5, Math.sin(t * 0.9) * 2.5) })
  return [...keys, { t: d, pose: pose(c) }]
}

// ---------- Merangkak ----------
function crawl(c: Ctx, len: number): Made {
  const u = unit(c), { l1 } = legLen(c), T = 1.3, A = l1 * 0.3 * (c.view === 'quarter' ? 0.85 : 1), lead = c.snap || Math.abs(c.base.r.torso ?? 0) > 55 ? 0 : 0.7, d = Math.max(lead + 0.4, len)
  const pose = (t: number, still = false): Pose => {
    const swing = (o: number): [number, number] => { if (still) return [0, 0]; const q = (((t - lead) / T + o) % 1 + 1) % 1; return q < 0.5 ? [A * (1 - 4 * q), 0] : [-A * Math.cos(Math.PI * (q - 0.5) * 2), Math.sin(Math.PI * (q - 0.5) * 2)] }
    const r: R = { torso: 80, head: -66 }, h = l1 * 0.975 + 28 * u
    for (const s of ['L', 'R'] as const) { const [x, y] = swing(s === 'R' ? 0 : 0.5), a = (Math.asin(Math.max(-1, Math.min(1, x / l1))) * 180) / Math.PI; Object.assign(r, fold(c, s, a, 92 + a + y * 9, 152)) }
    let p = seat(c, r, h, {}, { over: ['R'] })
    for (const s of ['L', 'R'] as const) { const [x, y] = swing(s === 'L' ? 0 : 0.5), k = joint(c, p, B('arm', s)); p = hand(c, p, s, [k.x + 14 * u + x, -22 * u - y * 26 * u], 88) }
    return p
  }
  const keys: MKey[] = lead ? [{ t: lead * 0.45, pose: stand(c, { torso: 40, head: -24, ...arm(c, 'R', 60, 10), ...arm(c, 'L', 60, 10) }, 0, l1 * 0.7) }, { t: lead, pose: pose(lead, true) }] : [{ t: 0, pose: pose(0, true) }]
  const gap = 2 / c.fps; for (let t = lead + gap * 2; t < d - 0.2; t += gap) keys.push({ t, pose: pose(t), ease: 'linear' })
  keys.push({ t: d, pose: pose(d, true) })
  return { keys, move: [{ t: 0, dx: 0, dy: 0, k: 1, rot: 0, ease: 'linear' }, ...(lead ? [{ t: lead, dx: 0, dy: 0, k: 1, rot: 0, ease: 'linear' as const }] : []), { t: d, dx: ((4 * A) / T) * (d - lead), dy: 0, k: 1, rot: 0 }] }
}

/** Ulangi satu putaran gerakan tangan sampai waktunya habis, lalu kembali ke pose awal. */
function repeat(c: Ctx, d: number, lead: Pose, round: [number, Pose][], every: number, tip?: [number, number]): Made {
  const keys: MKey[] = [{ t: Math.min(0.4, d * 0.3), pose: lead }]; let t = keys[0].t; const tilt: [number, number][] = []
  while (t + every < d - 0.3) { if (tip) tilt.push([t + tip[0], t + tip[1]]); for (const [x, pose] of round) keys.push({ t: t + x, pose }); t += every }
  if (keys.length === 1 && tip && t + tip[1] < d - 0.2) tilt.push([t + tip[0], t + tip[1]])
  if (keys.length === 1) for (const [x, pose] of round) if (t + x < d - 0.2) keys.push({ t: t + x, pose })
  return { keys: [...keys, { t: Math.max(d, keys.at(-1)!.t + 0.1), pose: c.base }], ...(tip ? { tilt } : {}) }
}
const head = (c: Ctx, a: number) => (c.base.r.head ?? 0) + a

const DOWN = ['Duduk', 'Tidur', 'Kendaraan'] as const
export const SIT_ALSO = [...DOWN]
export const MORE: Motion[] = [
  { id: 'merangkak', label: 'Merangkak', group: 'Pindah', dur: 3, loop: true, walk: true, posture: true, at: 0.62, views: ['side'], make: crawl },

  { id: 'cangkruk', label: 'Cangkruk', group: 'Duduk', dur: 0.7, at: 1, posture: true, prop: 'bangku', make: (c) => ({ keys: settle(c, 0.6, cangkruk(c)) }) },
  { id: 'selonjor', label: 'Selonjor', group: 'Duduk', dur: 0.7, at: 1, posture: true, make: (c) => ({ keys: settle(c, 0.7, selonjor(c)) }) },
  { id: 'peluk-lutut', label: 'Peluk lutut', group: 'Duduk', dur: 0.7, at: 1, posture: true, make: (c) => ({ keys: settle(c, 0.7, pelukLutut(c)) }) },
  { id: 'simpuh', label: 'Bersimpuh', group: 'Duduk', dur: 0.7, at: 1, posture: true, make: (c) => ({ keys: settle(c, 0.6, simpuh(c)) }) },

  { id: 'telentang', label: 'Tidur telentang', group: 'Tidur', dur: 1.6, at: 1, posture: true, prop: 'kasur', views: ['side', 'quarter'], make: (c) => { const keys = settle(c, 1.3, telentang(c), c.base.r.hip ? undefined : selonjor(c, bed(c))); return { keys, face: shut(keys) } } },
  { id: 'miring', label: 'Tidur miring', group: 'Tidur', dur: 1.6, at: 1, posture: true, prop: 'kasur', views: ['front'], make: (c) => { const keys = settle(c, 1.3, miring(c), c.base.r.hip ? undefined : selonjor(c, bed(c))); return { keys, face: shut(keys) } } },
  { id: 'tengkurap', label: 'Tengkurap', group: 'Tidur', dur: 1.6, at: 1, posture: true, prop: 'kasur', head: 1, views: ['side', 'quarter'], make: (c) => { const keys = settle(c, 1.2, tengkurap(c), c.base.r.hip ? undefined : { ...seat(c, { torso: 62, head: -30, ...fold(c, 'L', 20, 110, 150), ...fold(c, 'R', 16, 106, 150), ...arm(c, 'R', 70, 10), ...arm(c, 'L', 70, 10) }, legLen(c).l1 * 0.95 + 26 * unit(c) + bed(c)) }); return { keys, face: shut(keys) } } },
  { id: 'ketiduran', label: 'Ketiduran duduk', group: 'Tidur', dur: 5, loop: true, at: 0.44, posture: true, make: (c0, d) => {
    const up = !settled(c0), sit = up ? settle(c0, 0.6, bersila(c0)) : [], c: Ctx = up ? { ...c0, base: bersila(c0) } : c0, n = c.side ? 1 : 0.42, from = sit.at(-1)?.t ?? 0 // masih berdiri: duduk bersila dulu
    const down = (a: number) => upper(c, { head: head(c, a * n), torso: (c.base.r.torso ?? 0) + a * 0.18 * n }), keys: MKey[] = [...sit]; let t = from + 0.2
    while (t + 2.6 < d) { keys.push({ t: t + 1.5, pose: down(26) }, { t: t + 1.95, pose: down(30) }, { t: t + 2.12, pose: down(6) }); t += 2.5 }
    const end = Math.max(d, from + 1); if (keys.length === sit.length) keys.push({ t: from + (end - from) * 0.6, pose: down(26) })
    return { keys: [...keys, { t: end, pose: c.base }], face: [{ t: from + 0.4, eyes: 'setengah' }, { t: from + 1.1, eyes: 'tutup' }, { t: end, eyes: null }] }
  } },
  { id: 'bangun', label: 'Bangun duduk', group: 'Tidur', dur: 1, at: 1, posture: true, make: (c) => ({ keys: settle(c, 1, selonjor(c, Math.abs(c.base.r.hip ?? 0) > 30 ? Math.max(0, -c.rig.joints.hip.y - c.base.hy - (c.side ? 52 : 84) * unit(c)) : 0)), face: [{ t: 0.3, eyes: null }] }) },

  { id: 'motor', label: 'Naik motor', group: 'Kendaraan', dur: 3, loop: true, walk: true, posture: true, at: 0.6, prop: 'motor', views: ['side'], make: (c, d) => {
    const from = c.snap || settled(c) ? 0 : 0.62, run = Math.max(0.4, d - from), up = c.snap ? 0 : Math.min(0.9, run * 0.35), down = c.brake ? Math.min(0.7, run * 0.3) : 0
    return { keys: riding(c, from + run, ridePose), move: steps(run, up, down, from).map((t) => ({ t, dx: t <= from ? 0 : travel(t - from, run, up, down) * c.ride, dy: 0, k: 1, rot: 0, ease: 'linear' as const })) }
  } },
  { id: 'dibonceng', label: 'Dibonceng', group: 'Kendaraan', dur: 3, loop: true, posture: true, at: 0.6, views: ['side'], make: (c, d) => ({ keys: riding(c, d, backPose) }) },

  { id: 'ngopi', label: 'Ngopi', group: 'Kegiatan', dur: 5, loop: true, at: 0.29, prop: 'kopi', hand: 'R', make: (c, d) => {
    const p = upper(c, {}), low = hand(c, p, 'R', chest(c, p, c.side ? 92 : -58, 170), c.side ? 84 : -100), q = upper(c, { head: head(c, c.side ? -7 : -2) }), sip = touch(c, q, 'R', lips(c, q, c.side ? 42 : -6, 24), c.side ? 100 : -125, 0.6)
    return repeat(c, d, low, [[0.55, sip], [1.35, sip], [1.95, low], [3.2, low]], 3.2, [0.55, 1.35])
  } },
  { id: 'makan', label: 'Makan', group: 'Kegiatan', dur: 5, loop: true, at: 0.2, prop: 'piring', hand: 'L', make: (c, d) => {
    const hold = (a: number) => { const p = upper(c, { head: head(c, a) }); return hand(c, p, 'L', chest(c, p, c.side ? 96 : 30, 196), c.side ? 84 : -64) }
    const a = hold(c.side ? 9 : 2), b = hold(c.side ? 3 : 0), dip = hand(c, a, 'R', chest(c, a, c.side ? 92 : -34, 156), c.side ? 60 : -40), eat = touch(c, b, 'R', lips(c, b, c.side ? 6 : -8, 8), c.side ? 218 : -138)
    return repeat(c, d, dip, [[0.38, eat], [0.62, eat], [1.05, dip], [1.5, dip]], 1.5)
  } },
  { id: 'main-hp', label: 'Main HP', group: 'Kegiatan', dur: 4, loop: true, at: 0.5, prop: 'hp', hand: 'R', make: (c, d) => {
    const look = (a: number, tap: number) => { const p = upper(c, { head: head(c, (c.side ? 15 : 3) + a) }), q = hand(c, p, 'R', chest(c, p, c.side ? 96 : -34, 160), c.side ? 118 : -150); return hand(c, q, 'L', chest(c, q, c.side ? 84 : 46, 176 - tap), c.side ? 96 : -128) }
    return repeat(c, d, look(0, 0), [[0.25, look(0, 10)], [0.45, look(1, 0)], [0.8, look(1, 9)], [1, look(0, 0)], [1.7, look(-1, 0)]], 1.7)
  } },
  { id: 'berdoa', label: 'Berdoa', group: 'Kegiatan', dur: 0.8, at: 1, make: (c) => { const p = upper(c, { head: head(c, c.side ? 14 : 4) }), a = hand(c, p, 'L', chest(c, p, c.side ? 92 : 46, 128), c.side ? 148 : 170); return hold(0.8, hand(c, a, 'R', chest(c, a, c.side ? 84 : -46, 134), c.side ? 148 : 170)) } },
  { id: 'tepuk-tangan', label: 'Tepuk tangan', group: 'Kegiatan', dur: 2.5, loop: true, at: 0.2, make: (c, d) => {
    const clap = (g: number) => { const p = upper(c, {}), a = hand(c, p, 'L', chest(c, p, c.side ? 86 + g * 0.2 : 14 + g, 132 - g * 0.2), c.side ? 118 : -168); return hand(c, a, 'R', chest(c, a, c.side ? 86 - g * 0.2 : -14 - g, 134 + g * 0.25), c.side ? 118 : -168) }
    return repeat(c, d, clap(54), [[0.13, clap(4)], [0.32, clap(50)]], 0.32)
  } },
  { id: 'menguap', label: 'Menguap', group: 'Kegiatan', dur: 2.4, at: 0.45, make: (c) => { const q = upper(c, { head: head(c, c.side ? -12 : -5) }), m = touch(c, q, 'R', lips(c, q, c.side ? 18 : -10, 18), c.side ? 186 : -158, 0.6); return { ...oneShot(c, [[0.7, m], [1.6, m]], 2.3), face: [{ t: 0.45, eyes: 'tutup', mouth: 'menganga' }, { t: 1.8, eyes: null, mouth: null }] } } },
  { id: 'ngulet', label: 'Ngulet', group: 'Kegiatan', dur: 2.4, at: 0.5, make: (c) => { const u = (a: number, b: number, t: number) => upper(c, { ...arm(c, 'R', a, b), ...arm(c, 'L', a - 8, b + 6), torso: (c.base.r.torso ?? 0) + (c.side ? -t : t * 0.6), head: head(c, c.side ? -t : -t * 0.6) }); return { ...oneShot(c, [[0.6, u(150, 34, 5)], [1.1, u(166, 12, 9)], [1.6, u(163, 16, 7)]], 2.3), face: [{ t: 0.6, eyes: 'tutup' }, { t: 1.8, eyes: null }] } } },

  { id: 'bersandar', label: 'Bersandar', group: 'Badan', dur: 0.8, at: 1, posture: true, make: (c) => {
    const u = unit(c), p = c.side ? stand(c, { torso: -7, head: 5 }, -20 * u, 14 * u, { L: [52 * u, 0], R: [-30 * u, -142 * u, 48] }) : stand(c, { torso: -4, head: 4 }, -10 * u, 6 * u, { L: [30 * u, 0], R: [-8 * u, 0] })
    return hold(0.8, folded(c, p))
  } },
  { id: 'joget', label: 'Joget', group: 'Badan', dur: 4, loop: true, at: 0.24, make: (c, d) => {
    const keys: MKey[] = [], b = 0.42, u = unit(c), n = Math.max(2, 2 * Math.round((d - 0.3) / b / 2)), h = (d - 0.3) / n
    for (let i = 0; i < n; i++) for (const q of [0.5, 1]) { const k = i % 2 ? 1 : -1, up: S = k > 0 ? 'R' : 'L', lo: S = k > 0 ? 'L' : 'R', dip = q === 1 ? 7 : 26; keys.push({ t: (i + q) * h, pose: stand(c, { torso: k * (c.side ? 4 : 6) * (q === 1 ? 1 : 0.3), head: -k * 7, ...arm(c, up, c.side ? 58 : 66, q === 1 ? 74 : 58), ...arm(c, lo, 22, q === 1 ? 62 : 84) }, k * 16 * u * (q === 1 ? 1 : 0.2), dip * u) }) }
    return { keys: [...keys, { t: d, pose: c.base }] }
  } },
  { id: 'sedekap', label: 'Bersedekap', group: 'Tangan', dur: 0.6, at: 1, make: (c) => hold(0.6, folded(c, upper(c, {}))) },

  { id: 'ngakak', label: 'Tertawa ngakak', group: 'Reaksi', dur: 2.5, loop: true, at: 0.3, make: (c, d) => {
    const n = c.side ? 1 : 0.5, laugh = (a: number) => { const p = upper(c, { torso: (c.base.r.torso ?? 0) - a * 0.6 * n, head: head(c, -a * 1.5 * n) }); return hand(c, p, 'R', chest(c, p, c.side ? 58 : -20, 196 + a), c.side ? 70 : -80) }
    return { ...repeat(c, d, laugh(9), [[0.14, laugh(4)], [0.28, laugh(10)]], 0.28), face: [{ t: 0.25, eyes: 'mata-senyum', mouth: 'senyum-lebar' }, { t: d, eyes: null, mouth: null }] }
  } },
  { id: 'nangis', label: 'Menangis', group: 'Reaksi', dur: 3, loop: true, at: 0.4, make: (c, d) => {
    const sob = (a: number) => { const p = upper(c, { torso: (c.base.r.torso ?? 0) + (c.side ? 7 + a : a * 0.4), head: head(c, c.side ? 15 + a : 2) }), q = c.view === 'quarter' ? hand(c, p, 'L', chest(c, p, 50, 176), 80) : touch(c, p, 'L', lips(c, p, c.side ? 16 : 30, -42), c.side ? 178 : -166, 0.6); return touch(c, q, 'R', lips(c, q, c.side ? 12 : -30, -40), c.side ? 178 : -166, 0.6) }
    return { ...repeat(c, d, sob(0), [[0.22, sob(3)], [0.42, sob(0)], [0.62, sob(3)], [1.5, sob(0)]], 1.5), face: [{ t: 0.3, eyes: 'tutup' }, { t: d, eyes: null }] }
  } },
]
/** Tangan bersilang di dada. */
function folded(c: Ctx, p: Pose): Pose {
  if (c.side) return hand(c, hand(c, p, 'L', chest(c, p, 40, 150), 80), 'R', chest(c, p, 36, 136), 98)
  return hand(c, hand(c, p, 'L', chest(c, p, -44, 158), -96), 'R', chest(c, p, 46, 146), -84)
}
const shut = (keys: MKey[]) => [{ t: Math.max(0, keys.at(-1)!.t - 0.25), eyes: 'tutup' }]
