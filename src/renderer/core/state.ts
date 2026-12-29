import { produce, setAutoFreeze } from 'immer'
import { create } from 'zustand'
import { cuesToFrames } from '../../shared/align'
import { parseScript, sameName, splitScript } from '../../shared/script'
import { clipDur, clipIn, uid, type ActorLayer, type Asset, type AudioClip, type CameraKey, type Character, type EmotionKey, type Follow, type Fx, type FxKind, type ID, type ImageLayer, type KeyBase, type Layer, type MouthKey, type PoseKey, type Project, type Scene, type Sub, type SubStyle, type TrackName, type TransformKey, type ViewKey, type ViewName, type Viseme } from '../../shared/types'
import { evalCamera, evalEmotion, evalMouth, evalPose, evalTransform, evalView, keyIndex, type Pose } from './eval'
import { FX } from './fx'
import { anchor, attach, cutFollow, detach, type CharOf } from './attach'
import { clearImages } from './stage'
import { styleOf } from './subs'

setAutoFreeze(false)
export type Selection = { type: 'layer'; id: ID } | { type: 'camera' } | { type: 'audio'; id: ID } | { type: 'fx'; id: ID } | { type: 'sub'; id: ID } | null
export interface KeyRef { layer: ID; track: TrackName; f: number } // layer 'camera' untuk kamera
export const CAMERA = 'camera'

interface State {
  project: Project | null; dir: string
  sceneId: ID; whole: boolean // whole: pemutaran lanjut ke adegan berikutnya
  frame: number; playing: boolean
  sel: Selection; keys: KeyRef[]
  free: boolean // panggung bebas (melihat di luar kamera)
  mood: boolean // tampilkan efek suasana di panggung; export selalu memakainya
  range: [number, number] | null
  rig: { characterId: ID; view: ViewName } | null
  save: 'tersimpan' | 'menyimpan' | 'gagal'
  toast: { text: string; error?: boolean; n: number } | null
  busy: string | null
  past: Project[]; future: Project[]; mergeKey: string | null
}
export const useApp = create<State>(() => ({
  project: null, dir: '', sceneId: '', whole: false, frame: 0, playing: false, sel: null, keys: [], free: false, mood: true, range: null, rig: null, save: 'tersimpan', toast: null, busy: null, past: [], future: [], mergeKey: null,
}))
export const get = useApp.getState
export const set = useApp.setState
export const sceneIn = (p: Project, id = get().sceneId): Scene => p.scenes.find((s) => s.id === id) ?? p.scenes[0]
export const scene = (p = get().project!): Scene => sceneIn(p)
export const toast = (text: string, error = false) => set({ toast: { text, error, n: Date.now() } })
export const fail = (e: unknown) => toast(String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), true)

// ---------- Edit + undo ----------
let timer: ReturnType<typeof setTimeout> | undefined
function scheduleSave() {
  set({ save: 'menyimpan' }); clearTimeout(timer); timer = setTimeout(saveNow, 900)
}
export async function saveNow() {
  clearTimeout(timer)
  const p = get().project
  if (!p) return
  try { await window.api.saveProject(JSON.stringify(p)); if (get().project === p) set({ save: 'tersimpan' }) } catch (e) { set({ save: 'gagal' }); fail(e) }
}
/** merge: perubahan beruntun dengan kunci yang sama (misalnya selama drag) jadi satu langkah undo. */
export function edit(fn: (p: Project, s: Scene) => void, merge: string | null = null) {
  const st = get(), cur = st.project
  if (!cur) return
  const next = produce(cur, (d) => { fn(d as Project, sceneIn(d as Project)) })
  if (next === cur) return
  const cont = merge !== null && merge === st.mergeKey
  set({ project: next, past: cont ? st.past : [...st.past.slice(-150), cur], future: [], mergeKey: merge })
  scheduleSave()
}
export const endMerge = () => { if (get().mergeKey !== null) set({ mergeKey: null }) }
/** Undo/redo pindah ke adegan yang berubah, supaya perubahannya selalu terlihat. */
function travel(to: Project, patch: Partial<State>) {
  const { project, sceneId, frame } = get(), old = new Map(project!.scenes.map((s) => [s.id, s]))
  const changed = to.scenes.filter((s) => old.get(s.id) !== s), at = changed.some((s) => s.id === sceneId) || !changed.length ? sceneIn(to, sceneId) : changed[0]
  set({ project: to, mergeKey: null, keys: [], sceneId: at.id, frame: Math.min(at.id === sceneId ? frame : 0, at.length - 1), ...(at.id === sceneId ? {} : { range: null }), ...patch }); scheduleSave()
}
export function undo() { const { past, project, future } = get(); if (past.length && project) travel(past[past.length - 1], { past: past.slice(0, -1), future: [project, ...future] }) }
export function redo() { const { past, project, future } = get(); if (future.length && project) travel(future[0], { past: [...past, project], future: future.slice(1) }) }

