import { useCallback, useEffect, useRef, useState } from 'react'
import { BONE_LABEL, JOINT_LABEL, JOINTS, PIVOT, TIP, uid, VIEW_LABEL, VIEWS, type Asset, type Bone, type Character, type FaceRig, type Joint, type Part, type Pt, type ViewName, type ViewRig, type Viseme } from '../../shared/types'
import { faceAssets, useArt } from '../core/artface'
import { clearPockets, cutFigure, eraseArea, findFigures, snapToBackground, guessJoints, removeBackground, turnaround, type Img } from '../core/autocut'
import { emoLabel, EMOTIONS, emotionParams, type Face } from '../core/eval'
import { BROW_STYLES, drawFace, EYE_STYLES, MOUTH_STYLES } from '../core/face'
import { listItems } from '../core/faceart'
import { readFace, refHead, type Source } from '../core/faceimport'
import { busy } from '../core/library'
import { apply, dist, invert, mul, scale, translate, type Mat } from '../core/math'
import { autoBind, boneMatrices } from '../core/rig'
import { addArt, addPic, artPicture, asCanvas, canvasOf, pixels, sizeOf, toCanvas, type Pic, type Work, type WPart } from '../core/rigwork'
import { loadImage } from '../core/stage'
import { edit, fail, get, set, toast, useApp } from '../core/state'
import { Check, Dialog, Icon, IconBtn, Section, Slider } from './bits'
import { ArtPanel, EmoNames, FACE_PROMPT, SheetDialog, type SheetFile, type Works } from './FaceSheet'

const HEIGHT = 920 // tinggi tokoh dalam satuan wayang; sama untuk semua sudut
type Step = 'gambar' | 'sendi' | 'potong' | 'wajah' | 'gerak'
const STEPS: [Step, string][] = [['gambar', 'Gambar'], ['sendi', 'Sendi'], ['potong', 'Potongan'], ['wajah', 'Wajah'], ['gerak', 'Tes gerak']]
const png = (c: HTMLCanvasElement) => new Promise<Uint8Array>((ok, no) => c.toBlob((b) => (b ? b.arrayBuffer().then((a) => ok(new Uint8Array(a))) : no(new Error('Gambar potongan gagal disimpan.'))), 'image/png'))
const Zs = (view: ViewName): Partial<Record<Bone, number>> => { // urutan tumpuk awal per sudut
  const z: Partial<Record<Bone, number>> = { hip: 7, legL: 9, shinL: 10, footL: 8, legR: 12, shinR: 13, footR: 11, torso: 20, head: 40, armR: 50, foreR: 51, handR: 52, armL: 53, foreL: 54, handL: 55 }
  if (view === 'quarter' || view === 'side') Object.assign(z, { armL: 1, foreL: 2, handL: 3 })
  if (view === 'back') Object.assign(z, { armR: 1, foreR: 2, handR: 3, armL: 4, foreL: 5, handL: 6 })
  return z
}
export const AI_PROMPT = (view: ViewName | 'semua') => `Full body character of [describe the character: age, hair, clothes, colors], 2D cartoon style, flat colors, clean thick black outlines, ${view === 'semua' ? 'character turnaround sheet with four separate full-body figures side by side: front view, three-quarter view facing right, side profile facing right, back view, wide empty gap between figures' : { front: 'front view', quarter: 'three-quarter view facing right', side: 'side profile view facing right', back: 'back view' }[view]}, standing in A-pose, arms straight and held away from the body at 40 degrees, hands open, legs straight and slightly apart, neutral relaxed face, feet fully visible, plain solid white background, no shadow, no text, no props`

function defaultFace(fig: Img | null, J: Record<Joint, Pt>, view: ViewName): FaceRig {
  const hh = Math.max(20, J.neck.y - J.headTop.y), side = view === 'side', q = view === 'quarter', cx = (J.neck.x + J.headTop.x) / 2
  const face: FaceRig = { show: view !== 'back', z: 42, eyes: { x: cx + (side ? hh * 0.2 : q ? hh * 0.09 : 0), y: J.headTop.y + hh * 0.53 }, gap: side ? 0 : hh * (q ? 0.27 : 0.31), eyeSize: hh * 0.22, far: side ? 0 : q ? 0.76 : 1, squash: side ? 0.62 : q ? 0.94 : 1, mouth: { x: cx + (side ? hh * 0.24 : q ? hh * 0.1 : 0), y: J.headTop.y + hh * 0.82 }, mouthSize: hh * 0.28, cover: true, coverSize: 1, skin: '#d79a6b', brow: '#2a2130' }
  if (fig) { // warna kulit: warna paling sering di tengah wajah
    const count = new Map<number, number>(), x0 = Math.round(face.eyes.x - hh * 0.2), y0 = Math.round(face.eyes.y - hh * 0.05)
    for (let y = y0; y < y0 + hh * 0.35; y += 2) for (let x = x0; x < x0 + hh * 0.4; x += 2) { const i = (y * fig.width + x) * 4; if (x < 0 || y < 0 || x >= fig.width || y >= fig.height || fig.data[i + 3] < 200) continue; const key = ((fig.data[i] >> 3) << 10) | ((fig.data[i + 1] >> 3) << 5) | (fig.data[i + 2] >> 3); count.set(key, (count.get(key) ?? 0) + 1) }
    const best = [...count].sort((a, b) => b[1] - a[1])[0]?.[0]
    if (best !== undefined) face.skin = '#' + [best >> 10, (best >> 5) & 31, best & 31].map((v) => Math.min(255, v * 8 + 4).toString(16).padStart(2, '0')).join('')
  }
  return face
}
const mapFace = (f: FaceRig, p: (q: Pt) => Pt, k: number): FaceRig => {
  const box = <T extends { x: number; y: number; w: number; h: number }>(b: T): T => ({ ...b, ...p(b), w: b.w * k, h: b.h * k }), some = <T extends { x: number; y: number; w: number; h: number }>(b: T | undefined) => b && box(b)
  return { ...f, eyes: p(f.eyes), mouth: p(f.mouth), gap: f.gap * k, eyeSize: f.eyeSize * k, mouthSize: f.mouthSize * k, ...(f.clean && { clean: box(f.clean) }), ...(f.art && { art: { ...f.art, arts: f.art.arts.map((a) => ({ ...box(a), eyes: some(a.eyes), mouth: some(a.mouth), blink: some(a.blink) })) } }) }
}
const newWork = (raw: HTMLCanvasElement, view: ViewName): Work => ({ raw, holes: [], figs: [], pick: 0, tol: 26, joints: {} as Work['joints'], parts: [], face: {} as FaceRig, pics: new Map(), k: 1, ox: 0, oy: 0, thick: 1, armsOver: view === 'side', oneSide: view === 'side', dirty: true })
/** Lembar terakhir tiap tokoh, supaya sudut lain tidak perlu memilih file lagi. */
const memo = new Map<string, { body?: SheetFile; faces?: SheetFile[] }>()
const mapJoints = (J: Record<Joint, Pt>, p: (q: Pt) => Pt) => Object.fromEntries(JOINTS.map((n) => [n, p(J[n])])) as Record<Joint, Pt>

