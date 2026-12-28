import { useEffect, useRef, useState, type ReactNode } from 'react'
import { endMerge } from '../core/state'

const PATHS: Record<string, string> = {
  play: 'M6 4l13 8-13 8z', pause: 'M6 4h4v16H6zM14 4h4v16h-4z', start: 'M5 4v16M19 4L8 12l11 8z', prev: 'M15 5l-8 7 8 7', next: 'M9 5l8 7-8 7',
  undo: 'M8 5L3 10l5 5M3 10h11a6 6 0 0 1 0 12h-3', redo: 'M16 5l5 5-5 5M21 10H10a6 6 0 0 0 0 12h3', plus: 'M12 5v14M5 12h14', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  eyeOff: 'M3 3l18 18M10 5.3A10 10 0 0 1 12 5c6 0 10 7 10 7a18 18 0 0 1-3 3.6M6 7.5A17 17 0 0 0 2 12s4 7 10 7a10 10 0 0 0 4-.9', lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3', unlock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 7.5-2',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6', flip: 'M12 3v18M8 7l-5 5 5 5zM16 7l5 5-5 5z', camera: 'M3 7h11v10H3zM14 11l7-4v10l-7-4z',
  mood: 'M7 15a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.6 1.2A3.4 3.4 0 0 1 17 15zM8 18l-1 3M12.5 18l-1 3M17 18l-1 3', sub: 'M3 5h18v14H3zM6.5 12h5M14 12h3.5M6.5 15.5h3M12 15.5h5.5', person: 'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM5 21c0-5 3-8 7-8s7 3 7 8', image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 5M15.5 8.5h.01', sound: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  right: 'M9 6l6 6-6 6', open: 'M6 9l6 6 6-6', close: 'M6 6l12 12M18 6L6 18', key: 'M12 4l8 8-8 8-8-8z', home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', cut: 'M6 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM6 13.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM8.2 9.3L20 17M8.2 14.7L20 7', brush: 'M20 4L9 15M9 15c-3 0-4 2-4 5 3 0 6-1 6-4z', film: 'M4 5h16v14H4zM8 5v14M16 5v14M4 9.7h4M4 14.3h4M16 9.7h4M16 14.3h4',
}
const FILLED = new Set(['play', 'pause', 'key'])
export const Icon = ({ n, s = 16 }: { n: keyof typeof PATHS | string; s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill={FILLED.has(n) ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={FILLED.has(n) ? 0 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={PATHS[n]} /></svg>
)
export const IconBtn = ({ n, label, onClick, on, disabled, s }: { n: string; label: string; onClick: () => void; on?: boolean; disabled?: boolean; s?: number }) => (
  <button type="button" className={'ib' + (on ? ' on' : '')} title={label} aria-label={label} aria-pressed={on} disabled={disabled} onClick={onClick}><Icon n={n} s={s} /></button>
)

/** Angka yang bisa diketik atau digeser ke kiri/kanan pada labelnya. */
export function Num({ label, value, onChange, step = 1, min = -1e6, max = 1e6, digits = 0, unit }: { label: string; value: number; onChange: (v: number, merge: string) => void; step?: number; min?: number; max?: number; digits?: number; unit?: string }) {
  const [text, setText] = useState<string | null>(null)
  const drag = useRef<{ x: number; v: number } | null>(null)
  const id = 'num-' + label
  const fix = (v: number) => +Math.min(max, Math.max(min, v)).toFixed(digits)
  const commit = () => { if (text !== null) { const v = parseFloat(text.replace(',', '.')); if (Number.isFinite(v)) onChange(fix(v), id); endMerge(); setText(null) } }
  return (
    <div className="num">
      <label htmlFor={id} title="Geser untuk mengubah" onPointerDown={(e) => { drag.current = { x: e.clientX, v: value }; e.currentTarget.setPointerCapture(e.pointerId) }}
        onPointerMove={(e) => { if (drag.current && Math.abs(e.clientX - drag.current.x) > 1) onChange(fix(drag.current.v + Math.round((e.clientX - drag.current.x) / 2) * step), id) }}
        onPointerUp={() => { drag.current = null; endMerge() }}>{label}</label>
      <input id={id} inputMode="decimal" value={text ?? value.toFixed(digits)} onFocus={(e) => { setText(value.toFixed(digits)); e.target.select() }} onChange={(e) => setText(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setText(null); e.currentTarget.blur() } if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const v = fix(value + (e.key === 'ArrowUp' ? step : -step)); onChange(v, id); setText(v.toFixed(digits)) } }} />
      {unit && <span className="unit">{unit}</span>}
    </div>
  )
}
export function Slider({ label, value, min, max, step = 0.01, onChange, show }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number, merge: string) => void; show?: (v: number) => string }) {
  return <label className="slider"><span>{label}</span><input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value, 'sl-' + label)} onPointerUp={endMerge} onKeyUp={endMerge} /><output>{show ? show(value) : value.toFixed(2)}</output></label>
}
export const Check = ({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) => (
  <label className="check"><input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />{label}</label>
)
export const Section = ({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) => <section className="sec"><header><h3>{title}</h3>{right}</header>{children}</section>

export function Dialog({ title, onClose, children, wide, size }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; size?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog ref={ref} className={size ?? (wide ? 'wide' : '')} onCancel={(e) => { e.preventDefault(); onClose() }}><header><h2>{title}</h2><IconBtn n="close" label="Tutup" onClick={onClose} /></header>{children}</dialog>
}
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null), [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => { const o = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height })); o.observe(ref.current!); return () => o.disconnect() }, [])
  return [ref, size] as const
}