export function openProject(o: { dir: string; project: Project; recovered?: boolean }) {
  clearImages()
  set({ project: o.project, dir: o.dir, sceneId: o.project.scenes[0].id, whole: false, frame: 0, playing: false, sel: null, keys: [], past: [], future: [], range: null, rig: null, save: 'tersimpan', free: false, mergeKey: null })
  if (o.recovered) toast('File project rusak, jadi dibuka dari cadangan terakhir.', true)
}
export async function closeProject() { await saveNow(); set({ project: null, playing: false, rig: null }) }

export const newProject = (name: string, fps: number, width: number, height: number): Project => ({
  version: 1, name, fps, width, height, background: '#3a4148', assets: [], characters: [],
  scenes: [emptyScene('Adegan 1', fps * 10)],
})
const emptyScene = (name: string, length: number): Scene => ({ id: uid(), name, length, layers: [], audio: [], camera: [{ f: 0, x: 0, y: 0, zoom: 1, rot: 0, shake: 0 }] })

// ---------- Keyframe ----------
export function putKey<K extends KeyBase>(keys: K[], k: K) {
  const i = keyIndex(keys, k.f)
  if (i >= 0 && keys[i].f === k.f) keys[i] = { ...keys[i], ...k }
  else keys.splice(i + 1, 0, k)
}
export const findLayer = (s: Scene, id: ID) => s.layers.find((l) => l.id === id)
export const tracksOf = (s: Scene, id: ID): Partial<Record<TrackName, KeyBase[]>> => (id === CAMERA ? { camera: s.camera } : (findLayer(s, id)?.tracks as Partial<Record<TrackName, KeyBase[]>>) ?? {})

export const setTransform = (id: ID, patch: Partial<TransformKey>, merge: string | null = null, f = get().frame) =>
  edit((_, s) => { const t = findLayer(s, id)!.tracks.transform; putKey(t, { ...evalTransform(t, f), ...patch, f }) }, merge)
export const setCamera = (patch: Partial<CameraKey>, merge: string | null = null, f = get().frame) =>
  edit((_, s) => putKey(s.camera, { ...evalCamera(s.camera, f), ...patch, f }), merge)
export const setPose = (id: ID, pose: Pose, merge: string | null = null, f = get().frame) =>
  edit((_, s) => {
    const t = (findLayer(s, id) as ActorLayer).tracks
    // Kalau sudut berganti tepat di frame ini, pose sebelumnya ditahan supaya tidak bergeser pelan menuju pose baru
    if (f > 0 && t.view.some((k) => k.f === f) && !t.pose.some((k) => k.f === f || k.f === f - 1)) putKey(t.pose, { ...evalPose(t.pose, f - 1), f: f - 1 })
    putKey(t.pose, { s: undefined, over: undefined, ...pose, f })
  }, merge)
export const setView = (id: ID, patch: Partial<ViewKey>, f = get().frame) =>
  edit((_, s) => { const t = (findLayer(s, id) as ActorLayer).tracks.view; putKey(t, { ...evalView(t, f), ...patch, f }) })
/** Emosi berganti cepat (beberapa frame), bukan merambat pelan dari keyframe sebelumnya. */
export const setEmotion = (id: ID, patch: Partial<EmotionKey>, merge: string | null = null, f = get().frame) =>
  edit((p, s) => {
    const t = (findLayer(s, id) as ActorLayer).tracks.emotion
    const cur = t[Math.max(0, keyIndex(t, f))] ?? { emo: 'netral', amount: 1, gx: 0, gy: 0, f: 0 }
    const e = evalEmotion(t, f), exists = t.some((k) => k.f === f)
    const blend = Math.max(2, Math.round(p.fps / 8))
    if (!exists && f > 0) { const at = Math.max(0, f - blend), i = keyIndex(t, at); if (i >= 0 && t[i].f < at && keyIndex(t, f) === i) putKey(t, { ...t[i], f: at, ease: undefined }) }
    putKey(t, { emo: cur.emo, amount: cur.amount, gx: e.gx, gy: e.gy, eyes: cur.eyes, mouth: cur.mouth, ...patch, f })
  }, merge)
export const setMouth = (id: ID, v: Viseme, f = get().frame) =>
  edit((_, s) => {
    const t = (findLayer(s, id) as ActorLayer).tracks.mouth, i = keyIndex(t, f)
    putKey(t, { f, v })
    if (i < 0 && !t.some((k) => k.f > f)) putKey(t, { f: f + 3, v: 'X' })
  })

