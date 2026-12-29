import { useEffect, useState } from 'react'
import type { Asset, Character } from '../../shared/types'
import { addSampleCharacter, importAudio, importImages, newCharacter, removeCharacter, samples } from '../core/library'
import { assetUrl } from '../core/stage'
import { addActor, addAudio, addImageLayer, set, useApp } from '../core/state'
import { characterThumb } from '../core/thumb'
import { Dialog, Icon, IconBtn, Section } from './bits'

export function CharThumb({ c, w = 64, h = 84, view = 'front' }: { c: Character; w?: number; h?: number; view?: 'front' | 'quarter' | 'side' | 'back' }) {
  const project = useApp((s) => s.project)!, [url, setUrl] = useState('')
  useEffect(() => { let ok = true; characterThumb(project, c, view, w * 2, h * 2).then((u) => ok && setUrl(u), () => {}); return () => { ok = false } }, [c, view])
  return url ? <img src={url} width={w} height={h} alt="" /> : <span className="noimg" style={{ width: w, height: h }}><Icon n="person" s={22} /></span>
}
export function Library() {
  const p = useApp((s) => s.project)!, [adding, setAdding] = useState(false)
  const audio = p.assets.filter((a) => a.kind === 'audio'), images = p.assets.filter((a) => a.kind === 'image')
  const isBg = (a: Asset) => a.w >= 900 && a.w / a.h > 0.5 && a.w / a.h < 2.6
  return (
    <aside className="library">
      <Section title="Audio" right={<button className="btn sm" onClick={() => importAudio()}><Icon n="plus" s={13} />MP3 / WAV</button>}>
        {audio.length ? <ul className="files">{audio.map((a) => <li key={a.id}><button onClick={() => addAudio(a)} title="Masukkan lagi ke timeline di posisi playhead"><Icon n="sound" s={14} /><span>{a.name}</span><small>{a.duration?.toFixed(1)} dtk</small></button></li>)}</ul> : <p className="hint">Mulai dari sini. Rekaman dialog jadi patokan panjang adegan dan gerak bibir.</p>}
      </Section>
      <Section title="Background" right={<button className="btn sm" onClick={() => importImages('background')}><Icon n="plus" s={13} />Gambar</button>}>
        {images.some(isBg) ? <div className="thumbs">{images.filter(isBg).map((a) => <button key={a.id} title={`Pasang ${a.name}`} onClick={() => addImageLayer(a, 'background')}><img src={assetUrl(a)} alt={a.name} /></button>)}</div> : <p className="hint">Gambar sendiri atau hasil AI. Otomatis dipaskan ke ukuran video.</p>}
      </Section>
      <Section title="Tokoh" right={<button className="btn sm" onClick={() => setAdding(true)}><Icon n="plus" s={13} />Tokoh</button>}>
        {p.characters.length ? <ul className="chars">{p.characters.map((c) => (
          <li key={c.id}><button className="cbtn" onClick={() => addActor(c.id)} title="Masukkan ke adegan"><CharThumb c={c} /><span>{c.name}</span></button>
            <div><IconBtn n="brush" s={14} label={`Atur wayang ${c.name}`} onClick={() => set({ rig: { characterId: c.id, view: 'front' } })} /><IconBtn n="trash" s={14} label={`Hapus ${c.name}`} onClick={() => removeCharacter(c.id)} /></div></li>))}</ul>
          : <p className="hint">Pakai tokoh bawaan, atau ubah gambar lu jadi wayang yang bisa digerakkan.</p>}
      </Section>
      <Section title="Properti" right={<button className="btn sm" onClick={() => importImages('prop')}><Icon n="plus" s={13} />Gambar</button>}>
        {images.some((a) => !isBg(a)) ? <div className="thumbs prop">{images.filter((a) => !isBg(a)).map((a) => <button key={a.id} title={`Tambah ${a.name}`} onClick={() => addImageLayer(a, 'prop')}><PropImg a={a} /></button>)}</div> : <p className="hint">Motor, meja, HP, dan benda lain. Paling enak PNG transparan.</p>}
      </Section>
      {adding && <AddCharacter onClose={() => setAdding(false)} />}
    </aside>
  )
}
/** Gambar benda beserta rodanya. */
function PropImg({ a }: { a: Asset }) {
  const p = useApp((s) => s.project)!, box = (x: number, y: number, w: number, h: number) => ({ left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` })
  if (!a.spin) return <img src={assetUrl(a)} alt={a.name} />
  return <span className="withwheels" style={{ aspectRatio: `${a.w} / ${a.h}` }}>{a.spin.map((q, i) => { const w = p.assets.find((x) => x.id === q.assetId); return w && <img key={i} src={assetUrl(w)} alt="" style={box(0.5 + (q.x - w.w / 2) / a.w, 0.5 + (q.y - w.h / 2) / a.h, w.w / a.w, w.h / a.h)} /> })}<img src={assetUrl(a)} alt={a.name} style={box(0, 0, 1, 1)} /></span>
}
function AddCharacter({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('')
  return (
    <Dialog title="Tambah tokoh" onClose={onClose}>
      <div className="body">
        <h3>Buat dari gambar sendiri</h3>
        <p className="hint">Masukkan satu gambar utuh per sudut. Aplikasi memotongnya jadi kepala, badan, lengan, dan kaki sesuai titik sendi yang lu taruh.</p>
        <form className="row" onSubmit={(e) => { e.preventDefault(); newCharacter(name.trim() || 'Tokoh baru'); onClose() }}><input className="text" autoFocus placeholder="Nama tokoh" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn primary">Buat wayang</button></form>
        <h3>Atau pakai tokoh bawaan</h3>
        <div className="row wrap">{samples.map((s) => <button key={s.name} className="btn" onClick={() => { onClose(); addSampleCharacter(s.name, s.p, s.hair) }}><span className="swatches">{[s.p.skin, s.p.hair, s.p.shirt, s.p.pants].map((c, i) => <i key={i} style={{ background: c }} />)}</span>{s.name}</button>)}</div>
      </div>
    </Dialog>
  )
}
