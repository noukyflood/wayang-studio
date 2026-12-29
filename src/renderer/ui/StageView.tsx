import { useEffect, useRef, useState } from 'react'
import { BONES, type ActorLayer, type Bone, type Layer, type Pt, type ViewName, type ViewRig } from '../../shared/types'
import { cameraWithShake, evalCamera, evalPose, evalTransform, evalView, resolveView, type Pose } from '../core/eval'
import { lampPos, torchAim } from '../core/fx'
import { hexColor } from '../core/gl'
import { apply, chain, dist, angle, invert, mul, rotate, scale, translate, wrap, type Mat } from '../core/math'
import { actorMatrix, aimBone, boneMatrices, pivotPos, solveLimb, tipPos } from '../core/rig'
import { nextScene } from '../core/player'
import { cameraMatrix, sceneAssetIds, Stage } from '../core/stage'
import { anchor, imageMat } from '../core/attach'
import { charById, endMerge, findLayer, get, patchFx, scene, set, setCamera, setPose, setTransform, useApp } from '../core/state'

type HandleKind = { k: 'ik'; b1: Bone; b2: Bone } | { k: 'fk'; b: Bone } | { k: 'hip' } | { k: 'scale' } | { k: 'rot' } | { k: 'fx'; id: string; x: 'x' | 'tx'; y: 'y' | 'ty' }
interface Handle { p: Pt; kind: HandleKind; label: string }
interface Box { x0: number; y0: number; x1: number; y1: number }

const LIMBS = [['armL', 'foreL', 'handL', 'Tangan kiri'], ['armR', 'foreR', 'handR', 'Tangan kanan'], ['legL', 'shinL', 'footL', 'Kaki kiri'], ['legR', 'shinR', 'footR', 'Kaki kanan']] as const

declare global { interface Window { __handles?: () => { label: string; x: number; y: number }[]; __tl?: () => { pxf: number; x: number } } }

