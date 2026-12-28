import { useEffect, useMemo, useRef, useState } from 'react'
import { clipDur, clipIn, VIEW_LABEL, type EmotionKey, type KeyBase, type Layer, type MouthKey, type TrackName, type ViewKey } from '../../shared/types'
import { emoLabel } from '../core/eval'
import { FX, fxEnd } from '../core/fx'
import { stop, toggle } from '../core/player'
import { addKeyAt, addSub, CAMERA, endMerge, get, goto, moveKeys, moveLayer, patchAudio, patchFx, patchLayer, patchSub, scene, set, toast, tracksOf, useApp, type KeyRef } from '../core/state'
import { Icon, IconBtn, useSize } from './bits'

const RULER = 26, ROW = 24, AUDIO = 44
const TRACK_LABEL: Record<TrackName, string> = { transform: 'Posisi', pose: 'Pose', view: 'Sudut', emotion: 'Emosi', mouth: 'Mulut', camera: 'Kamera' }
type Row = { y: number; h: number } & ({ t: 'audio'; id: string } | { t: 'sub' } | { t: 'mood' } | { t: 'fx'; id: string } | { t: 'track'; layer: string; track: TrackName } | { t: 'layer'; layer: Layer })
const MOUTH_COLOR: Record<string, string> = { X: '#4a5057', A: '#b65d4d', B: '#7f8f6a', C: '#a58e4a', D: '#d08a3c', E: '#7b86b8', F: '#8f6ea8', G: '#4f94a0', H: '#6b9a86' }

const peakCache = new Map<string, Uint8Array | null>()
const time = (f: number, fps: number) => { const s = f / fps; return `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}` }

