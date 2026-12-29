import { useEffect, useRef, useState } from 'react'
import { textToWords } from '../../shared/align'
import { parseScript, sameName, spokenText } from '../../shared/script'
import { clipDur, clipIn, VIEW_LABEL, VIEWS, VISEMES, type ActorLayer, type AudioClip, type Character, type Ease, type EmotionKey, type FaceRig, type Follow, type ID, type ImageLayer, type Viseme } from '../../shared/types'
import { applyMove, applyShot, frameShot, type Framing, type Move } from '../core/camera'
import { artBox, drawArt, tilted, useArt } from '../core/artface'
import { emoLabel, emotionParams, EYE_SETS, EMOTIONS, evalCamera, evalEmotion, evalMouth, evalPose, evalTransform, evalView, expressions, keyIndex, MOUTH_SETS, resolveView, type Pose } from '../core/eval'
import { drawFace, facePart } from '../core/face'
import { loadImage, readyImage } from '../core/stage'
import { busy, imageAsset } from '../core/library'
import { applyLipsync, audioEnd, charById, deleteKeys, edit, endMerge, findLayer, get, patchAudio, patchFollow, patchLayer, patchScene, removeAudio, removeLayer, scene, set, setCamera, setEmotion, setFollow, setFps, setMouth, setPose, setTransform, setView, speakerRanges, swapImage, toast, tracksOf, useApp } from '../core/state'
import { Check, Icon, IconBtn, Num, Section, Slider } from './bits'
import { FxPanel, MotionSection, SubPanel } from './Extras'
import { CharThumb } from './Library'
import { subtitleAll } from '../core/subtitle'

const VIS_LABEL: Record<Viseme, string> = { X: 'Diam', A: 'M, B, P', B: 'I, S, T', C: 'E', D: 'A', E: 'O', F: 'U', G: 'F, V', H: 'L' }
let poseClip: Pose | null = null

