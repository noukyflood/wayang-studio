import { describe, expect, it } from 'vitest'
import { textToWords } from '../src/shared/align'
import { parseScript, splitScript, spokenText } from '../src/shared/script'
import type { ActorLayer, KeyBase, Project, Scene, TrackName, ViewRig } from '../src/shared/types'
import { frameShot, keepInside, moveKeyframes } from '../src/renderer/core/camera'
import { evalCamera, evalEmotion, evalMouth, evalPose, evalTransform, evalView } from '../src/renderer/core/eval'
import { exportClips } from '../src/renderer/core/exporter'
import { buildSample, PALETTES } from '../src/renderer/core/sample'
import { addScene, cutScene, edit, get, gotoScene, moveScene, newProject, openProject, removeScene, scene, snapshotScene, speakerRanges, splitScene, undo } from '../src/renderer/core/state'

globalThis.window ??= { api: { saveProject: async () => {} } } as any
const film = (): Project => {
  const p = newProject('film', 24, 1920, 1080), raw = buildSample('front', PALETTES[0].p, 'pendek')
  p.assets.push({ id: 'a', name: 'suara', kind: 'audio', file: 'assets/a.m4a', w: 0, h: 0, duration: 10 }, { id: 'bg', name: 'latar', kind: 'image', file: 'assets/bg.png', w: 1920, h: 1080 })
  p.characters.push({ id: 'c', name: 'Bima', views: { front: { joints: raw.joints, bind: {}, parts: [], face: raw.face } as ViewRig } })
  const s = p.scenes[0]; s.length = 240
  s.audio.push({ id: 'k', assetId: 'a', name: 'suara', start: 12, gain: 1, text: 'Bima: satu dua tiga\nSari: empat (pelan) lima', words: [1, 2, 3, 4, 5], cues: [{ start: 0, end: 4, v: 'D' }, { start: 4, end: 9, v: 'E' }] })
  s.camera = [{ f: 0, x: 0, y: 0, zoom: 1, rot: 0, shake: 0, ease: 'linear' }, { f: 200, x: 300, y: 50, zoom: 2, rot: 5, shake: 4 }]
  s.layers.push({ id: 'b', type: 'image', name: 'latar', assetId: 'bg', locked: true, tracks: { transform: [{ f: 0, x: 0, y: 0, scale: 1, rot: 0, opacity: 1 }] } }, { id: 'l', type: 'actor', name: 'Bima', characterId: 'c', autoBlink: true, autoIdle: true, tracks: {
    transform: [{ f: 10, x: 0, y: 475, scale: 0.94, rot: 0, opacity: 1, ease: 'hold' }, { f: 90, x: 200, y: 475, scale: 0.94, rot: 0, opacity: 1, ease: 'linear' }, { f: 180, x: -200, y: 475, scale: 1.2, rot: 0, opacity: 0.5 }],
    pose: [{ f: 0, r: { armR: 10 }, hx: 0, hy: 0, ease: 'linear' }, { f: 150, r: { armR: 100, foreL: 20 }, hx: 5, hy: 9 }], view: [{ f: 0, view: 'front', flip: false }, { f: 100, view: 'side', flip: true }],
    emotion: [{ f: 0, emo: 'netral', amount: 1, gx: 0, gy: 0 }, { f: 60, emo: 'marah', amount: 0.8, gx: 0.5, gy: 0 }], mouth: [{ f: 12, v: 'D' }, { f: 100, v: 'E' }, { f: 130, v: 'X' }] } })
  return p
}
const state = (s: Scene, f: number) => { const t = (s.layers[1] as ActorLayer).tracks; return [evalCamera(s.camera, f), evalTransform(t.transform, f), evalPose(t.pose, f), evalView(t.view, f), evalEmotion(t.emotion, f), evalMouth(t.mouth, f)] }
const flat = (x: unknown, o: Record<string, unknown> = {}, k = ''): Record<string, unknown> => { if (x && typeof x === 'object') for (const [n, v] of Object.entries(x)) flat(v, o, k + '.' + n); else { const v = typeof x === 'number' ? Math.round(x * 1e6) / 1e6 : x; if (v !== 0) o[k] = v } return o }
const text = (o: Record<string, unknown>) => Object.keys(o).sort().map((k) => k + '=' + o[k]).join() // expect() per frame terlalu lambat untuk 57 ribu perbandingan