/** Isi satu keyframe yang mewakili keadaan jalur di frame f. */
export function stateKey(track: TrackName, t: KeyBase[], f: number): KeyBase {
  const v = track === 'transform' ? evalTransform(t as TransformKey[], f) : track === 'pose' ? evalPose(t as PoseKey[], f) : track === 'view' ? evalView(t as ViewKey[], f)
    : track === 'camera' ? evalCamera(t as CameraKey[], f) : track === 'mouth' ? { v: evalMouth(t as MouthKey[], f) }
    : (() => { const k = (t as EmotionKey[])[Math.max(0, keyIndex(t, f))]; return k ? { emo: k.emo, amount: k.amount, gx: k.gx, gy: k.gy, eyes: k.eyes, mouth: k.mouth } : { emo: 'netral', amount: 1, gx: 0, gy: 0 } })()
  return structuredClone({ ...v, f }) as KeyBase
}
/** Tambah keyframe berisi nilai saat ini, berguna untuk menahan gerakan. */
export function addKeyAt(layer: ID, track: TrackName, f: number) {
  edit((_, s) => { const t = tracksOf(s, layer)[track]; if (t) putKey(t, stateKey(track, t, f)) })
  set({ keys: [{ layer, track, f }] })
}
export function deleteKeys(refs: KeyRef[]) {
  edit((_, s) => {
    for (const r of refs) {
      const t = tracksOf(s, r.layer)[r.track]
      if (!t) continue
      const i = t.findIndex((k) => k.f === r.f)
      if (i >= 0 && (t.length > 1 || r.track === 'mouth')) t.splice(i, 1) // minimal satu keyframe supaya posisi tidak hilang
    }
  })
  set({ keys: [] })
}
/** Geser keyframe dari keadaan awal drag (orig) sejauh df. */
export function moveKeys(orig: Project, refs: KeyRef[], df: number) {
  const min = Math.min(...refs.map((r) => r.f)); df = Math.max(df, -min)
  edit((p, s) => {
    const os = sceneIn(orig)
    const groups = new Map<string, KeyRef[]>()
    for (const r of refs) { const g = r.layer + '|' + r.track; groups.set(g, [...(groups.get(g) ?? []), r]) }
    for (const g of groups.values()) {
      const src = tracksOf(os, g[0].layer)[g[0].track]!, dst = tracksOf(s, g[0].layer)[g[0].track]!
      const fs = new Set(g.map((r) => r.f)), moved = src.filter((k) => fs.has(k.f)).map((k) => ({ ...k, f: k.f + df })), to = new Set(moved.map((k) => k.f))
      dst.splice(0, dst.length, ...[...src.filter((k) => !fs.has(k.f) && !to.has(k.f)), ...moved].sort((a, b) => a.f - b.f))
    }
  }, 'move-keys')
  set({ keys: refs.map((r) => ({ ...r, f: r.f + df })) })
}
let clip: { track: TrackName; key: KeyBase }[] = [], layerClip: Layer | null = null
export function copyKeys() {
  const { keys, sel } = get(), s = scene()
  if (!keys.length) { // tidak ada keyframe terpilih: salin tokoh atau gambarnya, bisa ditempel di adegan lain
    const l = sel?.type === 'layer' ? findLayer(s, sel.id) : undefined; if (!l) return false
    layerClip = structuredClone(l); toast(`${l.name} disalin. Tempel di adegan mana saja dengan Ctrl+V.`); return true
  }
  layerClip = null
  clip = keys.flatMap((r) => { const k = tracksOf(s, r.layer)[r.track]?.find((x) => x.f === r.f); return k ? [{ track: r.track, key: structuredClone(k) }] : [] })
  toast(`${clip.length} keyframe disalin`); return true
}
export function pasteKeys() {
  const { sel, frame } = get()
  if (layerClip) { const l = freshLayer(layerClip); if (l.type === 'image' && l.follow && !scene().layers.some((x) => x.type === 'actor' && x.characterId === (l as ImageLayer).follow!.who)) { l.follow = undefined; l.tracks.transform = [{ ...l.tracks.transform[0], f: 0, x: 0, y: 0 }] } edit((_, s) => { s.layers.push(l) }); set({ sel: { type: 'layer', id: l.id }, keys: [] }); return }
  if (!clip.length) return
  const id = sel?.type === 'camera' ? CAMERA : sel?.type === 'layer' ? sel.id : null
  if (!id) return toast('Pilih tokoh atau kamera tujuan dulu.')
  const min = Math.min(...clip.map((c) => c.key.f)), refs: KeyRef[] = []
  edit((_, s) => { const t = tracksOf(s, id); for (const c of clip) if (t[c.track]) { const f = c.key.f - min + frame; putKey(t[c.track]!, { ...c.key, f }); refs.push({ layer: id, track: c.track, f }) } })
  set({ keys: refs })
}