export function Inspector() {
  const sel = useApp((s) => s.sel), project = useApp((s) => s.project)!, keys = useApp((s) => s.keys)
  const s = scene(project)
  const layer = sel?.type === 'layer' ? findLayer(s, sel.id) : undefined, clip = sel?.type === 'audio' ? s.audio.find((a) => a.id === sel.id) : undefined
  return (
    <aside className="inspector">
      {keys.length > 0 && <KeyPanel />}
      {sel?.type === 'camera' ? <CameraPanel /> : sel?.type === 'fx' ? <FxPanel id={sel.id} /> : sel?.type === 'sub' ? <SubPanel id={sel.id} /> : clip ? <AudioPanel clip={clip} /> : layer?.type === 'actor' ? <ActorPanel l={layer} /> : layer ? <ImagePanel l={layer} /> : <ProjectPanel />}
    </aside>
  )
}
function KeyPanel() {
  const keys = useApp((s) => s.keys), p = useApp((s) => s.project)!
  const first = tracksOf(scene(p), keys[0].layer)[keys[0].track]?.find((k) => k.f === keys[0].f), ease = first?.ease ?? 'smooth'
  if (!first) return null
  const step = keys.every((k) => k.track === 'mouth' || k.track === 'view')
  const setEase = (e: Ease) => edit((_, s) => { for (const k of keys) { const x = tracksOf(s, k.layer)[k.track]?.find((q) => q.f === k.f); if (x) x.ease = e } })
  return (
    <Section title={keys.length > 1 ? `${keys.length} keyframe dipilih` : `Keyframe di frame ${keys[0].f}`} right={<IconBtn n="trash" label="Hapus keyframe (Delete)" onClick={() => deleteKeys(keys)} />}>
      {!step && <><div className="seg fill">{([['smooth', 'Halus'], ['linear', 'Rata'], ['hold', 'Tahan']] as [Ease, string][]).map(([e, n]) => <button key={e} className={ease === e ? 'on' : ''} onClick={() => setEase(e)}>{n}</button>)}</div>
        <p className="hint">{ease === 'hold' ? 'Diam sampai keyframe berikutnya, lalu langsung berganti.' : ease === 'linear' ? 'Bergerak dengan kecepatan tetap.' : 'Mulai pelan, berhenti pelan.'}</p></>}
    </Section>
  )
}
function LayerHead({ id, name }: { id: ID; name: string }) {
  return <div className="lhead"><input className="text title" aria-label="Nama" value={name} onChange={(e) => patchLayer(id, { name: e.target.value }, 'name')} onBlur={endMerge} /><IconBtn n="trash" label="Hapus dari adegan" onClick={() => removeLayer(id)} /></div>
}
function TransformPanel({ id }: { id: ID }) {
  const frame = useApp((s) => (s.playing ? -1 : s.frame)), p = useApp((s) => s.project)!, l = findLayer(scene(p), id)!
  const t = evalTransform(l.tracks.transform, frame < 0 ? get().frame : frame)
  return (
    <Section title="Posisi">
      <div className="nums"><Num label="X" value={t.x} onChange={(x, m) => setTransform(id, { x }, m)} /><Num label="Y" value={t.y} onChange={(y, m) => setTransform(id, { y }, m)} />
        <Num label="Ukuran" unit="%" value={t.scale * 100} min={1} max={2000} onChange={(v, m) => setTransform(id, { scale: v / 100 }, m)} /><Num label="Putar" unit="°" value={t.rot} onChange={(rot, m) => setTransform(id, { rot }, m)} /></div>
      <Slider label="Terlihat" min={0} max={1} value={t.opacity} onChange={(opacity, m) => setTransform(id, { opacity }, m)} show={(v) => Math.round(v * 100) + '%'} />
    </Section>
  )
}
const picture = async (l: ImageLayer) => { const files = await busy('Memasukkan gambar…', () => window.api.importFiles('image')); if (files?.[0]) { const a = await busy('Memasukkan gambar…', () => imageAsset(files[0].file, files[0].name)); if (a && findLayer(scene(), l.id)) swapImage(l.id, a) } }
function ImagePanel({ l }: { l: ImageLayer }) {
  const p = useApp((s) => s.project)!, s = scene(p), actors = s.layers.filter((x): x is ActorLayer => x.type === 'actor'), g = l.follow, a = p.assets.find((x) => x.id === l.assetId), last = s.length - 1, up = (patch: Partial<Follow>, m: string | null = null) => patchFollow(l.id, patch, m)
  return (
    <>
      <LayerHead id={l.id} name={l.name} />
      <Section title="Gambar" right={<button className="btn sm" onClick={() => picture(l)}>Ganti gambar</button>}>
        <Check label="Balik kiri-kanan" value={!!l.flip} onChange={(flip) => patchLayer(l.id, { flip })} />
        {l.prop && <p className="hint">Punya gambar sendiri? Ganti di sini. Letak dan gerakannya tetap, dan gerakan berikutnya memakai gambar itu juga.</p>}
      </Section>
      {(actors.length > 0 || g) && <Section title="Menempel ke tokoh">
        <label className="fld">Ikut<select value={g?.who ?? ''} onChange={(e) => setFollow(l.id, e.target.value ? { who: e.target.value, from: 0, ...(g?.hand ? { hand: g.hand } : {}) } : null)}><option value="">Tidak menempel</option>{actors.map((x) => <option key={x.id} value={x.characterId}>{x.name}</option>)}{g && !actors.some((x) => x.characterId === g.who) && <option value={g.who}>Tokoh yang sudah dihapus</option>}</select></label>
        {g && <>
          <div className="seg fill">{([[undefined, 'Badan'], ['R', 'Tangan kanan'], ['L', 'Tangan kiri']] as [Follow['hand'], string][]).map(([h, n]) => <button key={n} className={g.hand === h ? 'on' : ''} onClick={() => setFollow(l.id, { ...g, hand: h })}>{n}</button>)}</div>
          <div className="nums"><Num label="Mulai frame" value={g.from} min={-1e6} max={g.to ?? last} onChange={(from, m) => up({ from }, m)} /><Num label="Sampai frame" value={Math.min(g.to ?? last, last)} min={g.from} max={last} onChange={(to, m) => up({ to: to >= last ? undefined : to }, m)} /></div>
          {a?.spin && <div className="row"><Num label="Putaran roda di tempat" unit="°/dtk" min={-3000} max={3000} step={30} value={g.roll ?? 0} onChange={(roll, m) => up({ roll: roll || undefined }, m)} /></div>}
          <p className="hint">Ikut bergerak bersama tokohnya di antara frame itu. Sebelum dan sesudahnya diam di tempat.</p>
        </>}
      </Section>}
      <TransformPanel id={l.id} />
    </>
  )
}
/** Wajah kecil untuk tombol. only: hanya daerah mata atau mulut. */
export function MiniFace({ rig, emo = 'netral', eyes, mouth, v = 'X', size = 46, only }: { rig: FaceRig; emo?: string; eyes?: string; mouth?: string; v?: Viseme; size?: number; only?: 'mouth' | 'eyes' }) {
  const ref = useRef<HTMLCanvasElement>(null), [, again] = useState(0)
  useEffect(() => {
    let live = true
    const c = ref.current!, d = devicePixelRatio, x = c.getContext('2d')!, art = useArt(rig), face = { p: emotionParams(emo, 1, eyes, mouth), gx: 0, gy: 0, v, blink: 0, emo, eyes, mouth }
    c.width = c.height = size * d; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height)
    const zoom = (b: { x: number; y: number; w: number; h: number }, m: number) => { const k = (size * d) / Math.max(b.w, b.h) * m; x.setTransform(k, 0, 0, k, c.width / 2 - (b.x + b.w / 2) * k, c.height / 2 - (b.y + b.h / 2) * k) }
    if (art) {
      const base = art.arts.find((a) => a.id === art.base) ?? art.arts[0], part = only === 'mouth' ? base.mouth : only === 'eyes' ? base.eyes : undefined, all = artBox(art)
      zoom(part ? { x: part.x, y: part.y, w: part.w, h: part.h } : { x: base.x, y: base.y, w: base.w, h: Math.min(all.h, base.h) }, only === 'mouth' ? 0.62 : only ? 0.86 : 0.98)
      const files = get().project!.assets
      drawArt(x, art, face, (id) => { const a = files.find((q) => q.id === id); if (!a) return null; const im = readyImage(a.file); if (!im) loadImage(a).then(() => { if (live) again((n) => n + 1) }, () => {}); return im })
    } else {
      const r = { ...rig, cover: false }, m = r.mouthSize, e = r.eyeSize
      x.fillStyle = r.skin; x.fillRect(0, 0, c.width, c.height)
      zoom(only === 'mouth' ? { x: r.mouth.x - m * 0.62, y: r.mouth.y - m * 0.5, w: m * 1.24, h: m * 1.24 } : only === 'eyes' ? { x: r.eyes.x - r.gap / 2 - e * 0.75, y: r.eyes.y - e, w: r.gap + e * 1.5, h: e * 1.6 } : facePart(r), 0.94)
      drawFace(x, r, face)
    }
    return () => { live = false }
  })
  return <canvas ref={ref} style={{ width: size, height: size }} />
}
const TABS = [['semua', 'Ekspresi'], ['mata', 'Mata'], ['mulut', 'Mulut']] as const
/** Pilihan ekspresi. Mata dan mulut bisa diambil dari ekspresi lain, jadi satu emosi punya banyak variasi. */
function EmotionPicker({ l, c, face, k }: { l: ActorLayer; c: Character; face: FaceRig; k?: EmotionKey }) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('semua'), art = useArt(face), list = expressions(c), emo = k?.emo ?? 'netral'
  const names = art ? art.arts.map((a) => a.name) : [], eyes = art ? ['tutup', ...art.arts.filter((a) => a.use !== 'mulut' && !tilted(art, a)).map((a) => a.name)] : Object.keys(EYE_SETS), mouths = art ? art.arts.filter((a) => a.use !== 'mata').map((a) => a.name) : Object.keys(MOUTH_SETS)
  const more = (cur: string | undefined, set: (v: string | undefined) => void, own: string[]) => !art && <label className="fld">Ambil dari ekspresi lain<select value={cur && !own.includes(cur) ? cur : ''} onChange={(e) => set(e.target.value || undefined)}><option value="">Tidak</option>{Object.keys(EMOTIONS).map((e) => <option key={e} value={e}>{emoLabel(e)}</option>)}</select></label>
  return (
    <>
      <div className="seg fill" role="tablist" aria-label="Bagian wajah">{TABS.map(([t, n]) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{n}{((t === 'mata' && k?.eyes) || (t === 'mulut' && k?.mouth)) && <i className="todo" title="Sudah diganti" />}</button>)}</div>
      {tab === 'semua' && <>
        <div className="faces">{list.map((e, i) => <button key={e} title={i < 10 ? `Tekan ${(i + 1) % 10}` : ''} className={emo === e ? 'on' : ''} onClick={() => setEmotion(l.id, { emo: e, amount: 1, eyes: undefined, mouth: undefined })}><MiniFace rig={face} emo={e} />{emoLabel(e)}</button>)}</div>
        {art && !names.includes(emo) && emo !== 'netral' && <p className="note">Ekspresi {emoLabel(emo)} tidak ada di gambar tokoh ini, jadi dipakai yang paling mirip.</p>}
        <p className="hint">Tekan 1–9 atau 0 sambil suara diputar untuk mengganti emosi di saat itu juga.</p>
      </>}
      {tab === 'mata' && <>
        <div className="faces"><button className={!k?.eyes ? 'on' : ''} onClick={() => setEmotion(l.id, { eyes: undefined })}><MiniFace rig={face} emo={emo} only="eyes" />Ikut ekspresi</button>{eyes.map((e) => <button key={e} className={k?.eyes === e ? 'on' : ''} onClick={() => setEmotion(l.id, { eyes: e })}><MiniFace rig={face} emo={emo} eyes={e} only="eyes" />{emoLabel(e)}</button>)}</div>
        {more(k?.eyes, (v) => setEmotion(l.id, { eyes: v }), eyes)}
      </>}
      {tab === 'mulut' && <>
        <div className="faces"><button className={!k?.mouth ? 'on' : ''} onClick={() => setEmotion(l.id, { mouth: undefined })}><MiniFace rig={face} emo={emo} only="mouth" />Ikut ekspresi</button>{mouths.map((e) => <button key={e} className={k?.mouth === e ? 'on' : ''} onClick={() => setEmotion(l.id, { mouth: e })}><MiniFace rig={face} emo={emo} mouth={e} only="mouth" />{emoLabel(e)}</button>)}</div>
        {more(k?.mouth, (v) => setEmotion(l.id, { mouth: v }), mouths)}
        <p className="hint">Dipakai saat tokoh diam. Waktu bicara, mulut mengikuti lipsync.</p>
      </>}
    </>
  )
}
function ActorPanel({ l }: { l: ActorLayer }) {
  const live = useApp((s) => (s.playing ? -1 : s.frame)); useApp((s) => s.project)
  const f = live < 0 ? get().frame : live, c = charById(l.characterId)
  if (!c) return <p className="hint pad">Data tokoh ini tidak ada lagi di project.</p>
  const v = evalView(l.tracks.view, f), pose = evalPose(l.tracks.pose, f), rv = resolveView(c, v.view)
  const own = rv?.name !== 'back' && rv?.rig.face, face = own && useArt(own) ? own : (c.views.front ?? c.views.quarter ?? c.views.side)?.face, drawn = face && !useArt(face), ek = l.tracks.emotion[Math.max(0, keyIndex(l.tracks.emotion, f))], gaze = evalEmotion(l.tracks.emotion, f), m = evalMouth(l.tracks.mouth, f)
  const mirror = () => { const r: Pose['r'] = {}; for (const [b, a] of Object.entries(pose.r)) r[(b.endsWith('L') && b.length > 3 ? b.slice(0, -1) + 'R' : b.endsWith('R') ? b.slice(0, -1) + 'L' : b) as keyof Pose['r']] = -a!; const s: Pose['s'] = {}; for (const [b, a] of Object.entries(pose.s ?? {})) s[(b.endsWith('L') ? b.slice(0, -1) + 'R' : b.slice(0, -1) + 'L') as keyof Pose['r']] = a; setPose(l.id, { r, hx: -pose.hx, hy: pose.hy, ...(pose.s ? { s } : {}), ...(pose.over ? { over: pose.over.map((x) => (x === 'L' ? 'R' : 'L')) } : {}) }) }
  return (
    <>
      <LayerHead id={l.id} name={l.name} />
      <Section title="Sudut" right={<IconBtn n="flip" label="Balik arah hadap" on={v.flip} onClick={() => setView(l.id, { flip: !v.flip })} />}>
        <div className="views">{VIEWS.map((n) => <button key={n} className={v.view === n ? 'on' : ''} disabled={!c.views[n]} onClick={() => setView(l.id, { view: n })} title={c.views[n] ? '' : 'Sudut ini belum dibuat. Buka Atur wayang.'}><CharThumb c={c} view={n} w={46} h={62} />{VIEW_LABEL[n]}</button>)}</div>
        {rv && rv.name !== v.view && <p className="hint">Sudut {VIEW_LABEL[v.view]} belum ada, sementara memakai {VIEW_LABEL[rv.name]}.</p>}
        <button className="btn sm" onClick={() => set({ rig: { characterId: c.id, view: v.view } })}><Icon n="brush" s={13} />Atur wayang</button>
      </Section>
      <MotionSection l={l} />
      {face && <Section title="Emosi">
        <EmotionPicker l={l} c={c} face={face} k={ek} />
        {drawn && <div className="gazerow"><GazePad x={gaze.gx} y={gaze.gy} onChange={(gx, gy) => setEmotion(l.id, { gx, gy }, 'gaze')} /><div><Slider label="Kuat" min={0} max={1.4} value={ek?.amount ?? 1} onChange={(amount, k) => setEmotion(l.id, { amount }, k)} show={(x) => Math.round(x * 100) + '%'} /><p className="hint">Geser titik untuk arah lirikan mata.</p></div></div>}
      </Section>}
      {face && <Section title="Mulut saat bicara" right={<button className="btn sm" onClick={() => { const a = scene().audio[0]; a ? set({ sel: { type: 'audio', id: a.id }, keys: [] }) : toast('Masukkan audio dulu di panel kiri.') }}>Lipsync dari audio</button>}>
        <div className="faces mouths">{VISEMES.map((x) => <button key={x} className={m === x ? 'on' : ''} onClick={() => setMouth(l.id, x)}><MiniFace rig={face} v={x} size={38} only="mouth" />{VIS_LABEL[x]}</button>)}</div>
      </Section>}
      <Section title="Pose">
        <p className="hint">Tarik titik kuning untuk tangan dan kaki, titik putih untuk siku, lutut, kepala, dan badan.</p>
        <div className="row wrap"><button className="btn sm" onClick={() => { poseClip = structuredClone(pose); toast('Pose disalin') }}>Salin</button><button className="btn sm" onClick={() => (poseClip ? setPose(l.id, structuredClone(poseClip)) : toast('Belum ada pose yang disalin.'))}>Tempel</button><button className="btn sm" onClick={mirror}>Tukar kiri-kanan</button><button className="btn sm" onClick={() => setPose(l.id, { r: {}, hx: 0, hy: 0 })}>Berdiri biasa</button></div>
        <Check label="Kedip otomatis" value={l.autoBlink} onChange={(autoBlink) => patchLayer(l.id, { autoBlink })} /><Check label="Napas halus" value={l.autoIdle} onChange={(autoIdle) => patchLayer(l.id, { autoIdle })} />
      </Section>
      <TransformPanel id={l.id} />
    </>
  )
}
function GazePad({ x, y, onChange }: { x: number; y: number; onChange: (x: number, y: number) => void }) {
  const mv = (e: React.PointerEvent) => { if (!(e.buttons & 1)) return; const r = e.currentTarget.getBoundingClientRect(), q = (v: number) => { const n = Math.max(-1, Math.min(1, v * 2 - 1)); return Math.abs(n) < 0.12 ? 0 : +n.toFixed(2) }; onChange(q((e.clientX - r.left) / r.width), q((e.clientY - r.top) / r.height)) }
  return <div className="gaze" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); mv(e) }} onPointerMove={mv} onPointerUp={endMerge} title="Arah lirikan"><i style={{ left: `${(x + 1) * 50}%`, top: `${(y + 1) * 50}%` }} /></div>
}
const FRAMINGS: [Framing, string][] = [['full', 'Seluruh badan'], ['medium', 'Setengah badan'], ['close', 'Close-up']]
const MOVES: [Move, string][] = [['in', 'Mendekat'], ['out', 'Menjauh'], ['left', 'Geser ke kiri'], ['right', 'Geser ke kanan'], ['jolt', 'Hentakan']]
function CameraPanel() {
  const live = useApp((s) => (s.playing ? -1 : s.frame)), p = useApp((s) => s.project)!, range = useApp((s) => s.range), s = scene(p), c = evalCamera(s.camera, live < 0 ? get().frame : live)
  const actors = s.layers.filter((l) => l.type === 'actor' && !l.hidden), [who, setWho] = useState<ID>(''), [cut, setCut] = useState(true), target = actors.find((a) => a.id === who) ?? actors[0]
  const shot = (k: Framing) => { const r = frameShot(p, s, get().frame, k, target?.id); r ? applyShot(r, cut) : toast('Tokoh ini belum punya gambar wayang.') }
  return (
    <>
      <Section title="Bidikan">
        <div className="seg fill"><button className={cut ? 'on' : ''} aria-pressed={cut} onClick={() => setCut(true)} title="Kamera langsung pindah di frame ini">Langsung pindah</button><button className={!cut ? 'on' : ''} aria-pressed={!cut} onClick={() => setCut(false)} title="Kamera bergerak dari keyframe sebelumnya">Bergerak halus</button></div>
        <div className="row wrap"><button className="btn sm" onClick={() => shot('wide')}>Seluruh latar</button>{actors.length > 1 && <button className="btn sm" onClick={() => shot('all')}>Semua tokoh</button>}</div>
        {actors.length > 0 && <><label className="fld">Tokoh<select value={target?.id} onChange={(e) => setWho(e.target.value)}>{actors.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          <div className="row wrap">{FRAMINGS.map(([k, n]) => <button key={k} className="btn sm" onClick={() => shot(k)}>{n}</button>)}</div></>}
      </Section>
      <Section title="Gerak kamera">
        <div className="row wrap">{MOVES.map(([k, n]) => <button key={k} className="btn sm" onClick={() => applyMove(k)}>{n}</button>)}</div>
        <p className="hint">{range ? `Dipasang di frame ${range[0]} sampai ${range[1] - 1}, sesuai tanda di timeline.` : 'Dipasang dari playhead sampai akhir adegan. Tandai Awal dan Akhir kalau hanya sebagian.'}</p>
      </Section>
      <Section title="Atur manual" right={<button className="btn sm" onClick={() => setCamera({ x: 0, y: 0, zoom: 1, rot: 0, shake: 0 })}>Kembali ke awal</button>}>
        <p className="hint">Geser di panggung untuk memindah kamera, scroll untuk zoom. Tiap perubahan membuat keyframe di frame sekarang.</p>
        <div className="nums"><Num label="X" value={c.x} onChange={(x, m) => setCamera({ x }, m)} /><Num label="Y" value={c.y} onChange={(y, m) => setCamera({ y }, m)} /><Num label="Zoom" unit="%" value={c.zoom * 100} min={10} max={1200} onChange={(v, m) => setCamera({ zoom: v / 100 }, m)} /><Num label="Putar" unit="°" value={c.rot} onChange={(rot, m) => setCamera({ rot }, m)} /></div>
        <Slider label="Getar" min={0} max={40} step={1} value={c.shake} onChange={(shake, m) => setCamera({ shake }, m)} show={(v) => v.toFixed(0)} />
      </Section>
    </>
  )
}
function AudioPanel({ clip }: { clip: AudioClip }) {
  const p = useApp((s) => s.project)!, range = useApp((s) => s.range), s = scene(p), actors = s.layers.filter((l) => l.type === 'actor')
  const [who, setWho] = useState<ID>(''), target = actors.find((a) => a.id === who) ?? actors[0], asset = p.assets.find((a) => a.id === clip.assetId)
  const names = actors.map((a) => a.name), lines = clip.text ? parseScript(clip.text, names) : null, cast = lines ? actors.filter((a) => lines.some((l) => sameName(l.speaker, a.name))) : []
  const go = async () => {
    if (!target) return toast('Masukkan tokoh ke adegan dulu.')
    const text = clip.text?.trim() ? spokenText(clip.text, names) : undefined
    await busy(text ? 'Mencocokkan teks dengan suara…' : 'Membaca gerak bibir dari suara…', async () => {
      const r = await window.api.lipsync(asset!.file, text, clipIn(clip), clipIn(clip) + clipDur(clip, asset)), who = lines && r.words ? speakerRanges(clip.text!, cast, r.words, (t) => textToWords(t).length) : null
      patchAudio(clip.id, { cues: r.cues, cueSource: r.source, words: r.words?.map((w) => w.start), ends: r.words?.map((w) => w.end) }, 'lipsync-' + clip.id)
      if (who) for (const a of cast) applyLipsync(clip.id, a.id, range?.[0], range?.[1], who.by.get(a.id) ?? []); else applyLipsync(clip.id, target.id, range?.[0], range?.[1])
      endMerge()
      toast(who ? `Lipsync ${cast.map((a) => a.name).join(' dan ')} selesai.${who.others.length ? ` ${who.others.join(', ')} tidak ada di adegan, jadi dianggap suara luar.` : ''}` : `Lipsync ${target.name} selesai. Koreksi di jalur Mulut kalau perlu.`)
    })
  }
  const subs = () => busy('Mencocokkan naskah dengan suara…', async () => { const r = await subtitleAll([s.id]); if (!r.count) return toast('Naskahnya tidak bisa dicocokkan dengan suara. Periksa teks dialognya.'); set({ sel: { type: 'sub', id: '' }, keys: [] }); toast(`${r.count} subtitle dibuat.`) })
  return (
    <>
      <div className="lhead"><input className="text title" aria-label="Nama" value={clip.name} onChange={(e) => patchAudio(clip.id, { name: e.target.value }, 'name')} onBlur={endMerge} /><IconBtn n="trash" label="Hapus dari timeline" onClick={() => removeAudio(clip.id)} /></div>
      <Section title="Lipsync">
        <label className="fld">Teks dialog<textarea rows={6} value={clip.text ?? ''} placeholder="Tempel naskah yang diucapkan di audio ini, persis urutannya." onChange={(e) => patchAudio(clip.id, { text: e.target.value }, 'text')} onBlur={endMerge} /></label>
        <p className="hint">{clip.text?.trim() ? 'Gerak bibir mengikuti ejaan teks, dicocokkan ke suara.' : 'Tanpa teks tetap bisa, tapi bentuk bibirnya kurang tepat.'}</p>
        {lines ? <p className="note">Dialog: {cast.map((a) => a.name).join(', ')}. Tiap tokoh hanya bicara di barisnya sendiri.</p>
          : <><label className="fld">Untuk tokoh<select value={target?.id ?? ''} onChange={(e) => setWho(e.target.value)} disabled={!actors.length}>{actors.length ? actors.map((a) => <option key={a.id} value={a.id}>{a.name}</option>) : <option value="">Belum ada tokoh di adegan</option>}</select></label>
            {actors.length > 1 && <p className="hint">Beberapa tokoh dalam satu rekaman? Tulis namanya di awal baris, misalnya “{actors[0].name}: Halo”.</p>}</>}
        {range && <p className="hint">Hanya dipasang di frame {range[0]} sampai {range[1] - 1}, sesuai tanda di timeline.</p>}
        <div className="row wrap"><button className="btn primary" onClick={go} disabled={!actors.length}>Buat lipsync</button><button className="btn" onClick={subs} disabled={!clip.text?.trim()} title={clip.text?.trim() ? '' : 'Isi teks dialognya dulu'}>Buat subtitle</button></div>
      </Section>
      <Section title="Suara"><Slider label="Volume" min={0} max={1} value={clip.gain} onChange={(gain, m) => patchAudio(clip.id, { gain }, m)} show={(v) => Math.round(v * 100) + '%'} /><div className="nums"><Num label="Mulai" unit="fr" min={0} value={clip.start} onChange={(start, m) => patchAudio(clip.id, { start }, m)} /></div>
        <div className="nums"><Num label="Dari" unit="dtk" min={0} max={clipIn(clip) + clipDur(clip, asset) - 0.05} step={0.1} digits={2} value={clipIn(clip)} onChange={(v, m) => patchAudio(clip.id, { in: v }, m)} /><Num label="Sampai" unit="dtk" min={clipIn(clip) + 0.05} max={asset?.duration ?? 0} step={0.1} digits={2} value={clipIn(clip) + clipDur(clip, asset)} onChange={(v, m) => patchAudio(clip.id, { out: v }, m)} /></div>
        <p className="hint">Bagian rekaman yang dipakai. Bisa juga dengan menarik ujungnya di timeline.</p></Section>
    </>
  )
}
const SIZES: [string, number, number][] = [['Mendatar 16:9', 1920, 1080], ['Tegak 9:16', 1080, 1920], ['Kotak 1:1', 1080, 1080]]
function ProjectPanel() {
  const p = useApp((s) => s.project)!, s = scene(p), size = SIZES.findIndex(([, w, h]) => w === p.width && h === p.height)
  return (
    <>
      <Section title="Adegan">
        <label className="fld">Nama adegan<input className="text" value={s.name} onChange={(e) => patchScene({ name: e.target.value }, 'scene-name')} onBlur={endMerge} /></label>
        <div className="row"><Num label="Panjang" unit="dtk" min={0.1} max={7200} step={0.5} digits={2} value={s.length / p.fps} onChange={(v, m) => patchScene({ length: Math.max(1, Math.round(v * p.fps)) }, m)} />
          {audioEnd(p, s) > 0 && <button className="btn sm" disabled={audioEnd(p, s) === s.length} onClick={() => patchScene({ length: audioEnd(p, s) })}>Pas dengan suara</button>}</div>
      </Section>
      <Section title="Project">
        <label className="fld">Kecepatan<select value={p.fps} onChange={(e) => setFps(+e.target.value)}>{[...new Set([12, 15, 24, 25, 30, 50, 60, p.fps])].sort((a, b) => a - b).map((f) => <option key={f} value={f}>{f} fps</option>)}</select></label>
        <label className="fld">Bentuk video<select value={size} onChange={(e) => { const [, w, h] = SIZES[+e.target.value]; edit((q) => { q.width = w; q.height = h }) }}>{size < 0 && <option value={-1}>{p.width} × {p.height}</option>}{SIZES.map(([n, w, h], i) => <option key={n} value={i}>{n} ({w} × {h})</option>)}</select></label>
        <label className="fld inline">Warna dasar<input type="color" value={p.background} onChange={(e) => edit((q) => { q.background = e.target.value }, 'bg')} onBlur={endMerge} /></label>
        <p className="hint">Mengganti fps tidak mengubah tempo. Keyframe ikut disesuaikan.</p>
      </Section>
      <Section title="Pintasan"><dl className="keys">{[['Spasi', 'putar / berhenti'], ['← →', 'pindah 1 frame'], ['Shift ← →', 'pindah 10 frame'], ['S', 'potong adegan'], ['1–9, 0', 'emosi tokoh terpilih'], ['PgUp PgDn', 'lompat antar keyframe'], ['Ctrl C / V', 'salin / tempel keyframe atau tokoh'], ['Ctrl Z / Y', 'batal / ulangi'], ['I / O', 'tandai awal / akhir'], ['Delete', 'hapus yang dipilih']].map(([k, d]) => <div key={k}><dt>{k}</dt><dd>{d}</dd></div>)}</dl></Section>
    </>
  )
}
