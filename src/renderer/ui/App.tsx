import { useEffect, useRef, useState } from 'react'
import type { ProjectInfo } from '../../shared/api'
import { EMOTIONS } from '../core/eval'
import { exportVideo, type ExportProgress } from '../core/exporter'
import { busy, importAudio, importImages } from '../core/library'
import { stop, toggle, warmAudio } from '../core/player'
import type { EmotionName } from '../../shared/types'
import { addKeyAt, CAMERA, closeProject, copyKeys, deleteKeys, fail, get, goto, newProject, openProject, pasteKeys, redo, removeAudio, removeFx, removeLayer, removeSub, saveNow, scene, set, setEmotion, splitScene, toast, undo, useApp } from '../core/state'
import { Check, Dialog, Icon, IconBtn } from './bits'
import { Inspector } from './Inspector'
import { Library } from './Library'
import { RigEditor } from './RigEditor'
import { clock, Shots } from './Shots'
import { StageView } from './StageView'
import { jumpKey, Timeline } from './Timeline'

export function App() {
  const open = useApp((s) => !!s.project), rig = useApp((s) => s.rig), toastMsg = useApp((s) => s.toast), working = useApp((s) => s.busy)
  useEffect(() => { if (!toastMsg) return; const t = setTimeout(() => set({ toast: null }), toastMsg.error ? 9000 : 3200); return () => clearTimeout(t) }, [toastMsg])
  return (
    <>
      {!open ? <Home /> : <Editor hidden={!!rig} />}
      {open && rig && <RigEditor />}
      {working && <div className="busy" role="status"><i />{working}</div>}
      {toastMsg && <div className={'toast' + (toastMsg.error ? ' error' : '')} role={toastMsg.error ? 'alert' : 'status'}>{toastMsg.text}<IconBtn n="close" s={13} label="Tutup" onClick={() => set({ toast: null })} /></div>}
    </>
  )
}