// ---------- Isi adegan ----------
export const addAsset = (p: Project, a: Omit<Asset, 'id'>): ID => { const id = uid(); p.assets.push({ ...a, id }); return id }
export function addImageLayer(a: Asset, kind: 'background' | 'prop') {
  const id = uid()
  edit((p, s) => {
    if (!p.assets.some((x) => x.id === a.id)) p.assets.push(a)
    const sc = kind === 'background' ? Math.max(p.width / a.w, p.height / a.h) : Math.min(1, (p.height * 0.35) / a.h, (p.width * 0.5) / a.w)
    const l: ImageLayer = { id, type: 'image', name: a.name, assetId: a.id, locked: kind === 'background', tracks: { transform: [{ f: 0, x: 0, y: 0, scale: sc, rot: 0, opacity: 1 }] } }
    if (kind === 'background') { const i = s.layers.findIndex((x) => !(x.type === 'image' && x.locked)); s.layers.splice(i < 0 ? s.layers.length : i, 0, l) } else s.layers.push(l)
  })
  set({ sel: { type: 'layer', id }, keys: [] })
}
export function addActor(characterId: ID) {
  const id = uid()
  edit((p, s) => {
    const c = p.characters.find((x) => x.id === characterId)!, count = s.layers.filter((l) => l.type === 'actor').length
    const view: ViewName = (['front', 'quarter', 'side', 'back'] as ViewName[]).find((v) => c.views[v]) ?? 'front'
    const same = s.layers.filter((l) => l.type === 'actor' && l.characterId === characterId).length
    // Pernah dipakai di adegan lain: ukuran dan tinggi pijaknya disamakan
    const i = p.scenes.indexOf(s), before = [...p.scenes.slice(0, i).reverse(), ...p.scenes.slice(i + 1)].flatMap((q) => q.layers).find((l) => l.type === 'actor' && l.characterId === characterId)
    const last = before && before.tracks.transform[before.tracks.transform.length - 1]
    s.layers.push({
      id, type: 'actor', name: same ? `${c.name} ${same + 1}` : c.name, characterId, autoBlink: true, autoIdle: true,
      tracks: {
        transform: [{ f: 0, x: [0, 0.22, -0.22, 0.36, -0.36][count % 5] * p.width, y: last?.y ?? p.height * 0.44, scale: last?.scale ?? +(Math.min(p.height * 0.8, p.width * 1.1) / 920).toFixed(3), rot: 0, opacity: 1 }],
        pose: [{ f: 0, r: {}, hx: 0, hy: 0 }], view: [{ f: 0, view, flip: false }], emotion: [{ f: 0, emo: 'netral', amount: 1, gx: 0, gy: 0 }], mouth: [],
      },
    })
  })
  set({ sel: { type: 'layer', id }, keys: [] })
}
const charIn = (p: Project): CharOf => (id) => p.characters.find((c) => c.id === id)
export function removeLayer(id: ID) {
  edit((p, s) => { // benda yang menempel ke tokoh ini tetap di tempat terakhirnya
    const gone = findLayer(s, id), who = gone?.type === 'actor' ? gone.characterId : null
    s.layers = s.layers.map((l) => (who && l.type === 'image' && l.follow?.who === who ? detach(charIn(p), s, l, get().frame, p.fps) : l)).filter((l) => l.id !== id)
  }); set({ sel: null, keys: [] })
}
/** Tempelkan gambar ke tokoh, atau lepas (null). Gambarnya tidak bergeser di frame ini. */
export const setFollow = (id: ID, g: Follow | null) => edit((p, s) => { const i = s.layers.findIndex((l) => l.id === id), l = s.layers[i]; if (l?.type !== 'image') return; const f = get().frame; s.layers[i] = g ? attach(charIn(p), s, l, g, f, p.fps) : detach(charIn(p), s, l, f, p.fps) })
export const patchFollow = (id: ID, patch: Partial<Follow>, merge: string | null = null) => edit((_, s) => { const l = findLayer(s, id); if (l?.type === 'image' && l.follow) Object.assign(l.follow, patch) }, merge)
/** Ganti gambarnya saja. Lebar, letak, dan gerakannya tetap. */
export const swapImage = (id: ID, a: Asset) => edit((p, s) => { const l = findLayer(s, id); if (l?.type !== 'image') return; const old = p.assets.find((x) => x.id === l.assetId); if (!p.assets.some((x) => x.id === a.id)) p.assets.push(a); l.assetId = a.id; if (old) for (const k of l.tracks.transform) k.scale = +((k.scale * old.w) / a.w).toFixed(5) })

