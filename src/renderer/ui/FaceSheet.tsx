// Wajah dari gambar: dialog pemilih lembar ekspresi dan panel pengaturnya di editor wayang.
import { useEffect, useMemo, useRef, useState } from 'react'
import { MOUTH_SLOTS, uid, VIEW_LABEL, type FaceArt, type FaceSet, type MouthSlot, type ViewName } from '../../shared/types'
import { removeBackground, type Img } from '../core/autocut'
import { drawArt } from '../core/artface'
import { emoLabel, EMOTIONS, emotionParams } from '../core/eval'
import { crop, listItems, takeItem, type Item, type Rect } from '../core/faceart'
import { assignRows, CARD_ORDER, SHEET_ORDER, type Source } from '../core/faceimport'
import { headRef, pixels, toCanvas, type Work } from '../core/rigwork'
import { fail } from '../core/state'
import { Dialog, IconBtn, Section, Slider } from './bits'

export interface SheetFile { name: string; raw: HTMLCanvasElement; tol: number }
interface Sheet { img: Img; canvas: HTMLCanvasElement; label: Int32Array }
interface Pick { id: string; sheet: number; box: Rect; item?: Item; kind: 'kepala' | 'mulut'; view: ViewName | null; name: string; slot: MouthSlot; url: string }
export type Works = Partial<Record<ViewName, Work>>

const ALIAS: Record<string, string> = { terkejut: 'kaget', gembira: 'senang', bahagia: 'senang', kesal: 'marah', jengkel: 'marah', 'mikir': 'berpikir', mengantuk: 'ngantuk', biasa: 'netral', neutral: 'netral', happy: 'senang', laugh: 'tertawa', laughing: 'tertawa', sad: 'sedih', angry: 'marah', surprised: 'kaget', shocked: 'kaget', scared: 'takut', disgusted: 'jijik', shy: 'malu', thinking: 'berpikir', sleepy: 'ngantuk', crying: 'menangis' }
const LABELS = new Map(Object.entries(EMOTIONS).map(([k, v]) => [v.label.toLowerCase(), k]))
/** Tulisan pengguna ke nama ekspresi. Nama yang sama dipakai di semua sudut. */
export const slugOf = (t: string) => { const s = t.trim().toLowerCase(); return LABELS.get(s) ?? ALIAS[s] ?? s.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') }
const thumb = (img: Img) => { const k = 88 / Math.max(img.width, img.height), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k)); const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(toCanvas(img), 0, 0, c.width, c.height); return c.toDataURL() }
const pause = () => new Promise((r) => setTimeout(r, 20))
const FACE_VIEWS: ViewName[] = ['front', 'quarter', 'side']
export const EmoNames = () => <datalist id="emo-names">{Object.values(EMOTIONS).map((e) => <option key={e.label} value={e.label} />)}</datalist>

function NameInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [text, setText] = useState<string | null>(null), done = () => { if (text !== null) { const s = slugOf(text); if (s) onChange(s); setText(null) } }
  return <input className="text" list="emo-names" aria-label={label} value={text ?? emoLabel(value)} onFocus={(e) => { setText(emoLabel(value)); e.target.select() }} onChange={(e) => setText(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
}

type Tab = ViewName | 'mulut' | 'sisa'
/** Pilih gambar mana yang dipakai dari lembar. prepare menyiapkan wayang tiap sudut; fresh: sudut yang belum ada dan bisa dibuat dari lembar ini. */
export function SheetDialog({ files, view, prepare, onApply, onClose }: { files: SheetFile[]; view: ViewName; prepare: () => Promise<{ works: Works; fresh: ViewName[] }>; onApply: (works: Works, list: Partial<Record<ViewName, Source[]>>, make: ViewName[]) => Promise<void>; onClose: () => void }) {
  const [state, setState] = useState('Membaca lembar…'), [sheets, setSheets] = useState<Sheet[]>([]), [picks, setPicks] = useState<Pick[]>([]), [tab, setTab] = useState<Tab>(view === 'back' ? 'front' : view), [at, setAt] = useState(0), [focus, setFocus] = useState('')
  const [works, setWorks] = useState<Works>({}), [fresh, setFresh] = useState<ViewName[]>([]), [make, setMake] = useState(true), [rect, setRect] = useState<Rect | null>(null), host = useRef<HTMLDivElement>(null), list = useRef<HTMLUListElement>(null)
  useEffect(() => {
    let live = true
    ;(async () => {
      await pause(); const read: Sheet[] = [], found: Pick[] = []
      for (const [n, f] of files.entries()) {
        const img = removeBackground(pixels(f.raw), f.tol), r = listItems(img), items = r.items.filter((i) => i.kind === 'kepala' || i.kind === 'mulut'); read.push({ img, canvas: toCanvas(img), label: r.label }); await pause()
        const one = { sheet: n, view: null, name: '', slot: 'A' as MouthSlot }
        if (!items.some((i) => i.kind === 'kepala') && items.length < 2 && !r.items.some((i) => i.kind === 'badan')) { const im = img, b = { x: 0, y: 0, w: im.width, h: im.height }; found.push({ ...one, id: uid(), box: b, kind: 'kepala', name: slugOf(f.name.replace(/\.\w+$/, '')), url: thumb(im) }); continue }
        for (const it of items) { const guess = items.length === 1 ? slugOf(f.name.replace(/\.\w+$/, '')) : ''; found.push({ ...one, id: uid(), box: it, item: it, kind: it.kind as Pick['kind'], name: EMOTIONS[guess as keyof typeof EMOTIONS] ? guess : '', url: thumb(takeItem(img, r.label, it)) }) }
      }
      if (!live) return
      setState('Mencocokkan sudut…'); setSheets(read); await pause()
      const p = await prepare(), refs: Parameters<typeof assignRows>[1] = {}; for (const v of FACE_VIEWS) if (p.works[v]?.fig) refs[v] = headRef(p.works[v]!)
      const rows = new Map<number, Pick[]>(); for (const q of found) if (q.kind === 'kepala') { const k = q.sheet * 1000 + (q.item?.row ?? 0); rows.set(k, [...(rows.get(k) ?? []), q]) }
      await pause(); const views = Object.keys(refs).length ? assignRows([...rows].map(([row, l]) => ({ row, heads: l.map((q) => source(read[q.sheet], q)) })), refs) : new Map<number, ViewName | null>()
      for (const [row, l] of rows) for (const q of l) q.view = views.get(row) ?? (l.length === 1 && rows.size <= 3 ? view : null) // satu gambar sendirian: untuk sudut yang sedang dibuka
      for (const v of FACE_VIEWS) { const mine = found.filter((q) => q.view === v), used = new Set(mine.map((q) => q.name).filter(Boolean)); let i = 0; for (const q of mine) if (!q.name) { while (i < SHEET_ORDER.length && used.has(SHEET_ORDER[i])) i++; q.name = SHEET_ORDER[i++] ?? `ekspresi-${i}` } }
      found.filter((q) => q.kind === 'mulut').forEach((q, i) => { q.slot = CARD_ORDER[i % 6]; if (i < 6) q.view = 'front' })
      let k = 0; for (const q of found) if (!q.name) q.name = `ekspresi-${++k}`
      if (!live) return
      setWorks(p.works); setFresh(p.fresh); setPicks(found); if (!found.some((q) => q.kind === 'kepala' && q.view === tab)) setTab(found.some((q) => q.view && q.kind === 'kepala') ? found.find((q) => q.view && q.kind === 'kepala')!.view! : found.some((q) => q.kind === 'mulut') ? 'mulut' : 'sisa'); setState('')
    })().catch((e) => { fail(e); onClose() })
    return () => { live = false }
  }, [])
  const source = (s: Sheet, q: Pick): Img => (q.item ? takeItem(s.img, s.label, q.item) : crop(s.img, q.box))
  const inTab = (q: Pick, t: Tab) => (t === 'sisa' ? !q.view : t === 'mulut' ? q.kind === 'mulut' && !!q.view : q.kind === 'kepala' && q.view === t)
  const change = (id: string, p: Partial<Pick>) => setPicks((l) => l.map((q) => (q.id === id ? { ...q, ...p } : q)))
  const show = (q: Pick) => { setFocus(q.id); setTab(q.kind === 'mulut' && q.view ? 'mulut' : q.view ?? 'sisa'); requestAnimationFrame(() => list.current?.querySelector(`[data-id="${q.id}"]`)?.scrollIntoView({ block: 'nearest' })) }
  const sheet = sheets[at], W = sheet?.img.width ?? 1, H = sheet?.img.height ?? 1, usable = FACE_VIEWS.filter((v) => works[v]?.fig)
  const draw = (e: React.PointerEvent) => { // seret di tempat kosong: kotak baru
    if (e.target !== e.currentTarget || !sheet) return
    const el = e.currentTarget as HTMLElement, r = el.getBoundingClientRect(), P = (q: { clientX: number; clientY: number }) => ({ x: Math.max(0, Math.min(W, ((q.clientX - r.left) / r.width) * W)), y: Math.max(0, Math.min(H, ((q.clientY - r.top) / r.height) * H)) }), a = P(e); let b: Rect | null = null; el.setPointerCapture(e.pointerId)
    const move = (q: PointerEvent) => { const c = P(q); b = { x: Math.min(a.x, c.x), y: Math.min(a.y, c.y), w: Math.abs(a.x - c.x), h: Math.abs(a.y - c.y) }; setRect(b) }
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); setRect(null); if (!b || b.w < 12 || b.h < 12) return; const box = { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) }, v = tab === 'mulut' || tab === 'sisa' ? (usable.includes(view) ? view : usable[0] ?? null) : tab, used = new Set(picks.filter((q) => q.view === v).map((q) => q.name)); const q: Pick = { id: uid(), sheet: at, box, kind: tab === 'mulut' ? 'mulut' : 'kepala', view: tab === 'mulut' ? 'front' : v, name: SHEET_ORDER.find((n) => !used.has(n)) ?? 'ekspresi', slot: CARD_ORDER.find((s) => !picks.some((k) => k.kind === 'mulut' && k.view && k.slot === s)) ?? 'A', url: thumb(crop(sheet.img, box)) }; setPicks((l) => [...l, q]); show(q) }
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up)
  }
  const chosen = picks.filter((q) => q.view && (q.kind === 'mulut' || usable.includes(q.view))), twin = FACE_VIEWS.some((v) => { const n = chosen.filter((q) => q.kind === 'kepala' && q.view === v).map((q) => q.name); return new Set(n).size < n.length })
  const apply = async () => {
    setState('Memasang wajah…'); await pause()
    try {
      const out: Partial<Record<ViewName, Source[]>> = {}, cards = chosen.filter((q) => q.kind === 'mulut').map((q): Source => ({ img: source(sheets[q.sheet], q), name: 'mulut-' + q.slot.toLowerCase(), kind: 'mulut' })), heads = chosen.some((q) => q.kind === 'kepala')
      for (const v of usable) { const l = chosen.filter((q) => q.kind === 'kepala' && q.view === v).map((q): Source => ({ img: source(sheets[q.sheet], q), name: q.name, kind: 'kepala' })), seen = new Map<string, number>(); for (const s of l) { const n = (seen.get(s.name) ?? 0) + 1; seen.set(s.name, n); if (n > 1) s.name += '-' + n } const c = v === 'side' || (!l.length && heads && v !== view) ? [] : cards; if (l.length || c.length) out[v] = [...l, ...c] }
      await onApply(works, out, make ? fresh : [])
    } catch (e) { fail(e); setState('') }
  }
  const tabs = ([...FACE_VIEWS.map((v) => [v, VIEW_LABEL[v]]), ['mulut', 'Mulut'], ['sisa', 'Tidak dipakai']] as [Tab, string][]).map(([t, n]) => [t, n, picks.filter((q) => inTab(q, t)).length] as const)
  return (
    <Dialog title="Ambil ekspresi dari gambar" onClose={onClose} size="sheet"><div className="body">
      <div className="sheet-left">
        {sheets.length > 1 && <div className="seg">{files.map((f, i) => <button key={i} className={at === i ? 'on' : ''} onClick={() => setAt(i)}>{f.name}</button>)}</div>}
        <div className="sheet-view"><div ref={host} className="sheet-pic" style={{ aspectRatio: `${W}/${H}`, width: `min(100%, calc((88vh - 150px) * ${W / H}))` }} onPointerDown={draw}>
          {sheet && <SheetCanvas c={sheet.canvas} />}
          {picks.filter((q) => q.sheet === at).map((q) => <button key={q.id} className={'pick' + (q.view ? ' on' : '') + (focus === q.id ? ' focus' : '')} style={{ left: `${(q.box.x / W) * 100}%`, top: `${(q.box.y / H) * 100}%`, width: `${(q.box.w / W) * 100}%`, height: `${(q.box.h / H) * 100}%` }} title={q.kind === 'mulut' ? `Mulut ${q.slot}` : emoLabel(q.name)} onClick={() => show(q)}><span>{q.kind === 'mulut' ? q.slot : emoLabel(q.name)}</span></button>)}
          {rect && <i className="pick focus" style={{ left: `${(rect.x / W) * 100}%`, top: `${(rect.y / H) * 100}%`, width: `${(rect.w / W) * 100}%`, height: `${(rect.h / H) * 100}%` }} />}
        </div></div>
        <p className="hint">Klik kotak untuk mengatur namanya. Ada yang terlewat? Seret kotak baru di gambarnya.</p>
      </div>
      <div className="sheet-right">
        {state ? <p className="note" role="status">{state}</p> : <>
          <div className="seg wrap" role="tablist" aria-label="Kelompok">{tabs.map(([t, n, k]) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{n} <small>{k}</small></button>)}</div>
          {FACE_VIEWS.includes(tab as ViewName) && !usable.includes(tab as ViewName) && <p className="note warn">Sudut {VIEW_LABEL[tab as ViewName]} belum dibuat, jadi ekspresinya belum bisa dipasang. Buat dulu sudutnya dari gambar badan utuh.</p>}
          {tab === 'mulut' && <p className="hint">Dipakai untuk lipsync di sudut depan dan 3/4.</p>}
          {tab === 'sisa' && <p className="hint">Gambar yang sudutnya tidak dikenali. Pilih sudutnya kalau mau dipakai.</p>}
          <ul className="picks" ref={list}>{picks.filter((q) => inTab(q, tab)).map((q) => <li key={q.id} data-id={q.id} className={focus === q.id ? 'on' : ''} onPointerDown={() => { setFocus(q.id); setAt(q.sheet) }}><img src={q.url} alt="" />
            <div>{q.kind === 'mulut' ? <label className="fld inline">Bunyi<select value={q.slot} onChange={(e) => change(q.id, { slot: e.target.value as MouthSlot })}>{CARD_ORDER.map((s) => <option key={s} value={s}>{s === 'tutup' ? 'Tertutup (M, B, P)' : s}</option>)}</select></label> : <NameInput label="Nama ekspresi" value={q.name} onChange={(name) => change(q.id, { name })} />}
              <div className="row"><select aria-label="Jenis gambar" value={q.kind} onChange={(e) => change(q.id, { kind: e.target.value as Pick['kind'], view: e.target.value === 'mulut' ? 'front' : q.view })}><option value="kepala">Kepala</option><option value="mulut">Mulut saja</option></select>
                {q.kind === 'kepala' ? <select aria-label="Sudut" value={q.view ?? ''} onChange={(e) => change(q.id, { view: (e.target.value || null) as ViewName | null })}><option value="">Tidak dipakai</option>{FACE_VIEWS.map((v) => <option key={v} value={v}>{VIEW_LABEL[v]}</option>)}</select> : <select aria-label="Dipakai" value={q.view ? 'ya' : ''} onChange={(e) => change(q.id, { view: e.target.value ? 'front' : null })}><option value="ya">Dipakai</option><option value="">Tidak dipakai</option></select>}</div></div></li>)}</ul>
          {!picks.some((q) => inTab(q, tab)) && <p className="hint">Kosong.</p>}
          <div className="sheet-foot">
            {fresh.length > 0 && <label className="check"><input type="checkbox" checked={make} onChange={(e) => setMake(e.target.checked)} />Buat juga sudut {fresh.map((v) => VIEW_LABEL[v]).join(', ')} dari lembar ini</label>}
            {twin && <p className="note">Ada nama yang sama di satu sudut. Yang kedua akan diberi angka.</p>}
            <div className="row end"><button className="btn" onClick={onClose}>Batal</button><button className="btn primary" disabled={!chosen.length} onClick={apply}>Pasang {chosen.length} gambar</button></div>
          </div></>}
      </div>
      <EmoNames />
    </div></Dialog>
  )
}
function SheetCanvas({ c }: { c: HTMLCanvasElement }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => { const q = ref.current!; q.width = c.width; q.height = c.height; q.getContext('2d')!.drawImage(c, 0, 0) }, [c])
  return <canvas ref={ref} />
}

