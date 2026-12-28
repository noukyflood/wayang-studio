import { memo, useEffect, useRef, useState } from 'react'
import type { Project, Scene } from '../../shared/types'
import { stop } from '../core/player'
import { addScene, get, gotoScene, moveScene, removeScene, scene, set, splitScene, useApp } from '../core/state'
import { sceneThumb } from '../core/thumb'
import { Icon, IconBtn } from './bits'

export const clock = (frames: number, fps: number) => { const s = Math.round(frames / fps); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

/** Deretan adegan sepanjang film. Klik untuk membuka, geser untuk mengubah urutan. */
export function Shots() {
  const p = useApp((s) => s.project)!, whole = useApp((s) => s.whole), cur = useApp((s) => s.sceneId), [menu, setMenu] = useState(false), [over, setOver] = useState<number | null>(null)
  const drag = useRef<string | null>(null), s = scene(p), i = p.scenes.indexOf(s), box = useRef<HTMLDivElement>(null), wrap = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.querySelector('.shot.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [cur, p.scenes.length])
  useEffect(() => {
    if (!menu) return
    const off = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !wrap.current?.contains(e.target as Node)) setMenu(false) }
    window.addEventListener('pointerdown', off); window.addEventListener('keydown', off); return () => { window.removeEventListener('pointerdown', off); window.removeEventListener('keydown', off) }
  }, [menu])
  const add = (k: 'kosong' | 'lanjutan' | 'salinan') => { setMenu(false); stop(); addScene(k) }
  return (
    <div className="shots" role="group" aria-label="Daftar adegan">
      <div className="shots-info"><FilmTime p={p} />
        <div className="seg" role="group" aria-label="Cakupan pemutaran"><button className={!whole ? 'on' : ''} aria-pressed={!whole} onClick={() => set({ whole: false })} title="Berhenti di akhir adegan ini">Adegan</button><button className={whole ? 'on' : ''} aria-pressed={whole} onClick={() => set({ whole: true })} title="Lanjut ke adegan berikutnya">Semua</button></div></div>
      <div className="shots-list" ref={box} onWheel={(e) => { if (!e.deltaX) box.current!.scrollLeft += e.deltaY }}>
        {p.scenes.map((x, n) => (
          <Shot key={x.id} s={x} n={n} p={p} on={x === s} drop={over === n}
            onOpen={() => { stop(); if (get().sceneId !== x.id) gotoScene(x.id); set({ sel: null, keys: [] }) }}
            onDrag={() => { drag.current = x.id }} onOver={() => { if (drag.current) setOver(n) }} onEnd={() => { drag.current = null; setOver(null) }} onDrop={() => { if (drag.current) moveScene(drag.current, n); drag.current = null; setOver(null) }} />))}
      </div>
      <div className="shots-tools">
        <button className="btn sm" onClick={() => { stop(); splitScene() }} title="Bagi adegan jadi dua di posisi playhead (S)"><Icon n="cut" s={14} />Potong di sini</button>
        <div className="menuwrap" ref={wrap}><button className="btn sm" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon n="plus" s={13} />Adegan</button>
          {menu && <div className="menu" role="menu">
            <button role="menuitem" onClick={() => add('lanjutan')}><b>Lanjutan</b>Latar, tokoh, dan posisi terakhir sama</button>
            <button role="menuitem" onClick={() => add('salinan')}><b>Salinan</b>Semua isi dan gerakannya sama</button>
            <button role="menuitem" onClick={() => add('kosong')}><b>Kosong</b>Mulai dari awal</button></div>}</div>
        <IconBtn n="prev" s={14} label="Geser adegan ke kiri" disabled={i === 0} onClick={() => moveScene(s.id, i - 1)} /><IconBtn n="next" s={14} label="Geser adegan ke kanan" disabled={i === p.scenes.length - 1} onClick={() => moveScene(s.id, i + 1)} />
        <IconBtn n="trash" s={14} label="Hapus adegan ini" disabled={p.scenes.length < 2} onClick={() => { stop(); removeScene() }} />
      </div>
    </div>
  )
}
function FilmTime({ p }: { p: Project }) {
  const sec = useApp((s) => { const q = s.project!, i = q.scenes.indexOf(scene(q)); let f = s.frame; for (let n = 0; n < i; n++) f += q.scenes[n].length; return Math.floor(f / q.fps) })
  return <span className="filmtime"><b>{clock(sec * p.fps, p.fps)}</b> dari {clock(p.scenes.reduce((n, s) => n + s.length, 0), p.fps)}</span>
}
interface ShotProps { s: Scene; n: number; p: Project; on: boolean; drop: boolean; onOpen(): void; onDrag(): void; onOver(): void; onEnd(): void; onDrop(): void }
const Shot = memo(function Shot({ s, n, p, on, drop, onOpen, onDrag, onOver, onEnd, onDrop }: ShotProps) {
  const [url, setUrl] = useState(''), [seen, setSeen] = useState(false), el = useRef<HTMLButtonElement>(null)
  useEffect(() => { const o = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { rootMargin: '0px 200px' }); o.observe(el.current!); return () => o.disconnect() }, []) // film bisa punya ratusan adegan: hanya yang terlihat yang digambar
  useEffect(() => { if (!seen) return // tunggu sampai berhenti mengedit, supaya tarikan titik tetap ringan
    let ok = true; const t = setTimeout(() => sceneThumb(get().project ?? p, s).then((u) => { if (ok && u) setUrl(u) }, () => {}), on ? 700 : 30)
    return () => { ok = false; clearTimeout(t) }
  }, [s, p.characters, seen])
  return (
    <button ref={el} className={'shot' + (on ? ' on' : '') + (drop ? ' drop' : '')} aria-current={on} title={s.name} onClick={onOpen} draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', s.name); onDrag() }} onDragOver={(e) => { e.preventDefault(); onOver() }} onDragEnd={onEnd} onDrop={(e) => { if (!e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); onDrop() } }}>
      <span className="pic" style={{ aspectRatio: `${p.width}/${p.height}` }}>{url && <img src={url} alt="" draggable={false} />}</span>
      <span className="cap"><b>{n + 1}</b><span>{s.name}</span><time>{clock(s.length, p.fps)}</time></span>
    </button>
  )
}, (a, b) => a.s === b.s && a.n === b.n && a.on === b.on && a.drop === b.drop && a.p.characters === b.p.characters && a.p.width === b.p.width && a.p.height === b.p.height && a.p.fps === b.p.fps && a.p.background === b.p.background)