export function moveLayer(id: ID, d: 1 | -1) {
  edit((_, s) => { const i = s.layers.findIndex((l) => l.id === id), j = i + d; if (i < 0 || j < 0 || j >= s.layers.length) return; const [l] = s.layers.splice(i, 1); s.layers.splice(j, 0, l) })
}
export function patchLayer(id: ID, patch: Partial<Pick<Layer, 'name' | 'hidden' | 'locked'>> & Partial<Pick<ActorLayer, 'autoBlink' | 'autoIdle'>> & Partial<Pick<ImageLayer, 'flip'>>, merge: string | null = null) { edit((_, s) => { Object.assign(findLayer(s, id)!, patch) }, merge) }
export function addAudio(a: Asset) {
  const id = uid(), start = get().frame
  edit((p, s) => {
    if (!p.assets.some((x) => x.id === a.id)) p.assets.push(a)
    s.audio.push({ id, assetId: a.id, name: a.name, start, gain: 1 })
    s.length = Math.max(s.length, start + Math.ceil((a.duration ?? 0) * p.fps)) // adegan memanjang mengikuti audio
  })
  set({ sel: { type: 'audio', id }, keys: [] })
}
export const patchAudio = (id: ID, patch: Partial<AudioClip>, merge: string | null = null) => edit((_, s) => { Object.assign(s.audio.find((a) => a.id === id)!, patch) }, merge)
export function removeAudio(id: ID) { edit((_, s) => { s.audio = s.audio.filter((a) => a.id !== id) }); set({ sel: null }) }

/** Pasang bentuk mulut ke tokoh. from/to dalam frame adegan. only: rentang ucapan tokoh ini dalam detik di file; di luar itu mulutnya diam. */
export function applyLipsync(clipId: ID, actorId: ID, from?: number, to?: number, only?: [number, number][]) {
  edit((p, s) => {
    const c = s.audio.find((a) => a.id === clipId)!, a = p.assets.find((x) => x.id === c.assetId), t0 = clipIn(c)
    const cues = (c.cues ?? []).map((q) => ({ ...q, start: q.start - t0, end: q.end - t0 })), frames = cuesToFrames(cues, p.fps, clipDur(c, a))
    if (only) frames.forEach((_, f) => { const t = t0 + (f + 0.5) / p.fps; if (!only.some(([x, y]) => t >= x && t < y)) frames[f] = 'X' })
    const actor = findLayer(s, actorId) as ActorLayer
    actor.tracks.mouth = mergeMouth(actor.tracks.mouth, frames, c.start, from, to)
  }, 'lipsync-' + clipId)
}
/** Pembagian ucapan per tokoh dari naskah "Nama: ucapan". null = bukan dialog. */
export function speakerRanges(text: string, actors: { id: ID; name: string }[], words: { start: number; end: number }[], count: (t: string) => number) {
  const lines = parseScript(text, actors.map((a) => a.name)); if (!lines) return null
  const by = new Map<ID, [number, number][]>(), others = new Set<string>(); let i = 0
  for (const l of lines) {
    const n = count(l.text), w = words.slice(i, i + n); i += n
    const who = actors.find((a) => sameName(l.speaker, a.name)); if (!who) { if (l.speaker) others.add(l.speaker); continue }
    if (w.length) by.set(who.id, [...(by.get(who.id) ?? []), [w[0].start - 0.04, w[w.length - 1].end + 0.08]])
  }
  return { by, others: [...others] }
}
export function mergeMouth(old: MouthKey[], frames: Viseme[], start: number, from = start, to = start + frames.length): MouthKey[] {
  const a = Math.max(from, start), b = Math.min(to, start + frames.length)
  if (b <= a) return old
  const after = evalMouth(old, b), out = old.filter((k) => k.f < a)
  let last = out.length ? out[out.length - 1].v : null
  for (let f = a; f < b; f++) { const v = frames[f - start]; if (v !== last) { out.push({ f, v }); last = v } }
  const rest = old.filter((k) => k.f > b), end = old.length ? after : 'X'
  if (end !== last) out.push({ f: b, v: end })
  return [...out, ...rest]
}