function Home() {
  const [list, setList] = useState<ProjectInfo[] | null>(null), [name, setName] = useState(''), [fps, setFps] = useState(24), [shape, setShape] = useState('1920x1080')
  useEffect(() => { window.api.listProjects().then(setList, fail) }, [])
  const create = () => busy('Membuat project…', async () => { const [w, h] = shape.split('x').map(Number); openProject(await window.api.createProject(newProject(name.trim() || 'Project baru', fps, w, h))) })
  const openDir = (d?: string) => busy('Membuka project…', async () => { const o = await window.api.openProject(d); if (o) openProject(o) })
  return (
    <main className="home">
      <section className="new">
        <h1>Wayang Studio</h1>
        <p>Animasi 2D dari audio sampai MP4. Semua file tersimpan di komputer ini.</p>
        <form onSubmit={(e) => { e.preventDefault(); create() }}>
          <label className="fld">Judul<input className="text" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Misalnya: Parkiran Lantai 4" /></label>
          <div className="row"><label className="fld">Bentuk<select value={shape} onChange={(e) => setShape(e.target.value)}><option value="1920x1080">Mendatar 16:9</option><option value="1080x1920">Tegak 9:16</option><option value="1080x1080">Kotak 1:1</option></select></label>
            <label className="fld">Kecepatan<select value={fps} onChange={(e) => setFps(+e.target.value)}>{[12, 15, 24, 25, 30, 60].map((f) => <option key={f} value={f}>{f} fps</option>)}</select></label></div>
          <button className="btn primary big">Buat project</button>
        </form>
      </section>
      <section className="recent"><header><h2>Project di komputer ini</h2><button className="btn sm" onClick={() => openDir()}>Buka folder lain</button></header>
        {list?.length ? <ul>{list.map((p) => <li key={p.dir}><button onClick={() => openDir(p.dir)}><Icon n="film" s={18} /><b>{p.name}</b><time>{new Date(p.modified).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</time><small>{p.dir}</small></button></li>)}</ul> : list && <p className="hint">Belum ada. Project pertama lu akan muncul di sini.</p>}
      </section>
    </main>
  )
}

function Editor({ hidden }: { hidden: boolean }) {
  const project = useApp((s) => s.project)!, save = useApp((s) => s.save), past = useApp((s) => s.past.length), future = useApp((s) => s.future.length), [exp, setExp] = useState(false)
  const sceneId = useApp((s) => s.sceneId)
  useEffect(warmAudio, [scene(project).audio, sceneId])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (get().rig || document.querySelector('dialog[open]')) return
      if (t.closest('textarea, select, input:not([type=range]):not([type=checkbox])')) return
      const k = e.key.toLowerCase(), { frame, sel, keys, range } = get()
      if (e.ctrlKey || e.metaKey) { const f = ({ z: e.shiftKey ? redo : undo, y: redo, s: () => { saveNow(); toast('Tersimpan') }, c: copyKeys, v: pasteKeys } as Record<string, () => void>)[k]; if (f) { e.preventDefault(); f() } return }
      const step = e.shiftKey ? 10 : 1
      const acts: Record<string, () => void> = {
        ' ': toggle, s: () => { stop(); splitScene() }, arrowleft: () => goto(frame - step), arrowright: () => goto(frame + step), home: () => goto(0), end: () => goto(1e9), pageup: () => jumpKey(-1), pagedown: () => jumpKey(1),
        i: () => set({ range: [frame, Math.max(frame + 1, range?.[1] ?? scene().length)] }), o: () => set({ range: [Math.min(range?.[0] ?? 0, frame), frame + 1] }),
        k: () => { if (sel?.type === 'camera') addKeyAt(CAMERA, 'camera', frame); else if (sel?.type === 'layer') { const l = scene().layers.find((x) => x.id === sel.id); if (l) addKeyAt(l.id, l.type === 'actor' ? 'pose' : 'transform', frame) } },
        delete: () => { if (keys.length) deleteKeys(keys); else if (sel?.type === 'layer') removeLayer(sel.id); else if (sel?.type === 'audio') removeAudio(sel.id); else if (sel?.type === 'fx' && sel.id) removeFx(sel.id); else if (sel?.type === 'sub' && sel.id) removeSub(sel.id) },
      }
      const emo = /^[0-9]$/.test(k) && !e.altKey ? (Object.keys(EMOTIONS) as EmotionName[])[(+k + 9) % 10] : undefined, who = sel?.type === 'layer' ? scene().layers.find((x) => x.id === sel.id) : undefined
      if (emo && who?.type === 'actor') { e.preventDefault(); setEmotion(who.id, { emo, amount: 1 }); return } // bisa ditekan sambil memutar suara
      if (acts[k]) { e.preventDefault(); acts[k]() }
    }
    window.addEventListener('keydown', key); return () => { window.removeEventListener('keydown', key); stop() }
  }, [])
  const drop = (e: React.DragEvent) => {
    e.preventDefault(); const f = [...e.dataTransfer.files], a = f.filter((x) => /\.(mp3|wav|m4a|ogg)$/i.test(x.name)), g = f.filter((x) => /\.(png|jpe?g|webp|svg)$/i.test(x.name))
    if (a.length) importAudio(a.map(window.api.pathOf)); if (g.length) importImages(scene().layers.some((l) => l.type === 'image' && l.locked) ? 'prop' : 'background', g.map(window.api.pathOf))
  }
  return (
    <div className="editor" style={hidden ? { visibility: 'hidden' } : undefined} onDragOver={(e) => e.preventDefault()} onDrop={drop}>
      <header className="top">
        <IconBtn n="home" label="Kembali ke daftar project" onClick={() => { stop(); closeProject() }} />
        <b>{project.name}</b><span className={'save ' + save}>{save === 'menyimpan' ? 'Menyimpan…' : save === 'gagal' ? 'Gagal menyimpan' : 'Tersimpan'}</span>
        <span className="grow" /><IconBtn n="undo" label="Batal (Ctrl+Z)" disabled={!past} onClick={undo} /><IconBtn n="redo" label="Ulangi (Ctrl+Y)" disabled={!future} onClick={redo} />
        <button className="btn primary" onClick={() => { stop(); setExp(true) }}><Icon n="film" s={15} />Export MP4</button>
      </header>
      <Library /><StageView /><Inspector /><Shots /><Timeline />
      {exp && <ExportDialog onClose={() => setExp(false)} />}
    </div>
  )
}

