import { clipDur, clipIn, type AudioClip, type Project, type Scene } from '../../shared/types'
import { get, scene, sceneIndex, set } from './state'
import { assetUrl } from './stage'

// Audio jadi jam utama: frame mengikuti posisi suara, jadi lipsync tidak melenceng walau render tersendat.
const els = new Map<string, HTMLAudioElement>()
let raf = 0, base = 0, from = 0, ready = ''
const assetOf = (p: Project, c: AudioClip) => p.assets.find((x) => x.id === c.assetId)
const element = (id: string, file: string) => {
  const url = assetUrl({ file }); let e = els.get(id)
  if (!e || e.dataset.url !== url) { e?.pause(); e = new Audio(url); e.dataset.url = url; e.preload = 'auto'; els.set(id, e) }
  return e
}
export const nextScene = (p: Project): Scene | undefined => p.scenes[sceneIndex() + 1]
const goesOn = () => get().whole && !get().range
export function warmAudio() {
  const p = get().project; if (!p) return
  const keep = [...scene(p).audio, ...(goesOn() && get().playing ? nextScene(p)?.audio ?? [] : [])], ids = new Set(keep.map((c) => c.id))
  for (const [id, e] of els) if (!ids.has(id)) { e.pause(); e.removeAttribute('src'); els.delete(id) }
  for (const c of keep) { const a = assetOf(p, c); if (a) element(c.id, a.file) }
}
/** Suara adegan berikutnya disiapkan di posisi mulainya, supaya pergantian adegan tidak tersendat. */
function prepare(p: Project, n: Scene) {
  if (ready === n.id) return; ready = n.id
  for (const c of n.audio) { const a = assetOf(p, c); if (a) { const e = element(c.id, a.file); if (e.paused) e.currentTime = clipIn(c) } }
}
/** Rekaman yang bersambung melewati potongan memakai pemutar yang sama, jadi suaranya tidak terputus. */
function carryOver(p: Project, a: Scene, b: Scene) {
  for (const c of b.audio) {
    const o = c.start === 0 && a.audio.find((q) => q.assetId === c.assetId && Math.abs(clipIn(q) + (a.length - q.start) / p.fps - clipIn(c)) < 0.08), e = o && els.get(o.id)
    if (o && e && !e.paused) { els.get(c.id)?.pause(); els.set(c.id, e); els.delete(o.id) }
  }
  for (const c of a.audio) els.get(c.id)?.pause()
}
export function play() {
  const p = get().project; if (!p || get().playing) return
  const s = scene(p), r = get().range, start = r ? r[0] : 0, end = r ? r[1] : s.length
  from = get().frame >= end - 1 || get().frame < start ? start : get().frame
  if (goesOn() && get().frame >= s.length - 1 && !nextScene(p)) { set({ sceneId: p.scenes[0].id, keys: [], sel: null }); from = 0 } // di ujung film: ulang dari awal
  base = performance.now(); ready = ''; set({ playing: true, frame: from }); warmAudio()
  const tick = () => {
    const p = get().project; if (!p || !get().playing) return stop()
    let s = scene(p); const r = get().range, end = r ? r[1] : s.length
    let t = from / p.fps + (performance.now() - base) / 1000
    if (t * p.fps + 1e-6 >= end) {
      const n = goesOn() ? nextScene(p) : undefined
      if (r) { from = r[0]; base = performance.now(); t = from / p.fps; els.forEach((e) => e.pause()) }
      else if (n) {
        const over = Math.min(0.2, t - end / p.fps) * 1000; carryOver(p, s, n)
        from = 0; base = performance.now() - over; t = over / 1000; set({ sceneId: n.id, frame: 0, keys: [], sel: get().sel?.type === 'camera' ? get().sel : null }); s = n
      } else { stop(); set({ frame: s.length - 1 }); return }
    } else if (goesOn() && end / p.fps - t < 2) { const n = nextScene(p); if (n) prepare(p, n) }
    for (const c of s.audio) {
      const a = assetOf(p, c); if (!a) continue
      const e = element(c.id, a.file), off = t - c.start / p.fps, dur = clipDur(c, a), at = clipIn(c) + off
      e.volume = Math.min(1, Math.max(0, c.gain))
      if (off >= 0 && off < dur) {
        if (e.paused) { if (off < dur - 0.03) { if (Math.abs(e.currentTime - at) > 0.03) e.currentTime = at; e.play().catch(() => {}) } }
        else if (!e.seeking && e.readyState >= 3) { const d = e.currentTime - at; if (Math.abs(d) > 0.045) { base -= d * 1000; t += d } }
      } else if (!e.paused) e.pause()
    }
    const f = Math.max(0, Math.min(end - 1, Math.floor(t * p.fps + 1e-6)))
    if (f !== get().frame) set({ frame: f })
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
}
export function stop() { cancelAnimationFrame(raf); els.forEach((e) => e.pause()); if (get().playing) set({ playing: false }) }
export const toggle = () => (get().playing ? stop() : play())