/** Ganti fps tanpa mengubah tempo: semua keyframe digeser ke waktu yang sama. */
export function rescaleFps(p: Project, fps: number) {
  const k = fps / p.fps, r = (f: number) => Math.round(f * k)
  for (const s of p.scenes) {
    s.length = Math.max(1, r(s.length))
    for (const a of s.audio) a.start = r(a.start)
    for (const x of s.fx ?? []) { x.from = r(x.from); if (x.to !== undefined) x.to = Math.max(x.from + 1, r(x.to)) }
    for (const l of s.layers) if (l.type === 'image' && l.follow) { const g = l.follow; g.from = r(g.from); if (g.to !== undefined) g.to = Math.max(g.from, r(g.to)) }
    for (const x of s.subs ?? []) { x.a = r(x.a); x.b = Math.max(x.a + 1, r(x.b)); if (x.w) x.w = x.w.map(r) }
    for (const t of [s.camera, ...s.layers.flatMap((l) => Object.values(l.tracks))] as KeyBase[][]) {
      const m = new Map<number, KeyBase>(); for (const x of t) m.set(r(x.f), { ...x, f: r(x.f) })
      t.splice(0, t.length, ...m.values())
    }
  }
  p.fps = fps
}
// ---------- Adegan ----------
const freshLayer = (l: Layer): Layer => ({ ...structuredClone(l), id: uid() })
export const sceneIndex = () => { const p = get().project!; return p.scenes.indexOf(scene(p)) }
export function gotoScene(id: ID, frame = 0) {
  const p = get().project!, from = scene(p), to = sceneIn(p, id), sel = get().sel
  const old = sel?.type === 'layer' ? findLayer(from, sel.id) : undefined // tokoh yang sama tetap terpilih di adegan tujuan
  const same = old?.type === 'actor' ? to.layers.find((l) => l.type === 'actor' && l.characterId === old.characterId) : undefined
  set({ sceneId: to.id, frame: Math.max(0, Math.min(to.length - 1, frame)), keys: [], range: null, sel: to === from ? sel : sel?.type === 'camera' ? sel : same ? { type: 'layer', id: same.id } : null })
}
const freeSceneName = (p: Project) => { let n = p.scenes.length + 1; while (p.scenes.some((s) => s.name === `Adegan ${n}`)) n++; return `Adegan ${n}` }
/** Potong efek di frame at. Waktu di paruh kedua dilanjutkan (from jadi minus), jadi hujan dan kabut tidak melompat. */
const cutFx = (x: Fx, at: number): [Fx | null, Fx | null] => [x.from < at ? x : null, (x.to ?? Infinity) > at ? { ...x, id: uid(), from: x.from - at, ...(x.from > 0 ? { late: true } : {}), ...(x.to !== undefined ? { to: x.to - at } : {}) } : null]
/** Keadaan adegan di frame f, jadi titik awal adegan lanjutan. */
export function snapshotScene(s: Scene, f: number, name: string, length: number, p?: Project): Scene {
  // Motor yang masih dinaiki di frame terakhir tetap di bawah tokohnya; lanjut jalan kalau gerakan naik motornya dipasang lagi
  const hold = (l: Layer): Layer => { const g = l.type === 'image' && p && l.follow; if (!g || l.type !== 'image') return l; const on = f >= g.from && f <= (g.to ?? Infinity); return on ? { ...l, follow: { ...g, from: g.from - f, to: g.roll || g.to === undefined ? undefined : 0 } } : detach(charIn(p), s, l, f, p.fps) }
  const one = (l: Layer): Layer => ({ ...l, id: uid(), tracks: Object.fromEntries(Object.entries(l.tracks).map(([n, t]) => [n, n === 'mouth' ? [] : [{ ...stateKey(n as TrackName, t as KeyBase[], f), f: 0 }]])) } as Layer)
  return { id: uid(), name, length, audio: [], ...(s.fx?.length ? { fx: s.fx.flatMap((x) => cutFx(x, s.length)[1] ?? []).map((x) => ({ ...x, to: undefined })) } : {}), layers: s.layers.map(hold).map(one), camera: [{ ...(stateKey('camera', s.camera, f) as CameraKey), f: 0 }] }
}
export function addScene(kind: 'kosong' | 'lanjutan' | 'salinan') {
  const p = get().project!, s = scene(p), name = freeSceneName(p)
  const n = kind === 'kosong' ? emptyScene(name, p.fps * 5) : kind === 'lanjutan' ? snapshotScene(s, s.length - 1, name, p.fps * 5, p)
    : { ...structuredClone(s), id: uid(), name: s.name + ' (salinan)', layers: s.layers.map(freshLayer), audio: s.audio.map((a) => ({ ...structuredClone(a), id: uid() })), fx: s.fx?.map((x) => ({ ...x, id: uid() })), subs: s.subs?.map((x) => ({ ...x, id: uid() })) }
  edit((q) => { q.scenes.splice(q.scenes.findIndex((x) => x.id === s.id) + 1, 0, n) }); gotoScene(n.id)
}
export function removeScene(id = scene().id) {
  const p = get().project!, i = p.scenes.findIndex((s) => s.id === id)
  if (p.scenes.length < 2) return toast('Project butuh minimal satu adegan.')
  const next = p.scenes[i + 1] ?? p.scenes[i - 1]
  if (id === scene(p).id) gotoScene(next.id)
  edit((q) => { q.scenes.splice(i, 1) }); toast(`${p.scenes[i].name} dihapus. Ctrl+Z untuk mengembalikan.`)
}
export function moveScene(id: ID, to: number) {
  edit((p) => { const i = p.scenes.findIndex((s) => s.id === id), j = Math.max(0, Math.min(p.scenes.length - 1, to)); if (i < 0 || i === j) return; const [s] = p.scenes.splice(i, 1); p.scenes.splice(j, 0, s) })
}
/** Bagi adegan jadi dua di frame `at`. Gambar dan suara di kedua sisi sama seperti sebelum dipotong. */
export function cutScene(p: Project, s: Scene, at: number, name: string): [Scene, Scene] {
  const names = s.layers.filter((l) => l.type === 'actor').map((l) => l.name), assets = new Map(p.assets.map((a) => [a.id, a]))
  const left = <K extends KeyBase>(n: string, t: K[]): K[] => { const i = t.findIndex((k) => k.f >= at); return i < 0 ? t : t.slice(0, n === 'mouth' || n === 'view' ? i : i + 1) } // satu keyframe setelah potongan disimpan supaya geraknya tidak berubah
  const right = (n: string, t: KeyBase[]): KeyBase[] => {
    if (!t.length) return []
    const i = keyIndex(t, at), prev = t[Math.max(0, i)], rest = t.filter((k) => k.f > at).map((k) => ({ ...structuredClone(k), f: k.f - at }))
    // Terpotong di tengah gerakan halus: keyframe asalnya dibawa di frame minus, supaya lengkung geraknya persis sama
    if (i >= 0 && prev.f < at && rest.length && n !== 'mouth' && n !== 'view' && prev.ease !== 'hold' && (n === 'emotion' || (prev.ease ?? 'smooth') === 'smooth')) return [{ ...structuredClone(prev), f: prev.f - at }, ...rest]
    return [{ ...stateKey(n as TrackName, t, at), f: 0, ...(prev.ease ? { ease: prev.ease } : {}) } as KeyBase, ...rest]
  }
  const map = (l: Layer, fn: (n: string, t: KeyBase[]) => KeyBase[]) => Object.fromEntries(Object.entries(l.tracks).map(([n, t]) => [n, fn(n, t as KeyBase[])]))
  const A: AudioClip[] = [], B: AudioClip[] = [], halves = s.layers.map((l) => (l.type === 'image' ? cutFollow(charIn(p), s, l, at, p.fps) : [l, l]) as [Layer, Layer])
  for (const c of s.audio) {
    const end = c.start + clipDur(c, assets.get(c.assetId)) * p.fps
    if (end <= at) { A.push(c); continue }
    if (c.start >= at) { B.push({ ...structuredClone(c), id: uid(), start: c.start - at }); continue }
    const t = clipIn(c) + (at - c.start) / p.fps, n = c.words ? c.words.filter((w) => w < t).length : 0
    const tx = c.text && c.words ? splitScript(c.text, names, c.words.length, n) : null
    A.push({ ...c, out: t, cues: c.cues?.filter((q) => q.start < t), ...(tx ? { text: tx[0], words: c.words!.slice(0, n), ends: c.ends?.slice(0, n) } : { words: undefined, ends: undefined }) })
    B.push({ ...c, id: uid(), start: 0, in: t, cues: c.cues?.filter((q) => q.end > t), ...(tx ? { text: tx[1], words: c.words!.slice(n), ends: c.ends?.slice(n) } : { words: undefined, ends: undefined }) })
  }
  const fx = (s.fx ?? []).map((x) => cutFx(x, at)), some = <T>(t: (T | null)[]) => t.filter((x): x is T => !!x)
  const subs: [Sub | null, Sub | null][] = (s.subs ?? []).map((x) => [x.a < at ? { ...x, b: Math.min(x.b, at) } : null, x.b > at ? { ...x, id: uid(), a: Math.max(0, x.a - at), b: x.b - at, ...(x.w ? { w: x.w.map((f) => f - at) } : {}) } : null])
  const extra = (i: 0 | 1) => ({ ...(s.fx ? { fx: some(fx.map((x) => x[i])) } : {}), ...(s.subs ? { subs: some(subs.map((x) => x[i])) } : {}) })
  return [
    { ...s, ...extra(0), length: at, audio: A, camera: left('camera', s.camera), layers: halves.map(([l]) => ({ ...l, tracks: map(l, left) } as Layer)) },
    { id: uid(), name, ...extra(1), length: s.length - at, audio: B, camera: right('camera', s.camera) as CameraKey[], layers: halves.map(([, l]) => ({ ...l, id: uid(), tracks: map(l, right) } as Layer)) },
  ]
}
export function splitScene() {
  const p = get().project!, s = scene(p), f = get().frame
  if (f < 1) return toast('Pindahkan playhead ke titik potong dulu.')
  const [a, b] = cutScene(p, s, f, freeSceneName(p))
  edit((q) => { q.scenes.splice(q.scenes.findIndex((x) => x.id === s.id), 1, a, b) }); gotoScene(b.id)
}
export const patchScene = (patch: Partial<Pick<Scene, 'name' | 'length'>>, merge: string | null = null) => { edit((_, s) => { Object.assign(s, patch) }, merge); if (get().frame >= scene().length) set({ frame: scene().length - 1 }) }
// ---------- Suasana ----------
export function addFx(kind: FxKind) {
  const { range, project, sel } = get(), p = project!, s = scene(p), d = FX[kind].def, id = uid(), from = range ? range[0] : kind === 'petir' ? get().frame : 0
  const actors = s.layers.filter((l): l is ActorLayer => l.type === 'actor' && !l.hidden), who = (sel?.type === 'layer' && actors.find((l) => l.id === sel.id)) || actors[0]
  const needsDark = (kind === 'senter' || kind === 'lampu') && !(s.fx ?? []).some((x) => x.kind === 'malam')
  edit((_, q) => {
    q.fx ??= []
    if (needsDark) q.fx.push({ id: uid(), kind: 'malam', from, fade: 0.5, amount: 1, ...FX.malam.def, ...(range ? { to: range[1] } : {}) })
    q.fx.push({ id, kind, from, fade: 0.5, amount: 1, ...d, ...(range ? { to: range[1] } : {}), ...(kind === 'senter' && who ? { who: who.characterId, hand: 'R' as const } : {}) })
  })
  set({ sel: { type: 'fx', id }, keys: [] }); if (needsDark) toast('Efek Malam ikut dipasang supaya cahayanya kelihatan.')
}
/** Pasang beberapa efek sekaligus untuk seluruh adegan atau bagian yang ditandai. Efek sejenis di adegan ini diganti. */
export function addPreset(items: (Partial<Fx> & { kind: FxKind })[]) {
  const { range } = get(), s = scene(), who = s.layers.find((l): l is ActorLayer => l.type === 'actor' && !l.hidden)
  edit((_, q) => { q.fx = [...(q.fx ?? []).filter((x) => !items.some((i) => i.kind === x.kind)), ...items.map((i) => ({ id: uid(), from: range ? range[0] : 0, ...(range ? { to: range[1] } : {}), fade: 0.5, amount: 1, ...FX[i.kind].def, ...i, ...(i.kind === 'senter' && who ? { who: who.characterId, hand: 'R' as const } : {}) }))] })
  set({ sel: { type: 'fx', id: '' }, keys: [] })
}
export const patchFx = (id: ID, patch: Partial<Fx>, merge: string | null = null) => edit((_, s) => { const x = s.fx?.find((q) => q.id === id); if (!x) return; Object.assign(x, patch); if (patch.from !== undefined) delete x.late }, merge)
export function removeFx(id: ID) { edit((_, s) => { s.fx = s.fx?.filter((x) => x.id !== id) }); set({ sel: null }) }
/** Pasang efek yang sama di semua adegan lain, menggantikan efek sejenis di sana. */
export function spreadFx(id: ID) {
  const x = scene().fx?.find((q) => q.id === id), n = get().project!.scenes.length - 1; if (!x) return
  edit((p, s) => { for (const q of p.scenes) if (q !== s && q.id !== s.id) q.fx = [...(q.fx ?? []).filter((y) => y.kind !== x.kind), { ...x, id: uid(), from: 0, to: undefined, late: undefined }] }); toast(`${FX[x.kind].label} dipasang di ${n} adegan lain.`)
}
// ---------- Subtitle ----------
export const setStyle = (patch: Partial<SubStyle>, merge: string | null = null) => edit((p) => { p.subStyle = { ...styleOf(p), ...patch } }, merge)
export function addSub() {
  const p = get().project!, s = scene(p), a = get().frame, id = uid(), next = (s.subs ?? []).find((x) => x.a > a)?.a ?? s.length
  if ((s.subs ?? []).some((x) => a >= x.a && a < x.b)) return toast('Sudah ada subtitle di frame ini. Klik di timeline untuk mengubahnya.')
  edit((_, q) => { q.subs = [...(q.subs ?? []), { id, a, b: Math.max(a + 1, Math.min(next, a + p.fps * 2)), text: 'Tulis di sini' }].sort((x, y) => x.a - y.a) }); set({ sel: { type: 'sub', id }, keys: [] })
}
export const patchSub = (id: ID, patch: Partial<Sub>, merge: string | null = null) => edit((_, s) => { const x = s.subs?.find((q) => q.id === id); if (x) { Object.assign(x, patch); s.subs!.sort((q, r) => q.a - r.a) } }, merge)
export function removeSub(id: ID) { edit((_, s) => { s.subs = s.subs?.filter((x) => x.id !== id) }); set({ sel: null }) }

/** Akhir suara terakhir di adegan, dalam frame (0 = tidak ada suara). */
export const audioEnd = (p: Project, s: Scene) => Math.ceil(Math.max(0, ...s.audio.map((c) => c.start + clipDur(c, p.assets.find((a) => a.id === c.assetId)) * p.fps)) - 1e-6)

export function setFps(fps: number) { const old = get().project!.fps; edit((p) => rescaleFps(p, fps)); set({ frame: Math.round((get().frame * fps) / old), range: null, keys: [] }) }
export const lastFrame = () => scene().length - 1
export const goto = (f: number) => set({ frame: Math.max(0, Math.min(lastFrame(), Math.round(f))) })
export const charById = (id: ID): Character | undefined => get().project?.characters.find((c) => c.id === id)