export function StageView() {
  const glRef = useRef<HTMLCanvasElement>(null), ovRef = useRef<HTMLCanvasElement>(null), wrapRef = useRef<HTMLDivElement>(null)
  const [error, setError] = useState('')
  const free = useApp((s) => s.free), mood = useApp((s) => s.mood), hasFx = useApp((s) => !!s.project && !!scene(s.project).fx?.length)

  useEffect(() => {
    const glc = glRef.current!, ov = ovRef.current!, box = wrapRef.current!
    let stage: Stage
    try { stage = new Stage(glc) } catch (e) { setError((e as Error).message); return }
    let drag: ((p: Pt, e: PointerEvent) => void) | null = null
    let warmed = ''
    let dirty = true, raf = 0, W = 0, H = 0, hover: string | null = null
    const nav = { x: 0, y: 0, z: 0 } // panggung bebas
    stage.onReady = () => { dirty = true }
    const unsub = useApp.subscribe(() => { dirty = true })
    const ro = new ResizeObserver(() => {
      const d = devicePixelRatio; W = box.clientWidth; H = box.clientHeight
      for (const c of [glc, ov]) { c.width = Math.max(1, Math.round(W * d)); c.height = Math.max(1, Math.round(H * d)) }
      dirty = true
    })
    ro.observe(box)

    const fit = () => { const p = get().project!; return Math.min((W - 32) / p.width, (H - 32) / p.height) }
    const viewMat = (): Mat => {
      const p = get().project!, s = fit()
      if (!get().free) return chain(translate(W / 2 - (p.width * s) / 2, H / 2 - (p.height * s) / 2), scale(s), cameraMatrix(evalCamera(scene().camera, get().frame), p))
      if (!nav.z) nav.z = s * 0.72
      return chain(translate(W / 2 + nav.x, H / 2 + nav.y), scale(nav.z))
    }
    const selLayer = (): Layer | null => { const { sel } = get(); return sel?.type === 'layer' ? findLayer(scene(), sel.id) ?? null : null }
    const actorCtx = (l: ActorLayer, f = get().frame) => {
      const c = charById(l.characterId); if (!c) return null
      const v = evalView(l.tracks.view, f), r = resolveView(c, v.view); if (!r) return null
      const tf = evalTransform(l.tracks.transform, f), pose = evalPose(l.tracks.pose, f)
      return { rig: r.rig, view: r.name, pose, tf, m: mul(viewMat(), actorMatrix(tf, v)) }
    }
    const localBox = (l: Layer): Box | null => {
      if (l.type === 'image') { const a = get().project!.assets.find((x) => x.id === l.assetId); return a ? { x0: -a.w / 2, y0: -a.h / 2, x1: a.w / 2, y1: a.h / 2 } : null }
      const c = actorCtx(l); if (!c) return null
      const P = c.pose, low = P.hy > 60 || Math.abs(P.r.hip ?? 0) > 30 || Math.abs(P.r.legL ?? 0) + Math.abs(P.r.legR ?? 0) > 80, J = Object.values(c.rig.joints)
      if (low) { const bm = boneMatrices(c.rig, c.view, P), Q = BONES.flatMap((b) => [pivotPos(c.rig, bm, b), tipPos(c.rig, bm, b)]); return { x0: Math.min(...Q.map((p) => p.x)) - 50, x1: Math.max(...Q.map((p) => p.x)) + 50, y0: Math.min(...Q.map((p) => p.y)) - 45, y1: Math.max(...Q.map((p) => p.y)) + 14 } } // duduk dan tidur: kotak mengikuti badannya
      return { x0: Math.min(...J.map((p) => p.x)) - 50, x1: Math.max(...J.map((p) => p.x)) + 50, y0: Math.min(...J.map((p) => p.y)) - 45, y1: 6 }
    }
    const layerMat = (l: Layer): Mat => {
      const tf = evalTransform(l.tracks.transform, get().frame)
      return mul(viewMat(), l.type === 'actor' ? actorMatrix(tf, evalView(l.tracks.view, get().frame)) : imageMat(charById, scene(), l, get().frame, get().project!.fps))
    }
    /** Ruang tempat posisi gambar dihitung: panggung, atau tokoh yang ditempelinya. */
    const spaceOf = (l: Layer): Mat => { const a = l.type === 'image' && l.follow && anchor(charById, scene(), l.follow, get().frame, get().project!.fps); return a ? mul(viewMat(), a) : viewMat() }
    const fxHandles = (): Handle[] => { // lampu dan senter yang tidak dipegang tokoh
      const { sel, project } = get(), q = sel?.type === 'fx' && !get().playing ? scene().fx?.find((v) => v.id === sel.id) : undefined; if (!q || (q.kind !== 'lampu' && (q.kind !== 'senter' || q.who))) return []
      const m = viewMat(), out: Handle[] = [{ p: apply(m, lampPos(q, project!)), kind: { k: 'fx', id: q.id, x: 'x', y: 'y' }, label: q.kind === 'lampu' ? 'Lampu' : 'Asal cahaya' }]
      if (q.kind === 'senter') out.push({ p: apply(m, torchAim(q, project!)), kind: { k: 'fx', id: q.id, x: 'tx', y: 'ty' }, label: 'Arah sorot' })
      return out
    }
    const handles = (): Handle[] => {
      if (get().sel?.type === 'fx') return fxHandles()
      const l = selLayer(); if (!l || l.hidden || l.locked || get().playing) return []
      const out: Handle[] = [], b = localBox(l), m = layerMat(l)
      if (b) {
        const tr = apply(m, { x: b.x1, y: b.y0 }), top = apply(m, { x: (b.x0 + b.x1) / 2, y: b.y0 }), c = apply(m, { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 })
        const d = Math.max(1, dist(top, c))
        out.push({ p: tr, kind: { k: 'scale' }, label: 'Ukuran' }, { p: { x: top.x + ((top.x - c.x) / d) * 24, y: top.y + ((top.y - c.y) / d) * 24 }, kind: { k: 'rot' }, label: 'Putar' })
      }
      if (l.type === 'actor') {
        const c = actorCtx(l); if (!c) return out
        const bm = boneMatrices(c.rig, c.view, c.pose), at = (p: Pt) => apply(c.m, p)
        for (const [b1, b2, b3, label] of LIMBS) {
          out.push({ p: at(tipPos(c.rig, bm, b3)), kind: { k: 'fk', b: b3 }, label: 'Putar ' + label.toLowerCase() })
          out.push({ p: at(pivotPos(c.rig, bm, b2)), kind: { k: 'fk', b: b1 }, label: b1.startsWith('arm') ? 'Siku' : 'Lutut' })
          out.push({ p: at(tipPos(c.rig, bm, b2)), kind: { k: 'ik', b1, b2 }, label })
        }
        out.push({ p: at(tipPos(c.rig, bm, 'head')), kind: { k: 'fk', b: 'head' }, label: 'Kepala' }, { p: at(tipPos(c.rig, bm, 'torso')), kind: { k: 'fk', b: 'torso' }, label: 'Badan' }, { p: at(pivotPos(c.rig, bm, 'hip')), kind: { k: 'hip' }, label: 'Pinggul' })
      }
      return out
    }
    const hit = (hs: Handle[], p: Pt) => { let best: Handle | null = null, bd = 13; for (const h of hs) { const d = dist(h.p, p) - (h.kind.k === 'ik' ? 2 : 0); if (d < bd) { bd = d; best = h } } return best }
    const pick = (p: Pt): Layer | null => {
      for (const l of [...scene().layers].reverse()) {
        if (l.hidden || l.locked) continue
        const q = apply(invert(layerMat(l)), p)
        if (l.type === 'image') { const b = localBox(l); if (b && q.x >= b.x0 && q.x <= b.x1 && q.y >= b.y0 && q.y <= b.y1) return l; continue }
        const c = actorCtx(l); if (!c) continue
        const bm = boneMatrices(c.rig, c.view, c.pose), seg = (a: Pt, b: Pt, r: number) => { const vx = b.x - a.x, vy = b.y - a.y, t = Math.max(0, Math.min(1, ((q.x - a.x) * vx + (q.y - a.y) * vy) / (vx * vx + vy * vy || 1))); return Math.hypot(q.x - a.x - vx * t, q.y - a.y - vy * t) < r }
        if (seg(pivotPos(c.rig, bm, 'head'), tipPos(c.rig, bm, 'head'), 70) || seg(pivotPos(c.rig, bm, 'torso'), tipPos(c.rig, bm, 'torso'), 75)) return l
        for (const [b1, b2, b3] of LIMBS) for (const b of [b1, b2, b3]) if (seg(pivotPos(c.rig, bm, b), tipPos(c.rig, bm, b), 32)) return l
      }
      return null
    }

    const draw = () => {
      raf = requestAnimationFrame(draw)
      const st = get(); if (!dirty || !st.project || !W || st.rig) return
      dirty = false
      const p = st.project, d = devicePixelRatio, s = scene(), vm = viewMat()
      if (warmed !== s.id + st.playing) { // gambar adegan berikutnya dimuat lebih dulu supaya tidak berkedip saat berganti
        warmed = s.id + st.playing; const n = st.playing && st.whole ? nextScene(p) : undefined, ids = new Set([...sceneAssetIds(p, s), ...(n ? sceneAssetIds(p, n) : [])])
        stage.trim(p, ids); stage.preload(p, ids).then(() => { dirty = true }, () => {})
      }
      let full = vm
      if (!st.free) { const f = fit(); full = mul(chain(translate(W / 2 - (p.width * f) / 2, H / 2 - (p.height * f) / 2), scale(f)), cameraMatrixAt(st.frame)) }
      stage.g.begin(glc.width, glc.height, st.free ? hexColor('#2b2f34') : hexColor(p.background))
      if (st.free) { const c = hexColor(p.background); stage.g.quad(null, mul(scale(d), mul(vm, invert(cameraMatrixAt(st.frame)))), 0, 0, p.width, p.height, 1, 1, c) }
      stage.drawScene(p, s, st.frame, mul(scale(d), full))
      if (s.fx?.length || s.subs?.length) { const cam = cameraMatrixAt(st.frame); stage.overlay(p, st.mood ? s : { ...s, fx: undefined }, st.frame, mul(scale(d), mul(st.free ? vm : full, invert(cam))), cam) }
      // ---- lapisan kendali ----
      const x = ov.getContext('2d')!; x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, W, H)
      if (!st.free) {
        const f = fit(), w = p.width * f, h = p.height * f, l = (W - w) / 2, t = (H - h) / 2
        x.fillStyle = 'rgba(27,29,32,.94)'; x.beginPath(); x.rect(0, 0, W, H); x.rect(l, t, w, h); x.fill('evenodd')
        x.strokeStyle = st.sel?.type === 'camera' ? '#6fb1d8' : '#4a5057'; x.lineWidth = st.sel?.type === 'camera' ? 2 : 1; x.strokeRect(l - 0.5, t - 0.5, w + 1, h + 1)
      } else {
        const inv = mul(vm, invert(cameraMatrixAt(st.frame))), q = [[0, 0], [p.width, 0], [p.width, p.height], [0, p.height]].map(([a, b]) => apply(inv, { x: a, y: b }))
        x.strokeStyle = '#6fb1d8'; x.lineWidth = st.sel?.type === 'camera' ? 2.5 : 1.5; x.beginPath(); q.forEach((a, i) => (i ? x.lineTo(a.x, a.y) : x.moveTo(a.x, a.y))); x.closePath(); x.stroke()
        x.fillStyle = '#6fb1d8'; x.font = '12px "Segoe UI Variable Text","Segoe UI",sans-serif'; x.fillText('Kamera', q[0].x + 2, q[0].y - 6)
      }
      if (st.playing) return
      const l = selLayer()
      if (l && !l.hidden) {
        const b = localBox(l), m = layerMat(l)
        if (b) { x.strokeStyle = 'rgba(236,170,72,.75)'; x.lineWidth = 1.2; x.setLineDash([5, 4]); x.beginPath(); [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].forEach(([a, c], i) => { const q = apply(m, { x: a, y: c }); i ? x.lineTo(q.x, q.y) : x.moveTo(q.x, q.y) }); x.closePath(); x.stroke(); x.setLineDash([]) }
      }
      const hs = handles()
      for (const h of hs) {
        const big = h.kind.k === 'ik' || h.kind.k === 'hip' || h.kind.k === 'fx', on = hover === h.label
        x.beginPath()
        if (h.kind.k === 'scale') x.rect(h.p.x - 5, h.p.y - 5, 10, 10); else x.arc(h.p.x, h.p.y, (big ? 7 : 5) + (on ? 1.5 : 0), 0, 7)
        x.fillStyle = h.kind.k === 'ik' || h.kind.k === 'fx' ? '#ecaa48' : h.kind.k === 'hip' ? '#6fb1d8' : '#f5f3ee'; x.fill(); x.lineWidth = 1.6; x.strokeStyle = '#1b1d20'; x.stroke()
      }
      const hh = drag ? undefined : hs.find((h) => h.label === hover)
      if (hh) { x.font = '12px "Segoe UI Variable Text","Segoe UI",sans-serif'; const w = x.measureText(hh.label).width + 12; x.fillStyle = 'rgba(20,22,25,.92)'; x.beginPath(); x.roundRect(hh.p.x + 12, hh.p.y - 11, w, 22, 4); x.fill(); x.fillStyle = '#f5f3ee'; x.fillText(hh.label, hh.p.x + 18, hh.p.y + 4) }
    }
    // Saat memutar, getaran kamera ikut terlihat; saat mengedit tidak, supaya titik kendali tidak bergeser
    const cameraMatrixAt = (f: number) => { const c = evalCamera(scene().camera, f); return cameraMatrix(get().playing && c.shake ? shake(c, f) : c, get().project!) }
    const shake = (c: ReturnType<typeof evalCamera>, f: number) => cameraWithShake(c, f, get().project!.fps)
    raf = requestAnimationFrame(draw)
    window.__handles = () => { const r = ov.getBoundingClientRect(); return handles().map((h) => ({ label: h.label, x: h.p.x + r.left, y: h.p.y + r.top })) } // dipakai tes otomatis

    // ---------- Interaksi ----------
    const pos = (e: PointerEvent | WheelEvent): Pt => { const r = ov.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
    const down = (e: PointerEvent) => {
      if (get().playing || !get().project) return
      const p0 = pos(e); ov.setPointerCapture(e.pointerId)
      if (e.button === 1 || (e.button === 0 && e.altKey)) { if (!get().free) return; const n0 = { ...nav }; drag = (p) => { nav.x = n0.x + p.x - p0.x; nav.y = n0.y + p.y - p0.y; dirty = true }; return }
      if (e.button !== 0) return
      const h = hit(handles(), p0), l = selLayer(), mk = 'drag' + Date.now()
      if (h?.kind.k === 'fx') { const q = h.kind, vm = invert(viewMat()), ox = h.p.x - p0.x, oy = h.p.y - p0.y; drag = (p) => { const w = apply(vm, { x: p.x + ox, y: p.y + oy }); patchFx(q.id, { [q.x]: Math.round(w.x), [q.y]: Math.round(w.y) }, mk) }; return }
      if (h && l) { drag = startHandle(h, l, p0, mk); return }
      if (get().sel?.type === 'camera') {
        const c0 = evalCamera(scene().camera, get().frame), k = matK(viewMat()), sg = get().free ? 1 : -1
        drag = (p) => setCamera({ x: Math.round(c0.x + (sg * (p.x - p0.x)) / k), y: Math.round(c0.y + (sg * (p.y - p0.y)) / k) }, mk); return
      }
      const t = pick(p0)
      if (!t) { set({ sel: null, keys: [] }); return }
      if (t.id !== l?.id) set({ sel: { type: 'layer', id: t.id }, keys: [] })
      const t0 = evalTransform(t.tracks.transform, get().frame), vm = invert(spaceOf(t)), a = apply(vm, p0)
      drag = (p) => { if (dist(p, p0) < 3) return; const b = apply(vm, p); let dx = b.x - a.x, dy = b.y - a.y; if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0 } setTransform(t.id, { x: Math.round(t0.x + dx), y: Math.round(t0.y + dy) }, mk) }
    }
    const startHandle = (h: Handle, l: Layer, p0: Pt, mk: string): ((p: Pt, e: PointerEvent) => void) => {
      const f = get().frame, tf = evalTransform(l.tracks.transform, f), k = h.kind
      if (k.k === 'scale' || k.k === 'rot') {
        const b = localBox(l)!, o = apply(layerMat(l), l.type === 'actor' ? { x: 0, y: 0 } : { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }), d0 = dist(p0, o), a0 = angle(o, p0), sp = spaceOf(l), turn = sp[0] * sp[3] - sp[1] * sp[2] < 0 ? -1 : 1
        return k.k === 'scale' ? (p) => setTransform(l.id, { scale: +Math.max(0.02, (tf.scale * dist(p, o)) / d0).toFixed(3) }, mk)
          : (p, e) => { let r = tf.rot + wrap(angle(o, p) - a0) * turn; if (e.shiftKey) r = Math.round(r / 15) * 15; setTransform(l.id, { rot: +r.toFixed(1) }, mk) }
      }
      const c = actorCtx(l as ActorLayer)!, inv = invert(c.m), off = { x: h.p.x - p0.x, y: h.p.y - p0.y }
      const local = (p: Pt) => apply(inv, { x: p.x + off.x, y: p.y + off.y })
      if (k.k === 'ik') return (p) => setPose(l.id, solveLimb(c.rig, c.view, c.pose, k.b1, k.b2, local(p)), mk)
      if (k.k === 'fk') return (p) => setPose(l.id, aimBone(c.rig, c.view, c.pose, k.b, local(p)), mk)
      if (k.k === 'fx') return () => {}
      return (p, e) => setPose(l.id, moveHip(c.rig, c.view, c.pose, local(p), !e.shiftKey), mk)
    }
    const move = (e: PointerEvent) => {
      const p = pos(e)
      if (drag) return drag(p, e)
      const h = hit(handles(), p)?.label ?? null
      if (h !== hover) { hover = h; dirty = true }
      ov.style.cursor = h ? 'grab' : get().sel?.type === 'camera' ? 'move' : 'default'
    }
    const up = () => { drag = null; dirty = true; endMerge() }
    const wheel = (e: WheelEvent) => {
      e.preventDefault(); if (get().playing) return
      const k = Math.exp(-e.deltaY * 0.0012)
      if (get().sel?.type === 'camera' && !e.ctrlKey) { const c = evalCamera(scene().camera, get().frame); setCamera({ zoom: +Math.min(12, Math.max(0.1, c.zoom * k)).toFixed(3) }, 'cam-wheel'); return }
      if (!get().free) return
      const p = pos(e), z = Math.min(8, Math.max(0.03, nav.z * k)), r = z / nav.z; nav.x = (p.x - W / 2) * (1 - r) + nav.x * r; nav.y = (p.y - H / 2) * (1 - r) + nav.y * r; nav.z = z; dirty = true
    }
    ov.addEventListener('pointerdown', down); ov.addEventListener('pointermove', move); ov.addEventListener('pointerup', up); ov.addEventListener('pointercancel', up); ov.addEventListener('wheel', wheel, { passive: false })
    const lost = (e: Event) => { e.preventDefault(); setError('Kartu grafis sempat berhenti. Tutup dan buka lagi project ini; pekerjaan lu sudah tersimpan.') }
    glc.addEventListener('webglcontextlost', lost)
    return () => { cancelAnimationFrame(raf); unsub(); ro.disconnect(); glc.removeEventListener('webglcontextlost', lost); stage.g.gl.getExtension('WEBGL_lose_context')?.loseContext() }
  }, [])

  return (
    <div className="stage" ref={wrapRef}>
      <canvas ref={glRef} /><canvas ref={ovRef} className="overlay" />
      {error && <p className="stage-error">{error}</p>}
      <div className="stage-tools seg" role="group" aria-label="Tampilan panggung">
        <button className={!free ? 'on' : ''} onClick={() => set({ free: false })}>Lewat kamera</button>
        <button className={free ? 'on' : ''} onClick={() => set({ free: true })} title="Lihat area di luar kamera. Alt+geser untuk memindah, scroll untuk zoom">Panggung bebas</button>
      </div>
      {hasFx && <div className="stage-tools seg right"><button className={mood ? 'on' : ''} aria-pressed={mood} onClick={() => set({ mood: !mood })} title="Matikan sebentar kalau panggung terlalu gelap untuk mengatur pose. Video tetap memakai efeknya">{mood ? 'Suasana tampil' : 'Suasana disembunyikan'}</button></div>}
    </div>
  )
}
const matK = (m: Mat) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]))

/** Geser pinggul. Telapak kaki tetap di tempat, jadi tokoh bisa jongkok atau condong (Shift = kaki ikut). */
export function moveHip(rig: ViewRig, view: ViewName, pose: Pose, target: Pt, lockFeet: boolean): Pose {
  const m = boneMatrices(rig, view, pose), now = pivotPos(rig, m, 'hip'), sg = view === 'back' ? -1 : 1
  let next: Pose = { ...pose, hx: Math.round(pose.hx + (target.x - now.x) * sg), hy: Math.round(pose.hy + target.y - now.y) }
  if (!lockFeet) return next
  for (const s of ['L', 'R'] as const) {
    const leg = `leg${s}` as Bone, shin = `shin${s}` as Bone, foot = `foot${s}` as Bone
    const before = (pose.r[leg] ?? 0) + (pose.r[shin] ?? 0) + (pose.r[foot] ?? 0)
    next = solveLimb(rig, view, next, leg, shin, tipPos(rig, m, shin))
    next.r[foot] = +wrap(before - (next.r[leg] ?? 0) - (next.r[shin] ?? 0)).toFixed(2) // telapak tetap rata
  }
  return next
}