export function RigEditor() {
  const rig = useApp((s) => s.rig)!, project = useApp((s) => s.project)!
  const c = project.characters.find((x) => x.id === rig.characterId)!
  const [step, setStep] = useState<Step>('gambar'), [loading, setLoading] = useState(true), [, redraw] = useState(0)
  const work = useRef<Work | null>(null), cv = useRef<HTMLCanvasElement>(null), wrap = useRef<HTMLDivElement>(null)
  const [part, setPart] = useState<string | null>(null), [brush, setBrush] = useState<'add' | 'erase'>('add'), [size, setSize] = useState(24)
  const [wand, setWand] = useState(false), [prompt, setPrompt] = useState<false | 'badan' | 'wajah'>(false), [confirmLeave, setConfirm] = useState<null | (() => void)>(null)
  const [emo, setEmo] = useState('netral'), [talk, setTalk] = useState(false), [sheets, setSheets] = useState<SheetFile[] | null>(null), [mode, setMode] = useState(false), saved = memo.get(rig.characterId)
  const ui = useRef({ step, part, brush, size, wand, emo, talk, hover: null as string | null, cursor: null as Pt | null }); Object.assign(ui.current, { step, part, brush, size, wand, emo, talk })
  const cam = useRef<{ m: Mat; key: string }>({ m: [1, 0, 0, 1, 0, 0], key: '' })
  const refresh = useCallback(() => redraw((n) => n + 1), [])
  const touch = () => { if (work.current) work.current.dirty = true; refresh() }

  useEffect(() => { // muat sudut yang dipilih
    let ok = true; setLoading(true); work.current = null; setPart(null); cam.current.key = ''
    const v = c.views[rig.view]
    setEmo('netral'); setMode(!!(v && useArt(v.face)))
    if (!v) { setLoading(false); setStep('gambar'); refresh(); return }
    loadWork(v).then((w) => { if (ok) { work.current = w; setStep(w.fig ? 'potong' : 'wajah'); setLoading(false) } }, (e) => { fail(e); if (ok) setLoading(false) })
    return () => { ok = false }
  }, [rig.characterId, rig.view])

  // ---------- Kanvas ----------
  useEffect(() => {
    const canvas = cv.current!, box = wrap.current!, x = canvas.getContext('2d')!; let raf = 0
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw)
      const d = devicePixelRatio, W = box.clientWidth, H = box.clientHeight, w = work.current, u = ui.current
      if (canvas.width !== Math.round(W * d) || canvas.height !== Math.round(H * d)) { canvas.width = Math.round(W * d); canvas.height = Math.round(H * d); cam.current.key = '' }
      x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, W, H)
      if (!w) return
      const b = u.step === 'gambar' && w.sheet ? { x: 0, y: 0, w: w.sheet.width, h: w.sheet.height } : bounds(w, u.step === 'wajah')
      const key = [b.x, b.y, b.w, b.h, W, H, u.step === 'gerak'].join(); const pad = u.step === 'gerak' ? 0.72 : 0.9
      if (cam.current.key !== key) { const s = Math.min((W * pad) / b.w, (H * pad) / b.h); cam.current = { key, m: mul(translate(W / 2 - (b.x + b.w / 2) * s, H / 2 - (b.y + b.h / 2) * s), scale(s)) } }
      const m = cam.current.m, T = (q: Mat) => { const t = mul(scale(d), mul(m, q)); x.setTransform(...t) }, I: Mat = [1, 0, 0, 1, 0, 0], S = m[0]
      const at = (p: Pt) => apply(m, p)
      T(I)
      if (u.step === 'gambar') {
        if (sheetCanvas(w)) { x.drawImage(sheetCanvas(w)!, 0, 0); if (w.figs.length > 1) w.figs.forEach((f, i) => { x.lineWidth = (i === w.pick ? 3 : 1.5) / S; x.strokeStyle = i === w.pick ? '#ecaa48' : '#8d959c'; x.strokeRect(f.x - 6 / S, f.y - 6 / S, f.w + 12 / S, f.h + 12 / S) }) } else if (w.fig) x.drawImage(w.fig, 0, 0)
        else drawPose(x, T, w, {}, 'X', now)
        return
      }
      if (u.step === 'gerak') {
        const t = now / 1000, a = Math.sin(t * 2.1), e = Math.sin(t * 2.1 + 0.9)
        drawPose(x, T, w, { armL: -28 + a * 30, foreL: -30 + e * 28, handL: a * 12, armR: 28 + a * 30, foreR: 30 + e * 28, handR: a * 12, legL: a * 20, shinL: 12 + e * 12, legR: -a * 20, shinR: 12 - e * 12, head: a * 7, torso: a * 3 }, 'XADCBEXF'[Math.floor(t * 7) % 8] as Viseme, now); return
      }
      if (u.step === 'sendi') { x.globalAlpha = 0.85; if (w.fig) x.drawImage(w.fig, 0, 0); else for (const p of byZ(w)) x.drawImage(p.canvas, p.x, p.y, p.w, p.h); x.globalAlpha = 1 }
      if (u.step === 'potong') {
        const sel = w.parts.find((p) => p.id === u.part)
        for (const p of byZ(w)) { if (p.hidden) continue; x.globalAlpha = sel && sel !== p ? 0.16 : 1; x.drawImage(p.canvas, p.x, p.y, p.w, p.h) }
        x.globalAlpha = 1
        x.setTransform(d, 0, 0, d, 0, 0)
        if (sel && w.fig && u.cursor) { x.beginPath(); x.arc(u.cursor.x, u.cursor.y, u.size / 2, 0, 7); x.lineWidth = 1.5; x.strokeStyle = u.brush === 'add' ? '#9ccf8f' : '#e8604c'; x.stroke() }
        return
      }
      if (u.step === 'wajah') {
        const f: Face = { p: emotionParams(u.emo, 1), gx: 0, gy: 0, v: u.talk ? 'XDBXECFA'[Math.floor(now / 170) % 8] as Viseme : 'X', blink: now % 3300 < 140 ? 1 : 0, emo: u.emo }, art = artPicture(w, f); let done = !art && !w.face.show
        const face = () => { done = true; if (art) x.drawImage(art.canvas, art.x, art.y, art.w, art.h); else drawFace(x, w.face, f, w.face.clean && w.pics.get(w.face.clean.assetId)) }
        for (const p of byZ(w)) { if (art && p.bone === 'head') { if (!done) face(); continue } if (!art && !done && p.z > w.face.z) face(); if (!p.hidden) x.drawImage(p.canvas, p.x, p.y, p.w, p.h) }
        if (!done) face()
        x.setTransform(d, 0, 0, d, 0, 0)
        if (w.face.show && !art) for (const [n, p] of [['eyes', at(w.face.eyes)], ['mouth', at(w.face.mouth)]] as [string, Pt][]) { x.beginPath(); x.arc(p.x, p.y, 8, 0, 7); x.fillStyle = '#ecaa48'; x.fill(); x.lineWidth = 2; x.strokeStyle = '#1b1d20'; x.stroke(); label(x, p, n === 'eyes' ? 'Mata' : 'Mulut') }
        return
      }
      x.setTransform(d, 0, 0, d, 0, 0)
      const J = w.joints; x.lineWidth = 3; x.lineCap = 'round'
      for (const b of Object.keys(PIVOT) as Bone[]) { if (b === 'hip' || (w.oneSide && w.fig && b.length > 4 && b.endsWith('L')) || (w.oneSide && w.fig && ['armL', 'legL'].includes(b))) continue; const p = at(J[PIVOT[b]]), q = at(J[TIP[b]]); x.strokeStyle = b.endsWith('L') ? '#6fb1d8' : b.endsWith('R') ? '#ecaa48' : '#f5f3ee'; x.globalAlpha = 0.85; x.beginPath(); x.moveTo(p.x, p.y); x.lineTo(q.x, q.y); x.stroke(); x.globalAlpha = 1 }
      for (const n of JOINTS) { if (hiddenJoint(w, n)) continue; const p = at(J[n]), on = u.hover === n; x.beginPath(); x.arc(p.x, p.y, on ? 8 : 6, 0, 7); x.fillStyle = n.endsWith('L') ? '#6fb1d8' : n.endsWith('R') ? '#ecaa48' : '#f5f3ee'; x.fill(); x.lineWidth = 2; x.strokeStyle = '#1b1d20'; x.stroke(); if (on) label(x, p, JOINT_LABEL[n]) }
    }
    raf = requestAnimationFrame(draw)
    let drag: ((p: Pt, prev: Pt) => void) | null = null, prev: Pt = { x: 0, y: 0 }
    const pos = (e: PointerEvent): Pt => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
    const down = (e: PointerEvent) => {
      const w = work.current, u = ui.current; if (!w || e.button !== 0) return
      const p = pos(e), inv = invert(cam.current.m), q = apply(inv, p); canvas.setPointerCapture(e.pointerId); prev = p
      if (u.step === 'gambar' && u.wand && w.sheet) { const hit = snapToBackground(w.sheet, Array.from(w.raw!.getContext('2d')!.getImageData(0, 0, 1, 1).data), q, Math.max(5, w.sheet.height / 90)), hx = Math.round(hit.x), hy = Math.round(hit.y); if (hx < 0 || hy < 0 || hx >= w.sheet.width || hy >= w.sheet.height || w.sheet.data[(hy * w.sheet.width + hx) * 4 + 3] < 40) return; w.holes.push(hit); const keep = w.pick, n = w.figs.length; analyse(w, get().rig!.view); if (w.figs.length === n && w.pick !== keep) { w.pick = keep; useFigure(w, get().rig!.view) } touch(); return }
      if (u.step === 'gambar' && w.figs.length > 1) { const i = w.figs.findIndex((f) => q.x >= f.x && q.x <= f.x + f.w && q.y >= f.y && q.y <= f.y + f.h); if (i >= 0) { w.pick = i; useFigure(w, get().rig!.view); touch() } return }
      if (u.step === 'sendi') { const n = nearJoint(w, p); if (n) drag = (a) => { w.joints[n] = apply(inv, a); w.dirty = true } ; return }
      if (u.step === 'wajah' && w.face.show && !useArt(w.face)) { const n = dist(apply(cam.current.m, w.face.eyes), p) < dist(apply(cam.current.m, w.face.mouth), p) ? 'eyes' : 'mouth'; if (dist(apply(cam.current.m, w.face[n]), p) < 40) { const o = w.face[n]; drag = (a) => { const b = apply(inv, a); w.face = { ...w.face, [n]: { x: o.x + b.x - q.x, y: o.y + b.y - q.y } }; w.dirty = true } } return }
      if (u.step === 'potong') {
        const s = w.parts.find((k) => k.id === u.part)
        if (s && w.fig && !s.copy) { drag = (a, b) => paint(w, s, apply(inv, b), apply(inv, a), u.size / cam.current.m[0], u.brush); drag(p, p); return }
        const hit = byZ(w).reverse().find((k) => { if (k.hidden) return false; const a = ((q.x - k.x) / k.w) * k.canvas.width, b = ((q.y - k.y) / k.h) * k.canvas.height; return a >= 0 && b >= 0 && a < k.canvas.width && b < k.canvas.height && k.canvas.getContext('2d')!.getImageData(a, b, 1, 1).data[3] > 40 }); setPart(hit?.id ?? null)
      }
    }
    const move = (e: PointerEvent) => { const p = pos(e), u = ui.current; u.cursor = p; if (drag) { drag(p, prev); prev = p } else if (u.step === 'sendi' && work.current) { u.hover = nearJoint(work.current, p); canvas.style.cursor = u.hover ? 'grab' : 'default' } else canvas.style.cursor = (u.step === 'potong' && u.part) || (u.step === 'gambar' && u.wand) ? 'crosshair' : 'default' }
    const nearJoint = (w: Work, p: Pt) => { let r: Joint | null = null, bd = 18; for (const n of JOINTS) { if (hiddenJoint(w, n)) continue; const q = dist(apply(cam.current.m, w.joints[n]), p); if (q < bd) { bd = q; r = n } } return r }
    const up = () => { if (drag) { drag = null; refresh() } }
    const leave = () => { ui.current.cursor = null }
    canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointerleave', leave)
    return () => { cancelAnimationFrame(raf) }
  }, [])

  const readFile = async (f: { name: string; file: string }): Promise<SheetFile> => {
    const im = await loadImage({ id: '', name: f.name, kind: 'image', file: f.file, w: 1, h: 1 }), { w: iw, h: ih } = sizeOf(im), s = Math.min(1, 3000 / Math.max(iw, ih)), raw = canvasOf(iw * s, ih * s); raw.getContext('2d')!.drawImage(im, 0, 0, raw.width, raw.height); return { name: f.name, raw, tol: 26 }
  }
  const useSheet = (f: SheetFile) => { const w = newWork(f.raw, rig.view), old = work.current?.face; analyse(w, rig.view); if (old) w.face = { ...w.face, ...styleOf(old) }; work.current = w; cam.current.key = ''; setPart(null); setStep('gambar'); refresh() }
  const load = (paths?: string[]) => busy('Menyiapkan gambar…', async () => {
    const [f] = await window.api.importFiles('image', paths); if (!f) return
    const body = await readFile(f), n = listItems(removeBackground(pixels(body.raw), body.tol)).items.filter((i) => i.kind === 'kepala').length
    memo.set(c.id, { ...saved, body, faces: n > 1 ? [body] : saved?.faces }); useSheet(body)
  })
  // ---------- Wajah dari gambar ----------
  const loadFaces = (paths?: string[]) => busy('Menyiapkan gambar…', async () => { const l = await window.api.importFiles('image', paths); if (!l.length) return; const faces = await Promise.all(l.map(readFile)); memo.set(c.id, { ...memo.get(c.id), faces }); setSheets(faces) })
  /** Wayang tiap sudut: yang sedang dibuka, yang sudah tersimpan, dan yang bisa dibuat dari lembar yang sama. */
  const prepare = async (): Promise<{ works: Works; fresh: ViewName[] }> => {
    const works: Works = {}, fresh: ViewName[] = [], body = memo.get(c.id)?.body?.raw ?? sheets?.[0]?.raw
    for (const v of VIEWS) {
      const now = v === rig.view ? work.current : null, old = c.views[v]
      if (now?.fig) { if (!now.parts.length) doCut(now, v); works[v] = now }
      else if (old?.src) works[v] = await loadWork(old)
      else if (!old && body) { const t = newWork(body, v); analyse(t, v); if (!t.turn) continue; doCut(t, v); works[v] = t; fresh.push(v) }
      await new Promise((r) => setTimeout(r, 10))
    }
    return { works, fresh }
  }
  const applySheet = async (works: Works, list: Partial<Record<ViewName, Source[]>>, make: ViewName[]) => {
    const fresh = new Set(VIEWS.filter((v) => !c.views[v] && works[v] !== work.current)), done: string[] = [], used = new Set(Object.values(list).flat().map((s) => (s.kind === 'mulut' ? s.name : s)))
    for (const v of VIEWS) { const w = works[v]; if (!w || (fresh.has(v) && !make.includes(v)) || (!list[v] && !fresh.has(v))) continue; if (list[v]) addArt(w, v, list[v]!); await commit(c.id, v, w); w.dirty = false; done.push(VIEW_LABEL[v]) }
    setSheets(null); if (works[rig.view] && work.current !== works[rig.view]) work.current = works[rig.view]!; setMode(true); setEmo('netral'); setStep('wajah'); refresh(); const lost = [...used].filter((n) => typeof n === 'string' && !VIEWS.some((v) => works[v]?.face.art?.arts.some((a) => a.name === n))) as string[]
    toast(`${used.size - lost.length} gambar wajah terpasang.${lost.length ? ` ${lost.map(emoLabel).join(', ')} tidak terbaca, coba potong kotaknya lebih longgar.` : ''} Sudut yang sudah tersimpan: ${done.join(', ')}.`)
  }
  const cut = () => busy('Memotong…', async () => { await new Promise((r) => setTimeout(r, 30)); doCut(work.current!, rig.view); setPart(null); setStep('potong'); touch() })
  const go = (s: Step) => { const w = work.current; if (!w) return; if ((s === 'potong' || s === 'wajah' || s === 'gerak') && !w.parts.length) { cut().then(() => setStep(s)); return } setStep(s) }
  const save = () => busy('Menyimpan wayang…', async () => { const w = work.current!; if (!w.parts.length) doCut(w, rig.view); await commit(c.id, rig.view, w); w.dirty = false; toast(`Sudut ${VIEW_LABEL[rig.view]} tersimpan`); refresh() })
  const guard = (fn: () => void) => (work.current?.dirty ? setConfirm(() => fn) : fn())
  const w = work.current, sel = w?.parts.find((p) => p.id === part)
  const next = STEPS[STEPS.findIndex(([s]) => s === step) + 1]?.[0]
  const setFace = (f: Partial<FaceRig>) => { if (w) { w.face = { ...w.face, ...f }; touch() } }
  const order = (p: WPart, d: number) => { const l = byZ(w!), i = l.indexOf(p), o = l[i + d]; if (!o) return; const z = p.z; p.z = o.z; o.z = z; if (p.z === o.z) p.z += d * 0.01; touch() }

  return (
    <div className="rig" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); const f = [...e.dataTransfer.files].map(window.api.pathOf); if (f.length) load(f.slice(0, 1)) }}>
      <header className="rig-top">
        <button className="btn" onClick={() => guard(() => set({ rig: null }))}><Icon n="right" s={13} />Selesai</button>
        <input className="text title" aria-label="Nama tokoh" value={c.name} onChange={(e) => edit((p) => { p.characters.find((x) => x.id === c.id)!.name = e.target.value }, 'cname')} />
        <div className="seg" role="tablist" aria-label="Sudut">{VIEWS.map((v) => <button key={v} role="tab" aria-selected={rig.view === v} className={rig.view === v ? 'on' : ''} onClick={() => v !== rig.view && guard(() => set({ rig: { ...rig, view: v } }))}>{VIEW_LABEL[v]}{!c.views[v] && <i className="todo" title="Belum dibuat" />}</button>)}</div>
        <span className="grow" />
        <button className="btn primary" disabled={!w?.dirty || !w || (w.figs.length === 0 && !w.parts.length)} onClick={save}>Simpan sudut</button>
      </header>
      <nav className="rig-steps">{STEPS.map(([s, n], i) => <button key={s} className={step === s ? 'on' : ''} disabled={!w || ((s === 'sendi' || s === 'potong') && !w.fig && !w.parts.length)} onClick={() => go(s)}><b>{i + 1}</b>{n}</button>)}</nav>
      <div className="rig-canvas" ref={wrap}><canvas ref={cv} />
        {!w && !loading && <div className="drop"><h2>Gambar {VIEW_LABEL[rig.view].toLowerCase()} untuk {c.name}</h2><p>Satu gambar utuh, dari kepala sampai kaki. Lembar berisi beberapa sudut juga bisa, nanti tinggal pilih figurnya.</p>{saved?.body && <button className="btn primary" onClick={() => busy('Menyiapkan gambar…', async () => useSheet(saved.body!))}>Pakai lembar tadi</button>}<button className={'btn' + (saved?.body ? '' : ' primary')} onClick={() => load()}>Pilih gambar</button><button className="btn" onClick={() => setPrompt('badan')}>Prompt untuk AI generator</button></div>}
      </div>
      <aside className="inspector">
        {w && step === 'gambar' && <Section title="Gambar"><button className="btn" onClick={() => load()}>Ganti gambar</button>
          {w.raw ? <><Slider label="Hapus latar" min={0} max={90} step={1} value={w.tol} onChange={(v) => { w.tol = v; clearTimeout(tolTimer); tolTimer = setTimeout(() => { analyse(w, rig.view); refresh() }, 180); refresh() }} show={(v) => v.toFixed(0)} /><div className="row"><button className={'btn sm' + (wand ? ' active' : '')} aria-pressed={wand} onClick={() => setWand(!wand)}>Buang sisa latar</button>{w.holes.length > 0 && <button className="btn sm" onClick={() => { w.holes.pop(); analyse(w, rig.view); touch() }}>Batalkan satu</button>}</div>{wand && <p className="note">Klik area latar yang tertinggal, misalnya di antara kaki atau di bawah lengan.</p>}{!wand && w.figs.length > 1 && <p className="note">Ada {w.figs.length} figur. Klik figur untuk sudut {VIEW_LABEL[rig.view].toLowerCase()}.</p>}{w.figs.length === 0 && <p className="note warn">Figur tidak ditemukan. Turunkan nilai hapus latar.</p>}<button className="btn" onClick={() => { flipRaw(w); analyse(w, rig.view); touch() }}><Icon n="flip" s={14} />Balik kiri-kanan</button>{(rig.view === 'side' || rig.view === 'quarter') && <p className="hint">Untuk sudut ini tokoh harus menghadap ke kanan.</p>}</> : !w.fig && <p className="hint">Ini tokoh bawaan. Ganti gambarnya kalau mau memakai desain sendiri.</p>}
          <button className="btn" onClick={() => setPrompt('badan')}>Prompt untuk AI generator</button></Section>}
        {w?.fig && step === 'gambar' && saved?.faces && <Section title="Ekspresi wajah"><p className="hint">Lembar ini juga berisi gambar wajah. Bisa langsung dipasang, sekaligus membuat sudut lain dari lembar yang sama.</p><button className="btn" onClick={() => setSheets(saved.faces!)}>Pasang ekspresi dari lembar ini</button></Section>}
        {w && step === 'sendi' && <Section title="Titik sendi"><p className="hint">Geser tiap titik ke tengah sendinya: bahu, siku, pergelangan, pangkal paha, lutut, mata kaki. Di sinilah wayang akan menekuk.</p>
          <p className="legend"><i style={{ background: '#ecaa48' }} />Kanan tokoh <i style={{ background: '#6fb1d8' }} />Kiri tokoh</p>
          {w.fig && <><button className="btn" onClick={() => { w.joints = guessJoints(pixels(w.fig!), rig.view); touch() }}>Tebak ulang</button><CutOptions w={w} touch={touch} /></>}</Section>}
        {w && step === 'potong' && <>
          <Section title="Potongan" right={w.fig ? <button className="btn sm" onClick={cut}>Potong ulang</button> : undefined}>
            {w.fig && <CutOptions w={w} touch={touch} />}
            <ul className="parts">{byZ(w).reverse().map((p) => <li key={p.id} className={part === p.id ? 'on' : ''}><button className="pn" onClick={() => setPart(part === p.id ? null : p.id)}>{BONE_LABEL[p.bone]}{p.copy && <small> salinan</small>}</button><IconBtn n="up" s={13} label="Ke depan" onClick={() => order(p, 1)} /><IconBtn n="down" s={13} label="Ke belakang" onClick={() => order(p, -1)} /><IconBtn n={p.hidden ? 'eyeOff' : 'eye'} s={13} label="Tampilkan atau sembunyikan" on={p.hidden} onClick={() => { p.hidden = !p.hidden; touch() }} /></li>)}</ul>
          </Section>
          {sel && w.fig && !sel.copy && <Section title={`Kuas: ${BONE_LABEL[sel.bone]}`}><div className="seg fill"><button className={brush === 'add' ? 'on' : ''} onClick={() => setBrush('add')}>Tambah</button><button className={brush === 'erase' ? 'on' : ''} onClick={() => setBrush('erase')}>Hapus</button></div><Slider label="Ukuran" min={4} max={120} step={1} value={size} onChange={setSize} show={(v) => v.toFixed(0)} /><p className="hint">Tambah mengambil lagi gambar asli ke potongan ini. Hapus membuang bagian yang bukan miliknya.</p></Section>}
        </>}
        {w && step === 'wajah' && <>
          <Section title="Wajah">{(w.fig || w.face.art) && <div className="seg fill" role="tablist" aria-label="Sumber wajah"><button className={!mode ? 'on' : ''} aria-pressed={!mode} onClick={() => { setMode(false); if (w.face.art) setFace({ art: { ...w.face.art, on: false } }) }}>Digambar aplikasi</button><button className={mode ? 'on' : ''} aria-pressed={mode} onClick={() => { setMode(true); if (w.face.art) setFace({ art: { ...w.face.art, on: true } }) }}>Dari gambar</button></div>}
            {!mode && <Check label="Pakai wajah yang bisa berekspresi" value={w.face.show} onChange={(show) => setFace({ show })} />}
            {(mode ? !!useArt(w.face) : w.face.show) && <div className="row try">{!mode && <label className="fld">Coba ekspresi<select value={emo} onChange={(e) => setEmo(e.target.value)}>{Object.keys(EMOTIONS).map((e) => <option key={e} value={e}>{emoLabel(e)}</option>)}</select></label>}<Check label="Coba bicara" value={talk} onChange={setTalk} /></div>}</Section>
          {mode && <ArtPanel w={w} view={rig.view} sel={emo} setSel={setEmo} touch={touch} onAdd={() => loadFaces()} onPrompt={() => setPrompt('wajah')} again={saved?.faces && { n: saved.faces.length > 1 ? saved.faces.length : faceCount(saved.faces[0]), go: () => setSheets(saved.faces!) }} />}
          {!mode && w.face.show && <>
            <Section title="Gaya"><p className="hint">Gaya berlaku di semua sudut tokoh ini.</p>
              <div className="slots"><label className="fld">Mata<select value={w.face.eyeStyle ?? 'bulat'} onChange={(e) => setFace({ eyeStyle: e.target.value as FaceRig['eyeStyle'] })}>{EYE_STYLES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
                <label className="fld">Alis<select value={w.face.browStyle ?? 'biasa'} onChange={(e) => setFace({ browStyle: e.target.value as FaceRig['browStyle'] })}>{BROW_STYLES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
                <label className="fld">Mulut<select value={w.face.mouthStyle ?? 'biasa'} onChange={(e) => setFace({ mouthStyle: e.target.value as FaceRig['mouthStyle'] })}>{MOUTH_STYLES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label></div>
              {!['bulat', 'titik'].includes(w.face.eyeStyle ?? 'bulat') && <label className="fld inline">Warna mata<input type="color" value={w.face.iris ?? '#5a3a28'} onChange={(e) => setFace({ iris: e.target.value })} /></label>}
              {w.face.browStyle !== 'tanpa' && <label className="fld inline">Warna alis<input type="color" value={w.face.brow} onChange={(e) => setFace({ brow: e.target.value })} /></label>}
              {w.face.mouthStyle === 'bibir' && <label className="fld inline">Warna bibir<input type="color" value={w.face.lip ?? '#c0585a'} onChange={(e) => setFace({ lip: e.target.value })} /></label>}</Section>
            <Section title="Letak" right={w.fig ? <button className="btn sm" onClick={() => { w.face = { ...w.face, ...placeOf(w, rig.view) }; touch() }}>Tebak ulang</button> : undefined}><p className="hint">Geser titik Mata dan Mulut di gambar kalau belum pas.</p>
              <Slider label="Ukuran mata" min={0.08} max={0.45} value={w.face.eyeSize / headH(w)} onChange={(v) => setFace({ eyeSize: v * headH(w) })} show={(v) => (v * 100).toFixed(0)} />
              <Slider label="Jarak mata" min={0} max={0.7} value={w.face.gap / headH(w)} onChange={(v) => setFace({ gap: v * headH(w) })} show={(v) => (v * 100).toFixed(0)} />
              <Slider label="Mata jauh" min={0} max={1} value={w.face.far} onChange={(far) => setFace({ far })} show={(v) => (v * 100).toFixed(0)} />
              <Slider label="Ukuran mulut" min={0.1} max={0.6} value={w.face.mouthSize / headH(w)} onChange={(v) => setFace({ mouthSize: v * headH(w) })} show={(v) => (v * 100).toFixed(0)} />
              <Slider label="Pipih" min={0.4} max={1} value={w.face.squash} onChange={(squash) => setFace({ squash })} show={(v) => (v * 100).toFixed(0)} />
              <Check label="Hapus mata dan mulut asli di gambar" value={w.face.cover} onChange={(cover) => setFace({ cover })} />
              {w.face.cover && w.fig && <Check label="Hapus dengan kotak warna kulit" value={!w.face.clean} onChange={(box) => { if (box) setFace({ clean: undefined }); else { w.face = { ...w.face, clean: placeOf(w, rig.view).clean }; touch() } }} />}
              {w.face.cover && !w.face.clean && <><Slider label="Luas tutup" min={0.5} max={2} value={w.face.coverSize} onChange={(coverSize) => setFace({ coverSize })} show={(v) => (v * 100).toFixed(0)} /><label className="fld inline">Warna kulit<input type="color" value={w.face.skin} onChange={(e) => setFace({ skin: e.target.value })} /></label></>}</Section></>}
          <EmoNames />
        </>}
        {w && step === 'gerak' && <Section title="Tes gerak"><p className="hint">Perhatikan sendi saat menekuk. Kalau ada celah atau potongan nyangkut, balik ke Sendi untuk menggeser titiknya, atau ke Potongan untuk merapikan dengan kuas.</p><p className="hint">Kalau sudah pas, klik Simpan sudut.</p></Section>}
        {w && next && (w.fig || w.parts.length > 0) && <button className="btn primary next" onClick={() => go(next)}>Lanjut: {STEPS.find(([s]) => s === next)![1]}</button>}
      </aside>
      {prompt && <PromptDialog view={rig.view} first={prompt === 'wajah' ? 'wajah' : 'semua'} onClose={() => setPrompt(false)} />}
      {sheets && <SheetDialog files={sheets} view={rig.view} prepare={prepare} onApply={applySheet} onClose={() => setSheets(null)} />}
      {confirmLeave && <Dialog title="Sudut ini belum disimpan" onClose={() => setConfirm(null)}><div className="body"><p>Perubahan di sudut {VIEW_LABEL[rig.view]} akan hilang kalau tidak disimpan.</p><div className="row end"><button className="btn" onClick={() => { const f = confirmLeave; setConfirm(null); f() }}>Buang perubahan</button><button className="btn primary" onClick={async () => { const f = confirmLeave; setConfirm(null); await save(); if (!work.current?.dirty) f() }}>Simpan</button></div></div></Dialog>}
    </div>
  )
}
let tolTimer: ReturnType<typeof setTimeout>
const CutOptions = ({ w, touch }: { w: Work; touch: () => void }) => <>
  <Check label="Lengan menempel di depan badan" value={w.armsOver} onChange={(v) => { w.armsOver = v; touch() }} />
  {w.armsOver && <Slider label="Tebal lengan" min={0.5} max={2} value={w.thick} onChange={(v) => { w.thick = v; touch() }} show={(v) => (v * 100).toFixed(0) + '%'} />}
  <Check label="Salin tangan dan kaki ke sisi jauh" value={w.oneSide} onChange={(v) => { w.oneSide = v; touch() }} />
</>
function PromptDialog({ view, first, onClose }: { view: ViewName; first: 'semua' | 'wajah'; onClose: () => void }) {
  const [v, setV] = useState<ViewName | 'semua' | 'wajah'>(first), text = v === 'wajah' ? FACE_PROMPT : AI_PROMPT(v)
  return <Dialog title="Prompt untuk AI image generator" onClose={onClose} wide><div className="body"><div className="seg"><button className={v === 'semua' ? 'on' : ''} onClick={() => setV('semua')}>Empat sudut sekaligus</button><button className={v !== 'semua' && v !== 'wajah' ? 'on' : ''} onClick={() => setV(view)}>Hanya {VIEW_LABEL[view].toLowerCase()}</button><button className={v === 'wajah' ? 'on' : ''} onClick={() => setV('wajah')}>Lembar ekspresi</button></div><textarea className="text" rows={v === 'wajah' ? 10 : 7} readOnly value={text} /><p className="hint">{v === 'wajah' ? 'Lampirkan gambar tokohmu waktu memakai prompt ini supaya wajahnya sama. Paling penting: urutan ekspresinya, leher tidak tertutup tangan, dan ada jarak antar gambar.' : 'Ganti bagian dalam kurung siku. Paling penting: lengan terbuka menjauhi badan, latar polos, dan kaki terlihat utuh. Potongannya jauh lebih rapi.'}</p><div className="row end"><button className="btn primary" onClick={() => { navigator.clipboard.writeText(text).then(() => toast('Prompt disalin'), fail); onClose() }}>Salin prompt</button></div></div></Dialog>
}

// ---------- Data kerja ----------
const STYLE = ['eyeStyle', 'iris', 'browStyle', 'mouthStyle', 'lip', 'brow'] as const
const styleOf = (f: FaceRig): Partial<FaceRig> => Object.fromEntries(STYLE.filter((k) => k !== 'brow' && f[k] !== undefined).map((k) => [k, f[k]]))
const counts = new WeakMap<HTMLCanvasElement, number>()
const faceCount = (f: SheetFile) => { let n = counts.get(f.raw); if (n === undefined) counts.set(f.raw, (n = Math.max(1, listItems(removeBackground(pixels(f.raw), f.tol)).items.filter((i) => i.kind === 'kepala').length))); return n }
/** Letak mata dan mulut dibaca dari gambar, plus potongan kulit bersih untuk menutup yang asli. */
function placeOf(w: Work, view: ViewName): Partial<FaceRig> {
  const im = pixels(w.fig!), base = defaultFace(im, w.joints, view); if (view === 'back') return base
  const r = readFace(refHead(im, w.joints, () => 255), base, view); return { ...r.face, clean: r.clean ? addPic(w, r.clean) : undefined }
}
const byZ = (w: Work) => [...w.parts].sort((a, b) => a.z - b.z)
const headH = (w: Work) => Math.max(1, w.joints.neck.y - w.joints.headTop.y)
const hiddenJoint = (w: Work, n: Joint) => !!w.fig && w.oneSide && n.endsWith('L')
const label = (x: CanvasRenderingContext2D, p: Pt, t: string) => { x.font = '12px "Segoe UI Variable Text","Segoe UI",sans-serif'; const w = x.measureText(t).width + 12; x.fillStyle = 'rgba(20,22,25,.92)'; x.beginPath(); x.roundRect(p.x + 13, p.y - 11, w, 22, 4); x.fill(); x.fillStyle = '#f5f3ee'; x.fillText(t, p.x + 19, p.y + 4) }
function bounds(w: Work, head: boolean) {
  if (head) { const h = headH(w), t = w.joints.headTop; return { x: t.x - h * 0.75, y: t.y - h * 0.25, w: h * 1.5, h: h * 1.5 } }
  if (w.fig) return { x: 0, y: 0, w: w.fig.width, h: w.fig.height }
  const J = Object.values(w.joints), x0 = Math.min(...J.map((p) => p.x)) - 60, y0 = Math.min(...J.map((p) => p.y)) - 60
  return { x: x0, y: y0, w: Math.max(...J.map((p) => p.x)) + 60 - x0, h: Math.max(...J.map((p) => p.y)) + 40 - y0 }
}
const sheets = new WeakMap<Img, HTMLCanvasElement>()
const sheetCanvas = (w: Work) => { if (!w.sheet) return null; let c = sheets.get(w.sheet); if (!c) sheets.set(w.sheet, (c = toCanvas(w.sheet))); return c }
function analyse(w: Work, view: ViewName) {
  w.sheet = removeBackground(pixels(w.raw!), w.tol); for (const q of w.holes) eraseArea(w.sheet, q.x, q.y, Math.max(12, w.tol)); const r = findFigures(w.sheet); w.figs = r.figs; w.label = r.label
  const turn = turnaround(r.figs); w.turn = !!turn[VIEWS.indexOf(view)] // lembar beberapa sudut: tebak urutan depan, 3/4, samping, belakang
  const pref = w.turn ? r.figs.indexOf(turn[VIEWS.indexOf(view)]) : w.pick
  w.pick = Math.min(Math.max(0, pref), Math.max(0, r.figs.length - 1)); if (r.figs.length) useFigure(w, view); else { w.fig = undefined; w.parts = [] }
}
function flipRaw(w: Work) { const c = canvasOf(w.raw!.width, w.raw!.height), x = c.getContext('2d')!; x.translate(c.width, 0); x.scale(-1, 1); x.drawImage(w.raw!, 0, 0); w.raw = c; w.holes = w.holes.map((p) => ({ x: c.width - 1 - p.x, y: p.y })) }
function useFigure(w: Work, view: ViewName) {
  const f = w.figs[w.pick], s = w.sheet!, ids = new Set(f.ids), out = new ImageData(f.w, f.h)
  for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) { const i = (y + f.y) * s.width + x + f.x, near = w.label![i] || s.data[i * 4 + 3] < 40; if (w.label![i] ? ids.has(w.label![i]) : near) { const o = (y * f.w + x) * 4; out.data.set(s.data.subarray(i * 4, i * 4 + 4), o) } }
  let c = toCanvas(out as Img); const k = Math.min(1, 1600 / f.h)
  if (k < 1) { const n = canvasOf(f.w * k, f.h * k), x = n.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, n.width, n.height); c = n }
  w.fig = c; w.figAsset = undefined; const im = pixels(c); w.joints = guessJoints(im, view); if (w.raw && clearPockets(im, w.joints, Array.from(w.raw.getContext('2d')!.getImageData(0, 0, 1, 1).data))) c.getContext('2d')!.putImageData(new ImageData(im.data as Uint8ClampedArray<ArrayBuffer>, im.width, im.height), 0, 0); w.face = defaultFace(im, w.joints, view); w.face = { ...w.face, ...placeOf(w, view) }; w.parts = []
  w.k = HEIGHT / c.height
}
function doCut(w: Work, view: ViewName) {
  const im = pixels(w.fig!), J = w.joints, W = w.fig!.width, H = w.fig!.height
  if (w.oneSide) for (const n of JOINTS) if (n.endsWith('L')) J[n] = { x: J[(n.slice(0, -1) + 'R') as Joint].x + H * 0.012, y: J[(n.slice(0, -1) + 'R') as Joint].y }
  const r = cutFigure(im, J, w), z = Zs(view), fill = r.fill && toCanvas(r.fill), hasFace = w.parts.length > 0
  w.parts = []
  for (const [bone, mask] of r.masks) {
    const g = canvasOf(r.gw, r.gh), d = new ImageData(r.gw, r.gh); let any = false; const jaw = bone === 'torso' ? Math.round((J.neck.y - (J.neck.y - J.headTop.y) * 0.06) / r.k) * r.gw : 0 // badan tidak melebar ke garis rahang dan rambut
    for (let i = 0; i < mask.length; i++) { let v = mask[i]; if (!v && i >= jaw && !(fill && /^(arm|fore|hand)/.test(bone))) { const x = i % r.gw; v = (x > 0 && mask[i - 1]) || (x < r.gw - 1 && mask[i + 1]) || mask[i - r.gw] || mask[i + r.gw] || 0 } if (v) { d.data[i * 4 + 3] = 255; any = true } }
    if (!any) continue
    g.getContext('2d')!.putImageData(d, 0, 0)
    const c = canvasOf(W, H), x = c.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'
    x.drawImage(g, 0, 0, r.gw * r.k, r.gh * r.k); x.globalCompositeOperation = 'source-in'; x.drawImage(w.fig!, 0, 0)
    if (fill && !/^(arm|fore|hand)/.test(bone)) { // tambalan di balik lengan
      const p = canvasOf(W, H), y = p.getContext('2d')!; y.drawImage(g, 0, 0, r.gw * r.k, r.gh * r.k); y.globalCompositeOperation = 'source-in'; y.drawImage(fill, 0, 0, r.gw * r.k, r.gh * r.k); x.globalCompositeOperation = 'source-over'; x.drawImage(p, 0, 0)
    }
    w.parts.push({ id: uid(), bone, canvas: c, x: 0, y: 0, w: W, h: H, z: z[bone]!, touched: true })
  }
  if (w.oneSide) addCopies(w, z)
  if (!hasFace) w.face = { ...w.face, z: z.head! + 2 }
}
function addCopies(w: Work, z: ReturnType<typeof Zs>) {
  const off = w.joints.shoulderL.x - w.joints.shoulderR.x
  for (const p of [...w.parts]) if (p.bone.endsWith('R') && !p.copy) { const b = (p.bone.slice(0, -1) + 'L') as Bone; w.parts.push({ ...p, id: uid(), bone: b, x: p.x + off, z: z[b]!, shade: 0.8, copy: true }) }
}
function paint(w: Work, p: WPart, a: Pt, b: Pt, size: number, mode: 'add' | 'erase') {
  const x = p.canvas.getContext('2d')!, sx = p.canvas.width / p.w; x.save(); x.setTransform(sx, 0, 0, sx, -p.x * sx, -p.y * sx)
  const n = Math.max(1, Math.ceil(dist(a, b) / (size * 0.2)))
  x.beginPath(); for (let i = 0; i <= n; i++) { const q = { x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }; x.moveTo(q.x + size / 2, q.y); x.arc(q.x, q.y, size / 2, 0, 7) }
  if (mode === 'erase') { x.globalCompositeOperation = 'destination-out'; x.fill() } else { x.clip(); x.globalCompositeOperation = 'destination-over'; x.drawImage(w.fig!, 0, 0) }
  x.restore(); p.touched = true; w.dirty = true
}
function toRig(w: Work, view: ViewName): ViewRig {
  if (w.fig) { w.ox = w.joints.hip.x; w.oy = w.fig.height }
  const u = (p: Pt): Pt => ({ x: +((p.x - w.ox) * w.k).toFixed(2), y: +((p.y - w.oy) * w.k).toFixed(2) })
  const r: ViewRig = { joints: mapJoints(w.joints, u), bind: {}, parts: [], face: mapFace(w.face, u, w.k) }
  if (w.fig) r.bind = autoBind(r, view)
  return r
}
/** Gambar wayang dengan pose tertentu langsung di kanvas editor. */
function drawPose(x: CanvasRenderingContext2D, T: (m: Mat) => void, w: Work, r: Partial<Record<Bone, number>>, v: Viseme, now: number) {
  const view = get().rig!.view, rig = toRig(w, view), bones = boneMatrices(rig, view, { r, hx: 0, hy: 0 }), out = mul(translate(w.ox, w.oy), scale(1 / w.k)), inn = invert(out)
  const f: Face = { p: emotionParams('netral', 1), gx: 0, gy: 0, v, blink: now % 3300 < 140 ? 1 : 0, emo: 'netral' }, art = artPicture(w, f)
  let done = !art && !w.face.show; const face = () => { done = true; T(mul(out, mul(bones.head, inn))); if (art) x.drawImage(art.canvas, art.x, art.y, art.w, art.h); else drawFace(x, w.face, f, w.face.clean && w.pics.get(w.face.clean.assetId)) }
  for (const p of byZ(w)) { if (art && p.bone === 'head') { if (!done) face(); continue } if (!art && !done && p.z > w.face.z) face(); if (p.hidden) continue; T(mul(out, mul(bones[p.bone], inn))); x.filter = p.shade ? `brightness(${p.shade})` : 'none'; x.drawImage(p.canvas, p.x, p.y, p.w, p.h); x.filter = 'none' }
  if (!done) face()
}
async function loadWork(v: ViewRig): Promise<Work> {
  const assets = new Map(get().project!.assets.map((a) => [a.id, a])), src = v.src && assets.get(v.src.assetId), k = v.src?.k ?? 1, ox = v.src?.ox ?? 0, oy = v.src?.oy ?? 0, px = (p: Pt): Pt => ({ x: p.x / k + ox, y: p.y / k + oy })
  let fig: HTMLCanvasElement | undefined
  if (src) { const im = await loadImage(src); fig = canvasOf(src.w, src.h); fig.getContext('2d', { willReadFrequently: true })!.drawImage(im, 0, 0) }
  const parts = await Promise.all(v.parts.map(async (p): Promise<WPart> => {
    const a = assets.get(p.assetId)!, im = await loadImage(a), at = px(p), W = p.w / k, H = p.h / k, copy = !!fig && p.bone.endsWith('L') && p.shade === 0.8
    if (fig && !copy) { const c = canvasOf(fig.width, fig.height); c.getContext('2d', { willReadFrequently: true })!.drawImage(im, at.x, at.y, W, H); return { id: p.id, bone: p.bone, canvas: c, x: 0, y: 0, w: fig.width, h: fig.height, z: p.z, shade: p.shade, hidden: p.hidden, assetId: p.assetId, touched: false } }
    const c = 'naturalWidth' in im ? canvasOf(im.naturalWidth, im.naturalHeight) : canvasOf(im.width, im.height); c.getContext('2d')!.drawImage(im, 0, 0)
    return { id: p.id, bone: p.bone, canvas: c, x: at.x, y: at.y, w: W, h: H, z: p.z, shade: p.shade, hidden: p.hidden, assetId: p.assetId, touched: false, copy }
  }))
  const oneSide = parts.some((p) => p.copy), pics = new Map<string, Pic>()
  await Promise.all(faceAssets(v.face).map(async (id) => { const a = assets.get(id); if (a) pics.set(id, await loadImage(a)) }))
  return { holes: [], figs: [], pick: 0, tol: 26, fig, figAsset: src?.id, joints: mapJoints(v.joints, px), parts, pics, face: mapFace(v.face, px, 1 / k), k, ox, oy, thick: 1, armsOver: oneSide, oneSide, dirty: false }
}
async function commit(cid: string, view: ViewName, w: Work) {
  if (w.oneSide && w.fig) { const z = new Map(w.parts.filter((p) => p.copy).map((p) => [p.bone, p])); w.parts = w.parts.filter((p) => !p.copy); addCopies(w, Zs(view)); for (const p of w.parts) if (p.copy) { const o = z.get(p.bone); if (o) { p.z = o.z; p.hidden = o.hidden } } }
  const r = toRig(w, view), name = get().project!.characters.find((c) => c.id === cid)!.name, fresh: Asset[] = [], saved = new Map<HTMLCanvasElement, Omit<Part, 'id' | 'bone' | 'z'>>()
  if (w.fig) {
    if (!w.figAsset) { const id = uid(); fresh.push({ id, name: `${name} ${view} asli`, kind: 'part', file: await window.api.writeAsset(`${name}-${view}-asli.png`, await png(w.fig)), w: w.fig.width, h: w.fig.height }); w.figAsset = id }
    r.src = { assetId: w.figAsset, k: w.k, ox: w.ox, oy: w.oy }
  } else r.bind = get().project!.characters.find((c) => c.id === cid)!.views[view]?.bind ?? {}
  const old = get().project!.characters.find((c) => c.id === cid)!.views[view]
  for (const p of w.parts) {
    const pos = (x: number, y: number, W: number, H: number) => ({ x: (x - w.ox) * w.k, y: (y - w.oy) * w.k, w: W * w.k, h: H * w.k })
    let a = saved.get(p.canvas)
    if (!a) {
      const prev = !p.touched && old?.parts.find((q) => q.id === p.id)
      if (prev) a = { assetId: prev.assetId, x: prev.x, y: prev.y, w: prev.w, h: prev.h }
      else {
        const b = opaque(p.canvas); if (!b) continue
        const c = canvasOf(b.w, b.h); c.getContext('2d')!.drawImage(p.canvas, -b.x, -b.y); const id = uid()
        fresh.push({ id, name: `${name} ${BONE_LABEL[p.bone]}`, kind: 'part', file: await window.api.writeAsset(`${name}-${view}-${p.bone}.png`, await png(c)), w: b.w, h: b.h }); a = { assetId: id, ...pos(b.x, b.y, b.w, b.h) }
      }
      saved.set(p.canvas, a)
    }
    r.parts.push({ ...a, id: p.id, bone: p.bone, z: p.z, shade: p.shade, hidden: p.hidden, x: a.x + (p.copy ? (w.joints.shoulderL.x - w.joints.shoulderR.x) * w.k : 0) }); p.touched = false
  }
  const have = new Set(get().project!.assets.map((a) => a.id)), title = new Map((r.face.art?.arts ?? []).flatMap((a) => [[a.assetId, emoLabel(a.name)], ...(a.blink ? [[a.blink.assetId, emoLabel(a.name) + ' kedip']] : [])] as [string, string][]))
  for (const id of new Set(faceAssets(r.face))) { const pic = w.pics.get(id); if (have.has(id) || !pic) continue; const cv = asCanvas(pic); fresh.push({ id, name: `${name} ${title.get(id) ?? 'kulit wajah'}`, kind: 'part', file: await window.api.writeAsset(`${name}-${view}-wajah.png`, await png(cv)), w: cv.width, h: cv.height }) }
  edit((p) => {
    p.assets.push(...fresh); const ch = p.characters.find((c) => c.id === cid) as Character; ch.views[view] = r
    if (view !== 'back') for (const v of VIEWS) if (v !== view && v !== 'back' && ch.views[v]) for (const k of STYLE) (ch.views[v]!.face as unknown as Record<string, unknown>)[k] = r.face[k] // gaya mata, alis, dan mulut sama di semua sudut
  })
}
function opaque(c: HTMLCanvasElement) {
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 3) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  if (x1 < 0) return null
  x0 = Math.max(0, x0 - 2); y0 = Math.max(0, y0 - 2); return { x: x0, y: y0, w: Math.min(c.width, x1 + 3) - x0, h: Math.min(c.height, y1 + 3) - y0 }
}