describe('potong adegan', () => {
  it('gambar tetap sama, dipotong di frame mana pun', () => { const whole = film().scenes[0], want = Array.from({ length: 240 }, (_, f) => text(flat(state(whole, f)))); for (let at = 1; at < 240; at++) {
    const p = film(), s = p.scenes[0], [a, b] = cutScene(p, s, at, 'B'); expect(a.length + b.length).toBe(240)
    if (at % 40 === 1) for (let f = 0; f < 240; f++) expect(text(flat(state(s, f))), `asli berubah, potong ${at}`).toBe(want[f])
    for (let f = 0; f < 240; f++) { const x = flat(f < at ? state(a, f) : state(b, f - at)); if (text(x) !== want[f]) expect(x, `potong ${at}, frame ${f}`).toEqual(flat(state(whole, f))) }
  } })
  it('suara bersambung dan naskah terbagi di kata yang tepat', () => {
    const p = film(), s = p.scenes[0], [a, b] = cutScene(p, s, 96, 'B') // 96 frame = 4 detik; rekaman mulai di 0,5
    expect(a.audio[0].out).toBeCloseTo(3.5); expect(b.audio[0].in).toBeCloseTo(3.5); expect(b.audio[0].start).toBe(0)
    expect(a.audio[0].text).toBe('Bima: satu dua tiga\n'.trim()); expect(b.audio[0].text).toBe('Sari: empat (pelan) lima'); expect(b.audio[0].words).toEqual([4, 5]); expect(b.audio[0].cues!.length).toBe(2)
    const one = exportClips(p, [{ scene: s, a: 0, b: 240 }]), two = exportClips(p, [{ scene: a, a: 0, b: a.length }, { scene: b, a: 0, b: b.length }])
    expect(two.length).toBe(1); for (const k of ['start', 'in', 'dur'] as const) expect(two[0][k]).toBeCloseTo(one[0][k], 4)
    expect(one[0].dur).toBeCloseTo(9.5) // berhenti di akhir adegan
  })
  it('bagian tertanda dan urutan adegan yang ditukar', () => {
    const p = film(), [a, b] = cutScene(p, p.scenes[0], 96, 'B'), r = exportClips(p, [{ scene: b, a: 24, b: 48 }, { scene: a, a: 0, b: 96 }])
    expect(r).toHaveLength(2); expect(r[0]).toMatchObject({ start: 0 }); expect(r[0].in).toBeCloseTo(4.5); expect(r[0].dur).toBeCloseTo(1); expect(r[1].start).toBeCloseTo(1.5)
  })
})
describe('kelola adegan', () => {
  it('potong, tambah, pindah, hapus, dan undo kembali ke adegan yang berubah', () => {
    openProject({ dir: '', project: film() }); const first = scene().id; useFrame(96); splitScene(); expect(get().project!.scenes).toHaveLength(2); expect(scene().id).not.toBe(first); expect(get().frame).toBe(0)
    addScene('lanjutan'); const c = scene(); expect(get().project!.scenes[2]).toBe(c); expect(c.audio).toHaveLength(0); expect(c.layers).toHaveLength(2)
    edit((_, s) => { s.length = 77 }); expect(get().project!.scenes.map((s) => s.length)).toEqual([96, 144, 77])
    gotoScene(first); undo(); expect(scene().id).toBe(c.id); expect(scene().length).toBe(120)
    moveScene(c.id, 0); expect(get().project!.scenes[0].id).toBe(c.id); removeScene(); expect(get().project!.scenes).toHaveLength(2); expect(get().project!.scenes).toContain(scene())
    addScene('salinan'); const ids = get().project!.scenes.flatMap((s) => [s.id, ...s.layers.map((l) => l.id), ...s.audio.map((a) => a.id)]); expect(new Set(ids).size).toBe(ids.length)
  })
  it('adegan lanjutan berangkat dari keadaan terakhir', () => { const s = film().scenes[0], n = snapshotScene(s, 239, 'x', 50), t = (n.layers[1] as ActorLayer).tracks; expect(t.transform).toEqual([expect.objectContaining({ f: 0, x: -200, scale: 1.2 })]); expect(t.mouth).toEqual([]); for (const k of Object.values(t) as KeyBase[][]) expect(k.length).toBeLessThan(2) })
})
const useFrame = (f: number) => gotoScene(scene().id, f)
describe('naskah dialog', () => {
  it('mengenali nama tokoh dan suara luar', () => {
    const t = 'Bima: Halo, jam 10:30 ya.\nlanjutannya\nNarator: Malam itu.\nSARI : Iya'
    expect(parseScript(t, ['Bima', 'Sari'])!.map((l) => l.speaker)).toEqual(['Bima', 'Bima', 'Narator', 'SARI']); expect(parseScript('Catatan: ini narasi biasa', ['Bima'])).toBeNull(); expect(spokenText('Bima: halo', ['Bima'])).toBe('halo')
    const txt = 'Bima: satu dua\nNarator: tiga\nSari: empat', w = [0, 1, 2, 3].map((i) => ({ start: i, end: i + 0.5 })), r = speakerRanges(txt, [{ id: 'b', name: 'Bima' }, { id: 's', name: 'Sari' }], w, (x) => textToWords(x).length)!
    expect(r.by.get('b')).toEqual([[-0.04, 1.58]]); expect(r.by.get('s')![0][0]).toBeCloseTo(2.96); expect(r.others).toEqual(['Narator'])
  })
  it('angka dihitung sebanyak kata yang diucapkan', () => { const t = 'harganya Rp 1.250 saja', n = textToWords(t).length; expect(splitScript(t, [], n, n - 1)).toEqual(['harganya Rp 1.250', 'saja']); expect(splitScript(t, [], n + 1, 2)).toBeNull() })
})
describe('kamera', () => {
  it('bidikan memuat tokoh dan tidak keluar dari latar', () => {
    const p = film(), s = p.scenes[0], close = frameShot(p, s, 20, 'close', 'l')!, med = frameShot(p, s, 20, 'medium', 'l')!, full = frameShot(p, s, 20, 'full', 'l')!
    expect(close.zoom).toBeGreaterThan(med.zoom); expect(med.zoom).toBeGreaterThan(full.zoom)
    for (const c of [close, med, full]) { expect(Math.abs(c.x) + 960 / c.zoom).toBeLessThanOrEqual(961); expect(Math.abs(c.y) + 540 / c.zoom).toBeLessThanOrEqual(541) }
    expect(keepInside(p, s, 0, { x: 5000, y: 0, zoom: 2, rot: 0, shake: 0 }).x).toBe(480)
  })
  it.each(['in', 'out', 'left', 'right', 'jolt'] as const)('gerak %s menghasilkan keyframe berurutan', (k) => { const p = film(), m = moveKeyframes(p, p.scenes[0], k, 10, 100); for (let i = 1; i < m.length; i++) expect(m[i].f).toBeGreaterThan(m[i - 1].f); expect(m[0].f).toBe(10); expect(m[0]).not.toMatchObject({ x: m[1].x, zoom: m[1].zoom }) })
})
