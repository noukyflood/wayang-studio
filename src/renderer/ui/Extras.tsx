import { useEffect, useMemo, useRef, useState } from 'react'
import type { ActorLayer, Fx, FxKind, ViewName, ViewRig } from '../../shared/types'
import { FX, FX_KINDS, PRESETS } from '../core/fx'
import { evalView, resolveView } from '../core/eval'
import { apply, type Mat } from '../core/math'
import { applyMotion, DIRS, forgetMotion, GROUPS, keepMotion, loadMotions, MOTIONS, poster, raiseArm, toMotion, type Dir, type Group, type Motion, type SavedMotion } from '../core/motion'
import { PROP_LABEL, type PropKind } from '../core/props'
import { boneMatrices, pivotPos, tipPos } from '../core/rig'
import { BONES } from '../../shared/types'
import { busy } from '../core/library'
import { scripted, subtitleAll } from '../core/subtitle'
import { styleOf } from '../core/subs'
import { addFx, addPreset, addSub, charById, edit, endMerge, get, goto, patchFx, patchSub, removeFx, removeSub, scene, set, setStyle, spreadFx, toast, useApp } from '../core/state'
import { Check, Icon, IconBtn, Num, Section, Slider } from './bits'

// ---------- Gerakan ----------
/** Tokoh garis dari sendi tokoh yang dipilih, dalam pose khas gerakannya. */
function MotionThumb({ m, rig, view, flip }: { m: Motion; rig: ViewRig; view: ViewName; flip: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null), w = 56, h = 62
  useEffect(() => {
    const d = devicePixelRatio, x = ref.current!.getContext('2d')!, { pose, rot } = poster(m, rig, view), bm = boneMatrices(rig, view, pose), J = Object.values(rig.joints), tall = -Math.min(...J.map((q) => q.y)), k = (h - 10) / (tall * 1.06), lying = Math.abs(rot) > 60
    const X = m.prop === 'motor' ? [-300, 510] : BONES.flatMap((b) => [pivotPos(rig, bm, b).x, tipPos(rig, bm, b).x]), mid = lying || (Math.max(...X) - Math.min(...X)) * k < w * 0.62 ? 0 : (Math.max(...X) + Math.min(...X)) / 2
    x.canvas.width = w * d; x.canvas.height = h * d
    const a = (rot * Math.PI) / 180, c = Math.cos(a) * k * (lying ? 0.9 : 1), s = Math.sin(a) * k * (lying ? 0.9 : 1), fit = lying ? 1 : Math.min(1, (w - 6) / ((Math.max(...X) - Math.min(...X) + 90) * k)), M: Mat = [c * fit, s * fit, -s * fit, c * fit, w / 2 + (lying ? tall * k * 0.45 : -mid * k * fit), h - (lying ? 14 : 5)]
    x.setTransform(d, 0, 0, d, 0, 0); if (flip) x.transform(-1, 0, 0, 1, w, 0)
    const P = (p: { x: number; y: number }) => apply(M, p), line = (color: string, lw: number, ...pts: { x: number; y: number }[]) => { x.strokeStyle = color; x.lineWidth = lw * k; x.beginPath(); pts.map(P).forEach((q, i) => (i ? x.lineTo(q.x, q.y) : x.moveTo(q.x, q.y))); x.stroke() }
    x.lineCap = x.lineJoin = 'round'; x.strokeStyle = '#4a5057'; x.lineWidth = 1; x.beginPath(); x.moveTo(4, h - 4.5); x.lineTo(w - 4, h - 4.5); x.stroke()
    if (m.prop) sketch(m.prop, tall / 915, line, (p, r, color) => { const q = P(p); x.strokeStyle = color; x.lineWidth = 34 * k; x.beginPath(); x.arc(q.x, q.y, r * k * fit, 0, 7); x.stroke() }, view)
    const limb = (n: 'L' | 'R', color: string) => { line(color, 62, pivotPos(rig, bm, `leg${n}`), pivotPos(rig, bm, `shin${n}`), pivotPos(rig, bm, `foot${n}`), tipPos(rig, bm, `foot${n}`)); line(color, 48, pivotPos(rig, bm, `arm${n}`), pivotPos(rig, bm, `fore${n}`), tipPos(rig, bm, `hand${n}`)) }
    limb('L', '#8b9197'); line('#e9e7e2', 120, pivotPos(rig, bm, 'torso'), tipPos(rig, bm, 'torso'))
    const n = pivotPos(rig, bm, 'head'), t = tipPos(rig, bm, 'head'), q = P({ x: n.x + (t.x - n.x) * 0.55, y: n.y + (t.y - n.y) * 0.55 }); x.fillStyle = '#e9e7e2'; x.beginPath(); x.arc(q.x, q.y, 88 * k, 0, 7); x.fill(); limb('R', '#ecaa48')
    if (m.hand) { const t = P(tipPos(rig, bm, `hand${m.hand}`)); x.fillStyle = '#7fb6cc'; x.beginPath(); x.arc(t.x, t.y, 4, 0, 7); x.fill() }
  }, [m, rig, view, flip])
  return <canvas ref={ref} style={{ width: w, height: h }} />
}
type Dot = { x: number; y: number }
/** Garis besar bendanya di gambar kecil gerakan. */
function sketch(kind: PropKind, u: number, line: (color: string, lw: number, ...p: Dot[]) => void, ring: (p: Dot, r: number, color: string) => void, view: ViewName) {
  const q = (x: number, y: number) => ({ x: x * u, y: y * u }), c = '#6d7880', back = view === 'side' || view === 'quarter'
  if (kind === 'motor') { ring(q(-196, -108), 90, c); ring(q(404, -108), 90, c); line(c, 60, q(-280, -350), q(40, -340), q(60, -160), q(290, -160), q(240, -520)); line(c, 30, q(240, -520), q(180, -515)) }
  else if (kind === 'kursi') { line(c, 30, q(-90, -190), q(90, -190)); line(c, 22, q(-80, -190), q(-88, -6)); line(c, 22, q(80, -190), q(82, -6)); if (back) line(c, 24, q(-90, -190), q(-108, -440)); else { line(c, 22, q(-98, -190), q(-100, -440)); line(c, 22, q(98, -190), q(100, -440)) } }
  else if (kind === 'bangku') { line(c, 34, q(back ? -300 : -240, -176), q(back ? 170 : 240, -176)); line(c, 22, q(back ? -260 : -190, -176), q(back ? -280 : -210, -6)); line(c, 22, q(back ? 120 : 190, -176), q(back ? 140 : 210, -6)) }
  else if (kind === 'kasur') line(c, 40, q(-480, -6), q(480, -6))
}
let lastGroup: Group = 'Pindah', lastDir: Dir = 'kanan', lastSec = 3, lastGear = true, lastSnap = false
export function MotionSection({ l }: { l: ActorLayer }) {
  const range = useApp((s) => s.range), frame = useApp((s) => (s.playing ? -1 : s.frame)), p = useApp((s) => s.project)!
  const [group, setGroup] = useState(lastGroup), [dir, setDir] = useState(lastDir), [sec, setSec] = useState(lastSec), [gear, setGear] = useState(lastGear), [snap, setSnap] = useState(lastSnap), [saved, setSaved] = useState<SavedMotion[]>([]), [name, setName] = useState('')
  useEffect(() => { loadMotions().then(setSaved, () => {}) }, [])
  const c = charById(l.characterId), v = evalView(l.tracks.view, frame < 0 ? get().frame : frame), rv = c && resolveView(c, v.view), mine = useMemo(() => saved.map(toMotion), [saved])
  if (!rv) return null
  const list = group === 'Buatan sendiri' ? mine : MOTIONS.filter((m) => m.group === group || m.also?.includes(group)), loops = list.some((m) => m.loop), rides = group === 'Kendaraan', aims = group === 'Pindah' || rides, dirs = rides ? DIRS.filter(([k]) => k === 'kanan' || k === 'kiri' || k === 'tempat') : DIRS, way = dirs.some(([k]) => k === dir) ? dir : 'tempat'
  const gears = [...new Set(list.flatMap((m) => (m.prop ? [PROP_LABEL[m.prop]] : [])))], deep = way === 'mendekat' || way === 'menjauh'
  const face: { view: ViewName; flip: boolean } = !aims || way === 'tempat' ? { view: rv.name, flip: v.flip } : way === 'mendekat' ? { view: 'front', flip: false } : way === 'menjauh' ? { view: 'back', flip: false } : { view: rv.name === 'quarter' ? 'quarter' : 'side', flip: way === 'kiri' }
  const shownFor = (m: Motion) => resolveView(c!, m.views && !m.views.includes(face.view) ? m.views.find((x) => c!.views[x]) ?? face.view : face.view)!
  const keep = async () => { if (!range) return; const n = name.trim(); if (!n) return toast('Beri nama gerakannya dulu.'); setSaved(await keepMotion(l, range[0], range[1] - 1, p.fps, n)); setName(''); toast(`${n} tersimpan, bisa dipakai tokoh lain dan project lain.`) }
  return (
    <Section title="Gerakan">
      <label className="fld"><select aria-label="Jenis gerakan" value={group} onChange={(e) => setGroup((lastGroup = e.target.value as Group))}>{GROUPS.map((g) => <option key={g}>{g}</option>)}</select></label>
      {aims && <label className="fld">Arah<select value={way} onChange={(e) => setDir((lastDir = e.target.value as Dir))}>{dirs.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>}
      {loops && !range && <div className="row"><Num label="Lama" unit="dtk" min={0.5} max={600} step={0.5} digits={1} value={sec} onChange={(x) => setSec((lastSec = x))} /></div>}
      {gears.length > 0 && <Check label={`Pasang ${gears.length > 1 ? 'bendanya' : gears[0]} juga`} value={gear} onChange={(x) => setGear((lastGear = x))} />}
      {(group === 'Duduk' || group === 'Tidur' || rides) && <Check label="Langsung di posisinya" value={snap} onChange={(x) => setSnap((lastSnap = x))} />}
      {list.length > 0 && <div className="faces motions">{list.map((m) => { const on = shownFor(m), off = deep && !!m.views; return <div key={m.id}><button disabled={off} title={off ? 'Gerakan ini hanya untuk arah kanan, kiri, atau di tempat' : undefined} onClick={() => applyMotion(l.id, m, way, sec, { gear, snap: snap && (group === 'Duduk' || group === 'Tidur' || rides) })}><MotionThumb m={m} rig={on.rig} view={on.name} flip={face.flip} />{m.label}</button>{group === 'Buatan sendiri' && <IconBtn n="close" s={11} label={`Hapus ${m.label} dari library`} onClick={() => { forgetMotion(m.id).then(setSaved, () => {}) }} />}</div> })}</div>}
      <p className="hint">{range ? `Dipasang mulai frame ${range[0]}${loops ? ` sampai ${range[1] - 1}` : ''}, sesuai tanda di timeline.` : 'Dipasang di posisi playhead, lalu playhead pindah ke akhir gerakan supaya bisa langsung disambung.'}</p>
      {group === 'Buatan sendiri' && (range ? <form className="row" onSubmit={(e) => { e.preventDefault(); keep() }}><input className="text" aria-label="Nama gerakan" placeholder="Nama gerakan" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn">Simpan</button></form>
        : <p className="hint">Untuk menyimpan gerakan buatan lu, tandai Awal dan Akhir bagiannya di timeline.</p>)}
    </Section>
  )
}

// ---------- Suasana ----------
export function FxPanel({ id }: { id: string }) {
  const p = useApp((s) => s.project)!, s = scene(p), x = s.fx?.find((q) => q.id === id)
  return (
    <>
      {x && <FxEdit x={x} />}
      {!x && <Section title="Suasana siap pakai"><div className="row wrap">{PRESETS.map((q) => <button key={q.label} className="btn sm" title={q.items.map((i) => FX[i.kind].label).join(', ')} onClick={() => addPreset(q.items)}>{q.label}</button>)}</div>
        <p className="hint">Mengganti efek sejenis di adegan ini, yang lain dibiarkan.</p></Section>}
      <Section title="Tambah efek"><div className="row wrap">{FX_KINDS.map((k: FxKind) => <button key={k} className="btn sm" title={FX[k].hint} onClick={() => addFx(k)}>{FX[k].label}</button>)}</div></Section>
      {!x && !!s.fx?.length && <Section title="Dipakai di adegan ini"><ul className="files">{s.fx.map((q) => <li key={q.id}><button onClick={() => set({ sel: { type: 'fx', id: q.id }, keys: [] })}><Icon n="mood" s={14} /><span>{FX[q.kind].label}</span></button></li>)}</ul></Section>}
    </>
  )
}
function FxEdit({ x }: { x: Fx }) {
  const p = useApp((s) => s.project)!, s = scene(p), d = FX[x.kind], actors = s.layers.filter((l): l is ActorLayer => l.type === 'actor'), who = actors.find((a) => a.characterId === x.who)
  const up = (patch: Partial<Fx>, m: string | null = null) => patchFx(x.id, patch, m)
  return (
    <>
      <div className="lhead"><button className="btn sm" onClick={() => set({ sel: { type: 'fx', id: '' } })}>Semua efek</button><b className="grow">{d.label}</b><IconBtn n="trash" label={`Hapus ${d.label} (Delete)`} onClick={() => removeFx(x.id)} /></div>
      <Section title="Atur">
        <p className="hint">{d.hint}</p>
        {d.params.map((q) => <Slider key={q.k} label={q.label} min={q.min} max={q.max} step={q.max > 20 ? 1 : 0.01} value={x[q.k] ?? q.min} onChange={(v, m) => up({ [q.k]: v }, m)} show={(v) => (q.pct ? Math.round(v * 100) + '%' : q.max > 20 ? v.toFixed(0) : v.toFixed(1))} />)}
        {d.color && <label className="fld inline">{d.color}<input type="color" value={x.color ?? '#ffffff'} onChange={(e) => up({ color: e.target.value }, 'fx-color')} onBlur={endMerge} /></label>}
        {x.kind === 'senter' && <><label className="fld">Dipegang<select value={x.who ?? ''} onChange={(e) => up(e.target.value ? { who: e.target.value, hand: x.hand ?? 'R' } : { who: undefined })}>{actors.map((a) => <option key={a.id} value={a.characterId}>{a.name}</option>)}{x.who && !who && <option value={x.who}>Tokoh ini tidak ada di adegan</option>}<option value="">Tidak dipegang, arah diatur sendiri</option></select></label>
          {who ? <div className="row"><div className="seg fill grow">{([['R', 'Tangan kanan'], ['L', 'Tangan kiri']] as const).map(([h, n]) => <button key={h} className={(x.hand ?? 'R') === h ? 'on' : ''} aria-pressed={(x.hand ?? 'R') === h} onClick={() => up({ hand: h })}>{n}</button>)}</div></div> : !x.who && <p className="hint">Tarik dua titik di panggung: asal cahaya dan arah sorotnya.</p>}
          {who && <><button className="btn sm" onClick={() => { edit((q, z) => { const l = z.layers.find((k) => k.id === who.id) as ActorLayer, c = q.characters.find((k) => k.id === l.characterId); if (c) raiseArm(c, l, x.hand ?? 'R', Math.max(0, x.from), Math.min(z.length, x.to ?? z.length), z.length - 1) }); toast('Lengan terangkat selama senter menyala. Langkah dan gerak badannya tetap.') }}>Angkat lengannya</button><p className="hint">Dipasang selama efek ini. Kalau menambah gerakan lagi sesudahnya, lengan yang terangkat dipertahankan saat berjalan.</p></>}</>}
      </Section>
      <Section title="Waktu">
        <div className="nums"><Num label="Mulai" unit="fr" min={0} max={s.length - 1} value={Math.max(0, x.from)} onChange={(v, m) => up({ from: Math.min(v, (x.to ?? s.length) - 1) }, m)} /><Num label="Sampai" unit="fr" min={Math.max(0, x.from) + 1} max={s.length} value={Math.min(s.length, x.to ?? s.length)} onChange={(v, m) => up({ to: v >= s.length ? undefined : v }, m)} /></div>
        {x.kind !== 'petir' && <Slider label="Muncul pelan" min={0} max={5} step={0.1} value={x.fade} onChange={(fade, m) => up({ fade }, m)} show={(v) => v.toFixed(1) + ' dtk'} />}
        {p.scenes.length > 1 && <button className="btn sm" onClick={() => spreadFx(x.id)}>Pasang di semua adegan</button>}
      </Section>
    </>
  )
}

// ---------- Subtitle ----------
const FONTS: [string, string][] = [['Segoe UI', 'Biasa'], ['Georgia', 'Klasik'], ['Impact', 'Padat tebal'], ['Comic Sans MS', 'Komik']]
export function SubPanel({ id }: { id: string }) {
  const p = useApp((s) => s.project)!, s = scene(p), x = s.subs?.find((q) => q.id === id), st = styleOf(p), n = scripted(p, [s]).length, all = scripted(p, p.scenes).length
  const make = (every: boolean) => busy('Mencocokkan naskah dengan suara…', async () => { const r = await subtitleAll(every ? p.scenes.map((q) => q.id) : [s.id]); toast(r.count ? `${r.count} subtitle dibuat.${r.failed ? ` ${r.failed} rekaman dilewati karena naskahnya tidak cocok dengan suaranya.` : ''}` : 'Naskahnya tidak bisa dicocokkan dengan suara. Periksa teks dialognya.') })
  return (
    <>
      {x && <Section title="Subtitle ini" right={<IconBtn n="trash" label="Hapus subtitle (Delete)" onClick={() => removeSub(x.id)} />}>
        <textarea aria-label="Teks subtitle" rows={3} value={x.text} onChange={(e) => patchSub(x.id, { text: e.target.value }, 'sub-text')} onBlur={endMerge} />
        <div className="nums"><Num label="Mulai" unit="fr" min={0} max={x.b - 1} value={x.a} onChange={(a, m) => patchSub(x.id, { a }, m)} /><Num label="Sampai" unit="fr" min={x.a + 1} max={s.length} value={x.b} onChange={(b, m) => patchSub(x.id, { b }, m)} /></div>
      </Section>}
      <Section title="Buat subtitle">
        <p className="hint">{all ? 'Teks dan waktunya diambil dari naskah di tiap rekaman. Subtitle lama di bagian itu diganti.' : 'Klik rekaman di timeline dan isi teks dialognya, lalu subtitle bisa dibuat otomatis dari situ.'}</p>
        <label className="fld">Panjang tiap tampilan<select value={st.cut} onChange={(e) => setStyle({ cut: e.target.value as 'kata' })}><option value="kalimat">Sekalimat, sampai dua baris</option><option value="pendek">Pendek, beberapa kata</option><option value="kata">Satu kata satu kata</option></select></label>
        <div className="row wrap"><button className="btn primary" disabled={!n} onClick={() => make(false)}>Buat dari naskah</button>{p.scenes.length > 1 && all > n && <button className="btn" onClick={() => make(true)}>Semua adegan</button>}<button className="btn" onClick={addSub}>Ketik sendiri</button></div>
      </Section>
      <Section title="Tampilan di seluruh film">
        <div className="seg fill">{([['tepi', 'Garis tepi'], ['kotak', 'Kotak gelap']] as const).map(([k, m]) => <button key={k} className={st.look === k ? 'on' : ''} aria-pressed={st.look === k} onClick={() => setStyle({ look: k })}>{m}</button>)}</div>
        <Slider label="Ukuran" min={2.5} max={14} step={0.1} value={st.size} onChange={(size, m) => setStyle({ size }, m)} show={(v) => v.toFixed(1)} />
        <Slider label="Posisi" min={0.12} max={0.98} value={st.y} onChange={(y, m) => setStyle({ y }, m)} show={(v) => Math.round(v * 100) + '%'} />
        <label className="fld">Huruf<select value={st.font} onChange={(e) => setStyle({ font: e.target.value })}>{FONTS.map(([f, m]) => <option key={f} value={f}>{m}</option>)}</select></label>
        <label className="fld inline">Warna huruf<input type="color" value={st.color} onChange={(e) => setStyle({ color: e.target.value }, 'sub-color')} onBlur={endMerge} /></label>
        <Check label="Warnai kata yang sedang diucapkan" value={!!st.mark} onChange={(v) => setStyle({ mark: v ? '#ffd23f' : null })} />
        {st.mark && <label className="fld inline">Warna kata<input type="color" value={st.mark} onChange={(e) => setStyle({ mark: e.target.value }, 'sub-mark')} onBlur={endMerge} /></label>}
        <Check label="Huruf besar semua" value={st.upper} onChange={(upper) => setStyle({ upper })} />
      </Section>
      {!!s.subs?.length && <Section title={`${s.subs.length} subtitle di adegan ini`}><ul className="files subs">{s.subs.map((q) => <li key={q.id}><button className={q.id === id ? 'on' : ''} onClick={() => { goto(q.a); set({ sel: { type: 'sub', id: q.id }, keys: [] }) }}><small>{(q.a / p.fps).toFixed(1)}</small><span>{q.text}</span></button></li>)}</ul></Section>}
    </>
  )
}