export function Timeline() {
  const project = useApp((s) => s.project)!, sel = useApp((s) => s.sel), playing = useApp((s) => s.playing), range = useApp((s) => s.range), frame = useApp((s) => s.frame)
  const s = scene(project)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [ref, size] = useSize<HTMLDivElement>()
  const cv = useRef<HTMLCanvasElement>(null)
  const view = useRef({ pxf: 0, x: 0 }), shown = useRef(s.id)
  useEffect(() => { window.__tl = () => ({ ...view.current }) }, []) // dipakai tes otomatis
  if (shown.current !== s.id) { shown.current = s.id; view.current = { pxf: 0, x: 0 } } // adegan lain: tampilkan dari awal, selebar layar
  const [, bump] = useState(0)

  const rows = useMemo(() => {
    const out: Row[] = []; let y = 0
    const add = (h: number, r: any) => { out.push({ y, h, ...r }); y += h }
    for (const a of s.audio) add(AUDIO, { t: 'audio', id: a.id })
    add(ROW + 2, { t: 'sub' }); add(ROW + 2, { t: 'track', layer: CAMERA, track: 'camera' }); add(ROW + 2, { t: 'mood' })
    if (sel?.type === 'fx') for (const x of s.fx ?? []) add(ROW, { t: 'fx', id: x.id })
    for (const l of [...s.layers].reverse()) {
      add(ROW + 2, { t: 'layer', layer: l })
      if (open[l.id] ?? (sel?.type === 'layer' && sel.id === l.id)) for (const t of Object.keys(l.tracks) as TrackName[]) add(ROW, { t: 'track', layer: l.id, track: t })
    }
    return { list: out, h: y }
  }, [s, open, sel])
  const rowsRef = useRef(rows); rowsRef.current = rows
  const drawRef = useRef(() => {})
  const width = Math.max(50, size.w - 210)
  if (!view.current.pxf && width > 60) view.current.pxf = Math.max(0.05, (width - 30) / s.length)

  useEffect(() => {
    drawRef.current = () => {
      const c = cv.current, p = get().project; if (!c || !p || !(view.current.pxf > 0)) return
      const d = devicePixelRatio, W = width, H = RULER + rows.h + 8, v = view.current
      if (c.width !== Math.round(W * d) || c.height !== Math.round(H * d)) { c.width = Math.round(W * d); c.height = Math.round(H * d) }
      const x = c.getContext('2d')!; x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, W, H)
      x.font = '11px "Segoe UI Variable Text","Segoe UI",sans-serif'; x.textBaseline = 'middle'
      const X = (f: number) => (f - v.x) * v.pxf, st = get(), sc = scene(p)
      x.fillStyle = '#202327'; x.fillRect(X(sc.length), 0, W, H)
      if (st.range) { x.fillStyle = 'rgba(111,177,216,.13)'; x.fillRect(X(st.range[0]), 0, (st.range[1] - st.range[0]) * v.pxf, H) }
      // penggaris
      const steps = [1, 2, 5, 10, p.fps, p.fps * 2, p.fps * 5, p.fps * 10, p.fps * 30, p.fps * 60, p.fps * 300]
      const step = steps.find((q) => q * v.pxf >= 58) ?? p.fps * 600, sub = steps.filter((q) => q < step && q * v.pxf >= 7 && step % q === 0)[0]
      if (sub) { x.fillStyle = '#4a5057'; for (let f = Math.ceil(v.x / sub) * sub; X(f) < W; f += sub) x.fillRect(X(f), RULER - 6, 1, 5) }
      for (let f = Math.floor(v.x / step) * step; X(f) < W; f += step) { x.fillStyle = '#6a7178'; x.fillRect(X(f), RULER - 11, 1, 10); x.fillStyle = '#a7adb3'; x.fillText(step >= p.fps ? time(f, p.fps).replace(/\.00$/, '') : String(f), X(f) + 4, 9) }
      const picked = new Set(st.keys.map((k) => `${k.layer}|${k.track}|${k.f}`))
      const diamond = (cx: number, cy: number, r: number, on: boolean) => { x.beginPath(); x.moveTo(cx, cy - r); x.lineTo(cx + r, cy); x.lineTo(cx, cy + r); x.lineTo(cx - r, cy); x.closePath(); x.fillStyle = on ? '#ffffff' : '#ecaa48'; x.fill(); x.lineWidth = 1; x.strokeStyle = '#17191c'; x.stroke() }
      for (const r of rows.list) {
        const y = RULER + r.y, my = y + r.h / 2
        const active = (r.t === 'audio' && st.sel?.type === 'audio' && st.sel.id === r.id) || (r.t === 'track' && r.layer === CAMERA && st.sel?.type === 'camera') || (r.t === 'layer' && st.sel?.type === 'layer' && st.sel.id === r.layer.id) || (r.t === 'sub' && st.sel?.type === 'sub') || (r.t === 'mood' && st.sel?.type === 'fx' && !st.sel.id) || (r.t === 'fx' && st.sel?.type === 'fx' && st.sel.id === r.id)
        x.fillStyle = active ? 'rgba(236,170,72,.09)' : r.t === 'layer' ? 'rgba(255,255,255,.035)' : 'transparent'; x.fillRect(0, y, W, r.h)
        x.fillStyle = '#1b1d20'; x.fillRect(0, y + r.h - 1, W, 1)
        if (r.t === 'audio') {
          const a = sc.audio.find((q) => q.id === r.id), as = a && p.assets.find((q) => q.id === a.assetId); if (!a || !as) continue
          const x0 = X(a.start), w = clipDur(a, as) * p.fps * v.pxf, skip = clipIn(a) * 100
          x.fillStyle = active ? '#3f6272' : '#344b57'; x.beginPath(); x.roundRect(x0, y + 3, w, r.h - 7, 4); x.fill()
          const pk = peakCache.get(as.file)
          if (pk === undefined) { peakCache.set(as.file, null); window.api.peaks(as.file).then((q) => { peakCache.set(as.file, q.data); drawRef.current() }, () => {}) }
          if (pk) {
            x.fillStyle = '#9cc6d6'; const a0 = Math.max(0, x0), a1 = Math.min(W, x0 + w), k = 100 / (p.fps * v.pxf)
            for (let i = a0; i < a1; i++) { let m = 0; const q0 = Math.floor(skip + (i - x0) * k), q1 = Math.max(q0 + 1, Math.floor(skip + (i + 1 - x0) * k)); for (let q = q0; q < q1; q++) if (pk[q] > m) m = pk[q]; const h = ((m / 255) ** 1.6) * (r.h - 11) * Math.min(1, 0.3 + a.gain * 0.7); x.fillRect(i, y + (r.h - 1) / 2 - h / 2, 1, Math.max(1, h)) }
          }
          x.save(); x.beginPath(); x.rect(Math.max(0, x0), y, Math.max(0, w - 4), r.h); x.clip(); x.fillStyle = '#eef3f5'; x.shadowColor = '#22323a'; x.shadowBlur = 3; x.fillText(a.name, Math.max(4, x0 + 7), y + 12); x.restore()
          continue
        }
        const block = (f0: number, f1: number, fill: string, label: string, on: boolean, h = r.h - 7) => {
          const x0 = X(f0), w = Math.max(2, (f1 - f0) * v.pxf - 1); if (x0 + w < 0 || x0 > W) return
          x.fillStyle = fill; x.beginPath(); x.roundRect(x0, y + (r.h - 1 - h) / 2, w, h, Math.min(3, w / 2)); x.fill(); if (on) { x.strokeStyle = '#fff'; x.lineWidth = 1.5; x.stroke() }
          if (label && w > 16) { x.save(); x.beginPath(); x.rect(Math.max(0, x0 + 3), y, w - 6, r.h); x.clip(); x.fillStyle = '#eef3f5'; x.fillText(label, Math.max(3, x0 + 5), my); x.restore() }
        }
        if (r.t === 'sub') { for (const q of sc.subs ?? []) block(q.a, q.b, '#575b86', q.text, st.sel?.type === 'sub' && st.sel.id === q.id); continue }
        if (r.t === 'mood') { for (const q of sc.fx ?? []) block(Math.max(0, q.from), Math.min(sc.length, fxEnd(q, sc)), 'rgba(111,160,140,.4)', '', false, 6); continue }
        if (r.t === 'fx') { const q = sc.fx?.find((k) => k.id === r.id); if (q) block(Math.max(0, q.from), Math.min(sc.length, fxEnd(q, sc)), active ? '#4d7a69' : '#3d5e52', FX[q.kind].label, false); continue }
        if (r.t === 'layer') { // ringkasan semua keyframe
          const fs = new Set<number>(); for (const [n, t] of Object.entries(r.layer.tracks)) if (n !== 'mouth') for (const k of t as KeyBase[]) fs.add(k.f)
          x.fillStyle = '#8b7446'; for (const f of fs) { const cx = X(f); if (cx > -5 && cx < W + 5) { x.beginPath(); x.arc(cx, my, 2.4, 0, 7); x.fill() } }
          continue
        }
        const keys = tracksOf(sc, r.layer)[r.track] ?? []
        if (r.track === 'mouth') {
          const mk = keys as MouthKey[]
          for (let i = 0; i < mk.length; i++) {
            const x0 = X(mk[i].f), x1 = X(mk[i + 1]?.f ?? Math.max(mk[i].f + 1, sc.length)); if (x1 < 0) continue; if (x0 > W) break
            const on = picked.has(`${r.layer}|mouth|${mk[i].f}`)
            x.fillStyle = MOUTH_COLOR[mk[i].v]; x.globalAlpha = mk[i].v === 'X' && !on ? 0.45 : 1; x.fillRect(x0, y + 4, Math.max(1, x1 - x0 - (v.pxf > 2 ? 1 : 0)), r.h - 9); x.globalAlpha = 1
            if (on) { x.strokeStyle = '#fff'; x.lineWidth = 1.5; x.strokeRect(x0 + 1, y + 4, Math.max(2, x1 - x0 - 3), r.h - 9) }
            if (x1 - x0 > 11 && mk[i].v !== 'X') { x.fillStyle = '#fff'; x.fillText(mk[i].v, x0 + 3, my) }
          }
          continue
        }
        x.strokeStyle = '#5c5138'; x.lineWidth = 2
        for (let i = 0; i < keys.length; i++) {
          const cx = X(keys[i].f), nx = keys[i + 1] ? X(keys[i + 1].f) : null
          if (nx !== null && nx > 0 && cx < W && keys[i].ease !== 'hold' && r.track !== 'view') { x.beginPath(); x.moveTo(cx, my); x.lineTo(nx, my); x.stroke() }
        }
        for (let i = 0; i < keys.length; i++) {
          const k = keys[i], cx = X(k.f); if (cx < -80 || cx > W + 8) continue
          const on = picked.has(`${r.layer}|${r.track}|${k.f}`)
          const label = r.track === 'view' ? VIEW_LABEL[(k as ViewKey).view] + ((k as ViewKey).flip ? ' (balik)' : '') : r.track === 'emotion' ? emoLabel((k as EmotionKey).emo) + ((k as EmotionKey).eyes || (k as EmotionKey).mouth ? ' +' : '') : ''
          if (label && !(keys[i + 1] && X(keys[i + 1].f) - cx < x.measureText(label).width + 14)) { x.fillStyle = on ? '#fff' : '#c3c8cc'; x.fillText(label, cx + 9, my) }
          if (k.ease === 'hold') { x.fillStyle = on ? '#fff' : '#ecaa48'; x.fillRect(cx - 5, my - 5, 10, 10) } else diamond(cx, my, 6, on)
        }
      }
      const px = X(st.frame) + Math.min(v.pxf / 2, 6)
      if (v.pxf > 6) { x.fillStyle = 'rgba(232,96,76,.14)'; x.fillRect(X(st.frame), RULER, v.pxf, H) }
      x.fillStyle = '#e8604c'; x.fillRect(px - 0.75, 12, 1.5, H); x.beginPath(); x.moveTo(px - 6, 10); x.lineTo(px + 6, 10); x.lineTo(px + 6, 17); x.lineTo(px, 24); x.lineTo(px - 6, 17); x.closePath(); x.fill()
    }
    let raf = 0; const req = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => {
      const st = get(), v = view.current // ikuti playhead saat memutar
      if (st.playing && ((st.frame - v.x) * v.pxf > width - 40 || st.frame < v.x)) v.x = Math.max(0, st.frame - 60 / v.pxf)
      drawRef.current() }) }
    req(); const un = useApp.subscribe(req); return () => { un(); cancelAnimationFrame(raf) }
  }, [rows, width])

  useEffect(() => {
    const c = cv.current!; let drag: ((f: number, e: PointerEvent) => void) | null = null, done: (() => void) | null = null
    const at = (e: PointerEvent | MouseEvent | WheelEvent) => { const r = c.getBoundingClientRect(), v = view.current; return { px: e.clientX - r.left, y: e.clientY - r.top, f: (e.clientX - r.left) / v.pxf + v.x } }
    const rowAt = (y: number) => rowsRef.current.list.find((r) => y >= RULER + r.y && y < RULER + r.y + r.h)
    const keyAt = (r: Row, px: number, f: number): KeyRef | null => {
      if (r.t !== 'track') return null
      const v = view.current, keys = tracksOf(scene(), r.layer)[r.track] ?? []
      if (r.track === 'mouth') { let k: KeyBase | null = null; for (const q of keys) if (q.f <= f) k = q; else break; return k ? { layer: r.layer, track: r.track, f: k.f } : null }
      let best: KeyBase | null = null, bd = 9; for (const k of keys) { const d = Math.abs((k.f - v.x) * v.pxf - px); if (d < bd) { bd = d; best = k } }
      return best ? { layer: r.layer, track: r.track, f: best.f } : null
    }
    /** Bagian balok yang dipegang: ujung awal, ujung akhir, atau tengahnya. */
    const grip = (f: number, a: number, b: number): 'a' | 'b' | 'all' | null => { const px = view.current.pxf, e = 6 / px; if (f < a - e || f > b + e) return null; if ((b - a) * px > 24) { if (Math.abs(f - a) < e) return 'a'; if (Math.abs(f - b) < e) return 'b' } return 'all' }
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return
      const { px, y, f } = at(e); c.setPointerCapture(e.pointerId)
      const scrub = (g: number) => goto(Math.floor(g))
      if (get().playing) stop()
      const r = y < RULER ? null : rowAt(y)
      if (!r) { scrub(f); drag = scrub; return }
      if (r.t === 'audio') {
        const a = scene().audio.find((q) => q.id === r.id)!, as = get().project!.assets.find((q) => q.id === a.assetId), fps = get().project!.fps, dur = clipDur(a, as) * fps, full = as?.duration ?? 0, edge = 6 / view.current.pxf
        set({ sel: { type: 'audio', id: r.id }, keys: [] })
        if (dur * view.current.pxf > 30 && Math.abs(f - a.start) < edge) { // tarik ujung untuk memangkas
          const in0 = clipIn(a), end = in0 + dur / fps
          drag = (g) => { const n = Math.max(0, a.start - Math.floor(in0 * fps), Math.min(Math.round(g), a.start + dur - 2)); patchAudio(r.id, { start: n, in: Math.max(0, in0 + (n - a.start) / fps), out: end }, 'audio-trim') }
        } else if (dur * view.current.pxf > 30 && Math.abs(f - a.start - dur) < edge) drag = (g) => patchAudio(r.id, { out: Math.min(full, Math.max(clipIn(a) + 2 / fps, clipIn(a) + (Math.round(g) - a.start) / fps)) }, 'audio-trim')
        else if (f >= a.start && f <= a.start + dur) { const s0 = a.start; let moved = false; drag = (g) => { const n = Math.max(0, Math.round(s0 + g - f)); if (n !== s0) moved = true; if (moved) patchAudio(r.id, { start: n }, 'audio-move') } }
        else { scrub(f); drag = scrub }
        return
      }
      if (r.t === 'mood') { set({ sel: { type: 'fx', id: '' }, keys: [] }); scrub(f); drag = scrub; return }
      if (r.t === 'fx') {
        const q = scene().fx?.find((k) => k.id === r.id), len = scene().length; set({ sel: { type: 'fx', id: r.id }, keys: [] }); if (!q) return
        const a0 = Math.max(0, q.from), b0 = Math.min(len, fxEnd(q, scene())), end = (n: number) => (n >= len ? undefined : n), part = grip(f, a0, b0), whole = q.to === undefined
        drag = (g) => { const d = Math.round(g - f); if (!d && !get().mergeKey) return
          if (part === 'a') patchFx(r.id, { from: Math.max(0, Math.min(b0 - 1, a0 + d)) }, 'fx-drag'); else if (part === 'b') patchFx(r.id, { to: end(Math.max(a0 + 1, b0 + d)) }, 'fx-drag')
          else if (part) { const n = Math.max(0, Math.min(len - 1, q.from + d)); patchFx(r.id, { from: n, to: whole ? undefined : n + q.to! - q.from }, 'fx-drag') } }
        return
      }
      if (r.t === 'sub') {
        const list = scene().subs ?? [], i = list.findIndex((k) => f >= k.a && f < k.b), q = list[i]
        if (!q) { set({ sel: { type: 'sub', id: '' }, keys: [] }); scrub(f); drag = scrub; return }
        set({ sel: { type: 'sub', id: q.id }, keys: [] }); if (get().frame < q.a || get().frame >= q.b) goto(q.a)
        const lo = list[i - 1]?.b ?? 0, hi = list[i + 1]?.a ?? scene().length, part = grip(f, q.a, q.b)
        drag = (g) => { const d = Math.round(g - f); if (!d && !get().mergeKey) return
          if (part === 'a') patchSub(q.id, { a: Math.max(lo, Math.min(q.b - 1, q.a + d)) }, 'sub-drag'); else if (part === 'b') patchSub(q.id, { b: Math.max(q.a + 1, Math.min(hi, q.b + d)) }, 'sub-drag')
          else { const n = Math.max(lo, Math.min(hi - (q.b - q.a), q.a + d)) - q.a; patchSub(q.id, { a: q.a + n, b: q.b + n, w: q.w?.map((k) => k + n) }, 'sub-drag') } }
        return
      }
      const layer = r.t === 'layer' ? r.layer.id : r.layer
      const k = keyAt(r, px, f)
      if (get().sel?.type !== 'layer' || (get().sel as { id: string }).id !== layer) set({ sel: layer === CAMERA ? { type: 'camera' } : { type: 'layer', id: layer } })
      if (!k) { set({ keys: [] }); scrub(f); drag = scrub; return }
      const same = (a: KeyRef) => a.layer === k.layer && a.track === k.track && a.f === k.f, has = get().keys.some(same)
      const refs = e.shiftKey ? (has ? get().keys.filter((q) => !same(q)) : [...get().keys, k]) : has ? get().keys : [k]
      set({ keys: refs }); const orig = get().project!; let last = 0
      drag = (g) => { const df = Math.round(g - f); if (df !== last) { last = df; moveKeys(orig, refs, df) } }
      done = () => { if (!last && !e.shiftKey) { set({ keys: [k] }); goto(k.f) } }
    }
    const move = (e: PointerEvent) => {
      const { y, f } = at(e); if (drag) return drag(f, e)
      const r = y < RULER ? undefined : rowAt(y), a = r?.t === 'audio' ? scene().audio.find((q) => q.id === r.id) : undefined, p = get().project
      const len = a && p ? clipDur(a, p.assets.find((q) => q.id === a.assetId)) * p.fps : 0, edge = 6 / view.current.pxf
      const sc = p && scene(p), q = r?.t === 'fx' ? sc?.fx?.find((k) => k.id === r.id) : undefined, u = r?.t === 'sub' ? sc?.subs?.find((k) => f >= k.a && f < k.b) : undefined, part = q ? grip(f, Math.max(0, q.from), Math.min(sc!.length, fxEnd(q, sc!))) : u ? grip(f, u.a, u.b) : null
      c.style.cursor = part === 'a' || part === 'b' ? 'ew-resize' : a && len * view.current.pxf > 30 && (Math.abs(f - a.start) < edge || Math.abs(f - a.start - len) < edge) ? 'ew-resize' : ''
    }
    const up = () => { done?.(); drag = null; done = null; endMerge() }
    const dbl = (e: MouseEvent) => { const { px, y, f } = at(e), r = rowAt(y); if (r?.t === 'sub') { if (!scene().subs?.some((k) => f >= k.a && f < k.b)) { goto(Math.floor(f)); addSub() } return } if (r?.t === 'track' && (r.track === 'mouth' || !keyAt(r, px, f))) addKeyAt(r.layer, r.track, Math.max(0, Math.floor(f))) }
    const wheel = (e: WheelEvent) => {
      const v = view.current
      if (e.ctrlKey) { e.preventDefault(); const { px, f } = at(e); v.pxf = Math.min(40, Math.max(0.01, v.pxf * Math.exp(-e.deltaY * 0.0018))); v.x = Math.max(0, f - px / v.pxf) }
      else if (e.shiftKey || e.deltaX) { e.preventDefault(); v.x = Math.max(0, v.x + (e.deltaX || e.deltaY) / v.pxf) } else return
      drawRef.current(); bump((n) => n + 1)
    }
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move); c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); c.addEventListener('dblclick', dbl); c.addEventListener('wheel', wheel, { passive: false })
    return () => { c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up); c.removeEventListener('dblclick', dbl); c.removeEventListener('wheel', wheel) }
  }, [])

  const zoom = (k: number) => { const v = view.current, f = get().frame, px = (f - v.x) * v.pxf; v.pxf = Math.min(40, Math.max(0.01, v.pxf * k)); v.x = Math.max(0, f - px / v.pxf); drawRef.current() }
  const mark = (i: 0 | 1) => { const r = get().range ?? [0, s.length], f = get().frame, n: [number, number] = i ? [r[0], f + 1] : [f, r[1]]; n[1] > n[0] ? set({ range: n }) : toast('Titik akhir harus setelah titik awal.') }
  return (
    <div className="timeline" ref={ref}>
      <div className="tl-bar">
        <IconBtn n="start" label="Ke awal (Home)" onClick={() => goto(0)} />
        <IconBtn n="prev" label="Mundur 1 frame (←)" onClick={() => goto(frame - 1)} />
        <button className="playbtn" onClick={toggle} title="Putar / berhenti (Spasi)" aria-label={playing ? 'Berhenti' : 'Putar'}><Icon n={playing ? 'pause' : 'play'} s={18} /></button>
        <IconBtn n="next" label="Maju 1 frame (→)" onClick={() => goto(frame + 1)} />
        <span className="tc"><b>{time(frame, project.fps)}</b> frame {frame} dari {s.length}</span>
        <span className="grow" />
        <div className="seg"><button className={range ? 'on' : ''} onClick={() => mark(0)} title="Tandai awal bagian (I)">Awal</button><button className={range ? 'on' : ''} onClick={() => mark(1)} title="Tandai akhir bagian (O)">Akhir</button>{range && <button onClick={() => set({ range: null })} title="Hapus tanda">Hapus</button>}</div>
        <button className="btn sm" onClick={() => zoom(1 / 1.5)} aria-label="Perkecil timeline">−</button><button className="btn sm" onClick={() => zoom(1.5)} aria-label="Perbesar timeline">+</button>
        <button className="btn sm" onClick={() => { view.current = { pxf: Math.max(0.01, (width - 30) / s.length), x: 0 }; drawRef.current() }}>Muat semua</button>
      </div>
      <div className="tl-body">
        <div className="tl-names" style={{ paddingTop: RULER }}>
          {rows.list.map((r) => {
            if (r.t === 'audio') { const a = s.audio.find((q) => q.id === r.id)!; return <button key={r.id} className={'nm' + (sel?.type === 'audio' && sel.id === r.id ? ' on' : '')} style={{ height: r.h }} onClick={() => set({ sel: { type: 'audio', id: r.id }, keys: [] })}><Icon n="sound" s={14} /><span>{a.name}</span></button> }
            if (r.t === 'track') return <button key={r.layer + r.track} className={(r.layer === CAMERA ? 'nm' : 'nm sub') + (r.layer === CAMERA && sel?.type === 'camera' ? ' on' : '')} style={{ height: r.h }} onClick={() => set({ sel: r.layer === CAMERA ? { type: 'camera' } : { type: 'layer', id: r.layer }, keys: [] })}>{r.layer === CAMERA && <Icon n="camera" s={14} />}<span>{TRACK_LABEL[r.track]}</span></button>
            if (r.t === 'sub') return <button key="sub" className={'nm' + (sel?.type === 'sub' ? ' on' : '')} style={{ height: r.h }} onClick={() => set({ sel: { type: 'sub', id: '' }, keys: [] })}><Icon n="sub" s={14} /><span>Subtitle</span></button>
            if (r.t === 'mood') return <button key="mood" className={'nm' + (sel?.type === 'fx' && !sel.id ? ' on' : '')} style={{ height: r.h }} onClick={() => set({ sel: { type: 'fx', id: '' }, keys: [] })}><Icon n="mood" s={14} /><span>Suasana</span></button>
            if (r.t === 'fx') { const x = s.fx!.find((q) => q.id === r.id)!; return <button key={r.id} className={'nm sub' + (sel?.type === 'fx' && sel.id === r.id ? ' on' : '')} style={{ height: r.h }} onClick={() => set({ sel: { type: 'fx', id: r.id }, keys: [] })}><span>{FX[x.kind].label}</span></button> }
            const l = r.layer, isOpen = open[l.id] ?? (sel?.type === 'layer' && sel.id === l.id), on = sel?.type === 'layer' && sel.id === l.id
            return (
              <div key={l.id} className={'nm layer' + (on ? ' on' : '')} style={{ height: r.h }}>
                <button className="tw" aria-label={isOpen ? 'Tutup jalur' : 'Buka jalur'} onClick={() => setOpen({ ...open, [l.id]: !isOpen })}><Icon n={isOpen ? 'open' : 'right'} s={12} /></button>
                <button className="nmain" onClick={() => set({ sel: { type: 'layer', id: l.id }, keys: [] })}><Icon n={l.type === 'actor' ? 'person' : 'image'} s={14} /><span>{l.name}</span></button>
                {on && <><IconBtn n="up" s={13} label="Ke depan" onClick={() => moveLayer(l.id, 1)} /><IconBtn n="down" s={13} label="Ke belakang" onClick={() => moveLayer(l.id, -1)} /></>}
                <IconBtn n={l.locked ? 'lock' : 'unlock'} s={13} label={l.locked ? 'Buka kunci' : 'Kunci'} on={l.locked} onClick={() => patchLayer(l.id, { locked: !l.locked })} />
                <IconBtn n={l.hidden ? 'eyeOff' : 'eye'} s={13} label={l.hidden ? 'Tampilkan' : 'Sembunyikan'} on={l.hidden} onClick={() => patchLayer(l.id, { hidden: !l.hidden })} />
              </div>)
          })}
        </div>
        <canvas ref={cv} style={{ width, height: RULER + rows.h + 8 }} />
      </div>
    </div>
  )
}
export const jumpKey = (d: 1 | -1) => {
  const { sel, frame } = get(), s = scene(), id = sel?.type === 'camera' ? CAMERA : sel?.type === 'layer' ? sel.id : null; if (!id) return
  const fs = Object.entries(tracksOf(s, id)).filter(([n]) => n !== 'mouth').flatMap(([, t]) => t!.map((k) => k.f)).sort((a, b) => a - b)
  const f = d > 0 ? fs.find((q) => q > frame) : fs.findLast((q) => q < frame); if (f !== undefined) goto(f)
}