/** Kepala kecil dari data kerja editor. */
function ArtThumb({ w, a, size = 52 }: { w: Work; a: FaceArt; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current!, d = devicePixelRatio, x = c.getContext('2d')!, set = w.face.art!, base = set.arts.find((q) => q.id === set.base) ?? set.arts[0], b = a.use === 'mulut' ? a.mouth ?? a : base, k = ((size * d) / Math.max(b.w, b.h)) * (a.use === 'mulut' ? 0.6 : 0.96); c.width = c.height = size * d
    x.setTransform(k, 0, 0, k, c.width / 2 - (b.x + b.w / 2) * k, c.height / 2 - (b.y + b.h / 2) * k)
    drawArt(x, { ...set, say: {} }, { p: emotionParams('netral', 1), gx: 0, gy: 0, v: 'X', blink: 0, emo: a.use === 'mulut' ? 'netral' : a.name, mouth: a.use === 'mulut' ? a.name : undefined }, (id) => w.pics.get(id))
  })
  return <canvas ref={ref} style={{ width: size, height: size }} />
}
const SLOT_LABEL: Record<MouthSlot, string> = { tutup: 'M, B, P', A: 'A', I: 'I, S, T', U: 'U', E: 'E', O: 'O' }

/** Panel ekspresi bergambar di langkah Wajah. */
export function ArtPanel({ w, view, sel, setSel, touch, onAdd, onPrompt, again }: { w: Work; view: ViewName; sel: string; setSel: (name: string) => void; touch: () => void; onAdd: () => void; onPrompt: () => void; again?: { n: number; go: () => void } }) {
  const set = w.face.art, arts = set?.arts ?? [], a = arts.find((q) => q.name === sel) ?? arts.find((q) => q.id === set?.base)
  const put = (p: Partial<FaceSet>) => { w.face = { ...w.face, art: { ...set!, ...p } }; touch() }
  const change = (p: Partial<FaceArt>) => put({ arts: arts.map((q) => (q.id === a!.id ? { ...q, ...p } : q)) })
  const start = useRef<{ id: string; a: FaceArt; dx: number; dy: number; s: number } | null>(null), H = useMemo(() => Math.max(1, w.joints.neck.y - w.joints.headTop.y), [w])
  if (start.current?.id !== a?.id) start.current = a ? { id: a.id, a, dx: 0, dy: 0, s: 1 } : null
  /** Geser dan ubah ukuran selalu dihitung dari keadaan awal, jadi bolak-balik tidak menumpuk pembulatan. */
  const move = (dx: number, dy: number, s: number) => { const o = start.current!; o.dx = dx; o.dy = dy; o.s = s; const b = o.a, cx = b.x + b.w / 2, cy = b.y + b.h, f = <T extends { x: number; y: number; w: number; h: number }>(q: T | undefined) => q && { ...q, x: cx + (q.x - cx) * s + dx * H, y: cy + (q.y - cy) * s + dy * H, w: q.w * s, h: q.h * s }; change({ ...f(b)!, eyes: f(b.eyes), mouth: f(b.mouth), blink: f(b.blink) }) }
  if (!set || !arts.length) return <Section title="Ekspresi dari gambar">
    <p className="hint">Pakai lembar ekspresi buatan AI atau gambar sendiri. Satu lembar bisa berisi semua sudut dan mulut AIUEO, nanti dikenali otomatis.</p>
    {again && <button className="btn primary" onClick={again.go}>Pakai lembar tadi ({again.n} wajah)</button>}
    <button className={'btn' + (again ? '' : ' primary')} onClick={onAdd}>Pilih gambar ekspresi</button><button className="btn" onClick={onPrompt}>Prompt lembar ekspresi</button></Section>
  const o = start.current
  return <>
    <Section title={`Ekspresi ${VIEW_LABEL[view].toLowerCase()}`} right={<button className="btn sm" onClick={onAdd}>Tambah gambar</button>}>
      <div className="faces">{arts.map((q) => <button key={q.id} className={a?.id === q.id ? 'on' : ''} onClick={() => setSel(q.name)}><ArtThumb w={w} a={q} />{emoLabel(q.name)}</button>)}</div>
      <div className="row wrap">{again && <button className="btn sm" onClick={again.go}>Buka lembar tadi</button>}<button className="btn sm" onClick={onPrompt}>Prompt lembar ekspresi</button></div>
    </Section>
    {a && o && <Section title={emoLabel(a.name)} right={<IconBtn n="trash" label="Hapus ekspresi ini" disabled={a.id === set.base} onClick={() => { const say = { ...set.say }; for (const s of MOUTH_SLOTS) if (say[s] === a.id) delete say[s]; put({ arts: arts.filter((q) => q.id !== a.id), say }); setSel('netral') }} />}>
      <label className="fld">Nama<NameInput label="Nama" value={a.name} onChange={(name) => { if (arts.some((q) => q.name === name && q.id !== a.id)) return fail(new Error(`Nama ${emoLabel(name)} sudah dipakai di sudut ini.`)); change({ name }); setSel(name) }} /></label>
      {a.id !== set.base && a.h > (arts.find((q) => q.id === set.base)?.h ?? 0) * 0.55 && <label className="fld">Yang dipakai<select value={a.use} onChange={(e) => change({ use: e.target.value as FaceArt['use'] })}><option value="penuh">Seluruh kepala</option><option value="mata">Mata dan alis saja</option><option value="mulut">Mulut saja</option></select></label>}
      <Slider label="Geser X" min={-0.25} max={0.25} step={0.005} value={o.dx} onChange={(v) => move(v, o.dy, o.s)} show={(v) => (v * 100).toFixed(1)} /><Slider label="Geser Y" min={-0.25} max={0.25} step={0.005} value={o.dy} onChange={(v) => move(o.dx, v, o.s)} show={(v) => (v * 100).toFixed(1)} /><Slider label="Ukuran" min={0.8} max={1.25} step={0.005} value={o.s} onChange={(v) => move(o.dx, o.dy, v)} show={(v) => Math.round(v * 100) + '%'} />
      <p className="hint">{a.id === set.base ? 'Ini wajah dasar. Ekspresi lain ditempel dengan acuan wajah ini.' : 'Nama yang sama di sudut lain dianggap ekspresi yang sama, jadi emosi tidak putus waktu sudut berganti.'}</p>
    </Section>}
    <Section title="Mulut saat bicara"><div className="slots">{MOUTH_SLOTS.map((s) => <label key={s} className="fld">{SLOT_LABEL[s]}<select value={set.say[s] ?? ''} onChange={(e) => { const say = { ...set.say }; if (e.target.value) say[s] = e.target.value; else delete say[s]; put({ say }) }}><option value="">Mulut ekspresi</option>{arts.filter((q) => q.use !== 'mata').map((q) => <option key={q.id} value={q.id}>{emoLabel(q.name)}</option>)}</select></label>)}</div>
      <p className="hint">Tiap bunyi mengambil mulut dari gambar yang dipilih. Centang Coba bicara untuk melihatnya bergerak.</p></Section>
  </>
}
export const FACE_PROMPT = 'Facial expression sheet of [the same character: age, hair, clothes, colors], 2D cartoon style, flat colors, clean thick black outlines, matching the character reference exactly. Head and shoulders busts, all the same size, wide empty gap between every bust. Row 1, front view, ten busts in this exact order from left to right: neutral, happy, laughing with eyes closed, sad, angry, surprised, scared, disgusted, shy, thinking. Row 2, the same ten expressions in the same order, three-quarter view facing right. Row 3, the same ten expressions in the same order, side profile facing right. Row 4, five separate square close-ups of the mouth and chin, front view, saying A, I, U, E, O in this order. Head straight and same head angle in every row, no hands, nothing covering the face or neck, plain solid white background, no shadow, no frames around the busts'