function ExportDialog({ onClose }: { onClose: () => void }) {
  const p = useApp((s) => s.project)!, range = useApp((s) => s.range), s = scene(p)
  const [short, setShort] = useState(1080), [q, setQ] = useState<'bagus' | 'cepat'>('bagus'), [part, setPart] = useState<'semua' | 'adegan' | 'tanda'>(range ? 'tanda' : 'semua'), [prog, setProg] = useState<ExportProgress | null>(null), [done, setDone] = useState<{ path: string; size: number; seconds: number; encoder: string } | null>(null)
  const [burn, setBurn] = useState(true), [srt, setSrt] = useState(false)
  const cancel = useRef(false), k = short / Math.min(p.width, p.height), w = Math.round((p.width * k) / 2) * 2, h = Math.round((p.height * k) / 2) * 2
  const segments = part === 'semua' ? p.scenes.map((x) => ({ scene: x, a: 0, b: x.length })) : [part === 'tanda' && range ? { scene: s, a: range[0], b: Math.min(range[1], s.length) } : { scene: s, a: 0, b: s.length }]
  const frames = segments.reduce((n, x) => n + x.b - x.a, 0), sound = segments.some((x) => x.scene.audio.length), subs = segments.some((x) => x.scene.subs?.some((q) => q.b > x.a && q.a < x.b && q.text.trim()))
  const go = async () => {
    try {
      const out = await window.api.chooseExport(part === 'semua' ? p.name : `${p.name} ${s.name}`); if (!out) return
      cancel.current = false; setDone(null); setProg({ done: 0, total: 1, fps: 0 })
      const r = await exportVideo(p, { out, w, h, quality: q, segments, burn, srt: srt && subs }, setProg, () => cancel.current)
      if (r) setDone({ path: out, ...r }); else toast('Export dibatalkan')
    } catch (e) { fail(e) } finally { setProg(null) }
  }
  const left = prog && prog.fps > 0 ? Math.ceil((prog.total - prog.done) / prog.fps) : null
  return (
    <Dialog title="Export MP4" onClose={() => { if (prog) cancel.current = true; else onClose() }}>
      <div className="body">
        {prog ? <><progress max={prog.total} value={prog.done} /><p>{prog.done >= prog.total ? 'Menyelesaikan file…' : `Frame ${prog.done} dari ${prog.total}`}{left !== null && prog.done < prog.total && `, sekitar ${left > 90 ? Math.round(left / 60) + ' menit' : left + ' detik'} lagi`}</p><div className="row end"><button className="btn" onClick={() => { cancel.current = true }}>Batalkan</button></div></>
          : done ? <><p><b>Video selesai.</b> {(done.size / 1048576).toFixed(1)} MB, dirender {done.seconds.toFixed(0)} detik.</p><p className="hint path">{done.path}</p><div className="row end"><button className="btn" onClick={onClose}>Tutup</button><button className="btn primary" onClick={() => window.api.showFile(done.path)}>Tampilkan di folder</button></div></>
          : <>{(p.scenes.length > 1 || range) && <label className="fld">Bagian<select value={part} onChange={(e) => setPart(e.target.value as 'semua')}><option value="semua">{p.scenes.length > 1 ? `Semua adegan (${p.scenes.length})` : 'Seluruh adegan'}</option>{p.scenes.length > 1 && <option value="adegan">Adegan ini saja: {s.name}</option>}{range && <option value="tanda">Bagian yang ditandai di timeline</option>}</select></label>}<label className="fld">Resolusi<select value={short} onChange={(e) => setShort(+e.target.value)}>{[[720, '720p, ringan'], [1080, '1080p, standar'], [1440, '1440p'], [2160, '4K, paling berat']].map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
            <label className="fld">Kualitas<select value={q} onChange={(e) => setQ(e.target.value as 'bagus')}><option value="bagus">Bagus, untuk upload</option><option value="cepat">Cepat, untuk cek hasil</option></select></label>
            {subs && <div><Check label="Tempel subtitle di gambar" value={burn} onChange={setBurn} /><Check label="Simpan juga file subtitle .srt" value={srt} onChange={setSrt} />{srt && <p className="hint">Untuk diunggah terpisah, misalnya ke YouTube. Namanya sama dengan videonya dan menggantikan .srt lama yang bernama sama.</p>}</div>}
            <p className="hint">{w} × {h}, {p.fps} fps, {frames / p.fps >= 60 ? clock(frames, p.fps) + ' menit' : (frames / p.fps).toFixed(1) + ' detik'}{sound ? '' : ', tanpa suara'}</p><div className="row end"><button className="btn primary" onClick={go}>Pilih lokasi dan export</button></div></>}
      </div>
    </Dialog>
  )
}
