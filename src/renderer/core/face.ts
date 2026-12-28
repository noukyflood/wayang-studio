import type { BrowStyle, EyeStyle, FaceRig, MouthStyle, Viseme } from '../../shared/types'
import type { Face } from './eval'
import { clamp, lerp } from './math'

const INK = '#1b1519'
interface Shape { o: number; w: number; teeth: number; tongue: number; lowerTeeth?: number }
const SHAPES: Record<Viseme, Shape> = {
  X: { o: 0, w: 0.8, teeth: 0, tongue: 0 },
  A: { o: 0, w: 0.74, teeth: 0, tongue: 0 },
  B: { o: 0.2, w: 0.92, teeth: 1, tongue: 0, lowerTeeth: 1 },
  C: { o: 0.48, w: 0.88, teeth: 0.7, tongue: 0.5 },
  D: { o: 0.88, w: 0.94, teeth: 0.8, tongue: 0.75 },
  E: { o: 0.55, w: 0.6, teeth: 0.25, tongue: 0.45 },
  F: { o: 0.3, w: 0.36, teeth: 0, tongue: 0 },
  G: { o: 0.17, w: 0.76, teeth: 1.6, tongue: 0 },
  H: { o: 0.52, w: 0.84, teeth: 0.7, tongue: 1.7 },
}

export const EYE_STYLES: [EyeStyle, string][] = [['bulat', 'Bulat'], ['anime', 'Anime'], ['lentik', 'Lentik'], ['sipit', 'Sipit'], ['titik', 'Titik']]
export const BROW_STYLES: [BrowStyle, string][] = [['biasa', 'Biasa'], ['tebal', 'Tebal'], ['tipis', 'Tipis'], ['tanpa', 'Tanpa alis']]
export const MOUTH_STYLES: [MouthStyle, string][] = [['biasa', 'Biasa'], ['bibir', 'Bibir tebal'], ['tipis', 'Garis tipis']]
/** ry: tinggi mata, iris: jari-jari iris berwarna (0 = hanya pupil), line: tebal garis bawah. */
const EYE: Record<EyeStyle, { ry: number; iris: number; line: number; lash?: boolean; dot?: boolean }> = { bulat: { ry: 0.4, iris: 0, line: 0.6 }, anime: { ry: 0.47, iris: 0.33, line: 0.22 }, lentik: { ry: 0.42, iris: 0.24, line: 0.45, lash: true }, sipit: { ry: 0.25, iris: 0.2, line: 0.5 }, titik: { ry: 0.3, iris: 0, line: 0, dot: true } }

export interface Box { x: number; y: number; w: number; h: number }
export function faceBox(r: FaceRig): Box {
  const b = facePart(r), c = r.cover ? r.clean : undefined; if (!c) return b
  const x = Math.min(b.x, c.x), y = Math.min(b.y, c.y); return { x, y, w: Math.max(b.x + b.w, c.x + c.w) - x, h: Math.max(b.y + b.h, c.y + c.h) - y }
}
/** Kotak mata dan mulut saja, tanpa tambalan kulit. */
export function facePart(r: FaceRig): Box {
  const e = r.eyeSize, m = r.mouthSize
  const x0 = Math.min(r.eyes.x - r.gap / 2 - e * 1.1, r.mouth.x - m * 0.9), x1 = Math.max(r.eyes.x + r.gap / 2 + e * 1.1, r.mouth.x + m * 0.9)
  const y0 = r.eyes.y - e * 1.75, y1 = Math.max(r.mouth.y + m * 1.0, r.eyes.y + e * 2)
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

export const faceKey = (r: FaceRig, f: Face) =>
  [f.v, f.blink.toFixed(2), f.gx.toFixed(2), f.gy.toFixed(2), ...Object.values(f.p).map((v) => v.toFixed(2)), r.eyes.x, r.eyes.y, r.gap, r.eyeSize, r.far, r.squash, r.mouth.x, r.mouth.y, r.mouthSize, r.cover, r.coverSize, r.skin, r.brow, r.eyeStyle, r.iris, r.browStyle, r.mouthStyle, r.lip, r.clean?.assetId].join()

/** ctx sudah ditransformasi ke koordinat gambar kepala. clean: gambar kulit bersih untuk r.clean. */
export function drawFace(ctx: CanvasRenderingContext2D, r: FaceRig, f: Face, clean?: CanvasImageSource | null) {
  const e = r.eyeSize, p = f.p
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'
  const eyes: [number, number, number][] = [] // x, lebar relatif, sisi (-1 kiri layar)
  eyes.push([r.eyes.x - r.gap / 2, r.squash, -1])
  if (r.far > 0.05) eyes.push([r.eyes.x + r.gap / 2, r.squash * r.far, 1])

  if (r.cover && r.clean && clean) ctx.drawImage(clean, r.clean.x, r.clean.y, r.clean.w, r.clean.h)
  else if (r.cover) {
    ctx.fillStyle = r.skin
    const c = r.coverSize
    for (const [x, w] of eyes) { const hw = e * 0.64 * c * Math.max(0.85, w); ctx.beginPath(); ctx.roundRect(x - hw, r.eyes.y - e * 1.15 * c, hw * 2, e * 1.8 * c, e * 0.32); ctx.fill() }
    ctx.beginPath(); ctx.ellipse(r.mouth.x, r.mouth.y, r.mouthSize * 0.62 * c * r.squash, r.mouthSize * 0.34 * c, 0, 0, 7); ctx.fill()
  }

  if (p.blush > 0.05) for (const [x, w] of eyes) { // pipi merah
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, e * 0.5), a = clamp(p.blush, 0, 1) * 0.5; g.addColorStop(0, `rgba(226,86,80,${a})`); g.addColorStop(1, 'rgba(226,86,80,0)')
    ctx.save(); ctx.translate(x, r.eyes.y + e * 0.95); ctx.scale(Math.max(0.5, w), 0.6); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, e * 0.5, 0, 7); ctx.fill(); ctx.restore()
  }
  for (const [x, w, side] of eyes) eye(ctx, r, f, x, r.eyes.y, e * 0.5 * w, side)
  mouth(ctx, r, f)

  if (p.sweat > 0.3) {
    ctx.globalAlpha = clamp(p.sweat, 0, 1)
    const x = r.eyes.x - r.gap / 2 - e * 0.72 * r.squash, y = r.eyes.y - e * 0.75
    drop(ctx, x, y, e * 0.17)
    ctx.globalAlpha = 1
  }
  if (p.tears > 0.55) {
    ctx.globalAlpha = clamp((p.tears - 0.55) * 2.4, 0, 1)
    drop(ctx, eyes[0][0] - e * 0.12, r.eyes.y + e * 0.8, e * 0.13)
    ctx.globalAlpha = 1
  }
}

function drop(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.beginPath(); ctx.moveTo(x, y - s * 1.9)
  ctx.bezierCurveTo(x + s * 0.4, y - s, x + s, y - s * 0.4, x + s, y + s * 0.2)
  ctx.arc(x, y + s * 0.2, s, 0, Math.PI)
  ctx.bezierCurveTo(x - s, y - s * 0.4, x - s * 0.4, y - s, x, y - s * 1.9)
  ctx.fillStyle = '#a9dcf3'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = s * 0.3; ctx.stroke()
}

function eye(ctx: CanvasRenderingContext2D, r: FaceRig, f: Face, x: number, y: number, rx: number, side: number) {
  const e = r.eyeSize, p = f.p
  const st = EYE[r.eyeStyle ?? 'bulat'], ry = e * st.ry
  const open = clamp(p.open * (1 - f.blink) * (1 - (side < 0 ? p.wl : p.wr)), 0, 1.4)
  const inner = -side // arah hidung di layar
  const lw = e * 0.085
  const up = lerp(ry * -0.35, ry, Math.min(1, open)) * (open > 1 ? open : 1)
  const dn = ry * (0.92 - p.lower * 0.85) * (open > 1 ? 1 + (open - 1) * 0.5 : 1)
  const closed = up + dn < ry * 0.42
  ctx.strokeStyle = INK
  if (p.cross > 0.5) { // mata silang: menahan sakit
    ctx.lineWidth = lw * 1.5; const a = inner * rx * 0.75; ctx.beginPath(); ctx.moveTo(x - a, y - ry * 0.6); ctx.lineTo(x + a, y); ctx.lineTo(x - a, y + ry * 0.6); ctx.stroke()
  } else if (st.dot && !closed) {
    const k = Math.min(1.15, 0.5 + open * 0.5), pr = e * 0.17 * (0.6 + 0.4 * p.pupil), px = x + f.gx * rx * 0.4, py = y + f.gy * ry * 0.4
    ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(px, py, pr * Math.min(1, 0.55 + rx / e), pr * 1.35 * k, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(px + pr * 0.3, py - pr * 0.5, pr * 0.26, 0, 7); ctx.fill()
  } else if (closed) {
    ctx.lineWidth = lw * 1.5
    const cy = y + ry * 0.35
    ctx.beginPath(); ctx.moveTo(x - rx, cy); ctx.quadraticCurveTo(x, cy + ry * (p.lower > 0.45 ? -0.7 : 0.55), x + rx, cy); ctx.stroke()
    if (st.lash) lashes(ctx, x, cy, rx, ry * 0.5, inner, lw, 1)
  } else {
    const tilt = p.lid * ry * 0.75 // sisi dalam turun saat marah, naik saat sedih
    const yi = tilt, yo = -tilt * 0.35
    const upper = (move: boolean) => {
      const L = inner < 0 ? yi : yo, R = inner < 0 ? yo : yi
      if (move) ctx.moveTo(x - rx, y + L * 0.4)
      ctx.bezierCurveTo(x - rx * 0.92, y - up * 1.25 + L, x + rx * 0.92, y - up * 1.25 + R, x + rx, y + R * 0.4)
    }
    const eyePath = () => {
      ctx.beginPath(); upper(true)
      ctx.bezierCurveTo(x + rx * 0.9, y + dn * 1.28, x - rx * 0.9, y + dn * 1.28, x - rx, y + (inner < 0 ? yi : yo) * 0.4); ctx.closePath()
    }
    ctx.save()
    eyePath(); ctx.fillStyle = '#fdfcf8'; ctx.fill(); ctx.clip()
    const px = x + f.gx * rx * (st.iris ? 0.42 : 0.58) + inner * rx * 0.04, py = y + f.gy * ry * 0.5 - ry * 0.02, sx = Math.min(1, 0.55 + rx / e)
    if (st.iris) { // iris berwarna dengan pupil dan dua kilau
      const ir = e * st.iris * (0.72 + 0.28 * p.pupil), c = r.iris ?? '#5a3a28', g = ctx.createLinearGradient(0, py - ir * 1.2, 0, py + ir * 1.2); g.addColorStop(0, shade(c, 0.35)); g.addColorStop(0.55, c); g.addColorStop(1, shade(c, 1.5))
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(px, py, ir * sx, ir * 1.2, 0, 0, 7); ctx.fill(); ctx.strokeStyle = shade(c, 0.3); ctx.lineWidth = lw * 0.45; ctx.stroke()
      ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(px, py - ir * 0.05, ir * 0.48 * sx * p.pupil, ir * 0.62 * p.pupil, 0, 0, 7); ctx.fill()
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(px + ir * 0.34 * sx, py - ir * 0.48, ir * 0.26 * sx, ir * 0.32, 0, 0, 7); ctx.fill(); ctx.globalAlpha = 0.7; ctx.beginPath(); ctx.arc(px - ir * 0.34 * sx, py + ir * 0.55, ir * 0.13, 0, 7); ctx.fill(); ctx.globalAlpha = 1
      ctx.strokeStyle = INK
    } else {
      const pr = e * 0.17 * p.pupil
      ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(px, py, pr * sx, pr * 1.12, 0, 0, 7); ctx.fill()
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(px + pr * 0.3, py - pr * 0.42, pr * 0.27, 0, 7); ctx.fill()
    }
    ctx.fillStyle = 'rgba(60,40,60,.14)'; ctx.beginPath(); ctx.ellipse(x, y - up * 0.98, rx * 1.2, ry * 0.32, 0, 0, 7); ctx.fill()
    ctx.restore()
    ctx.lineWidth = lw * st.line; eyePath(); ctx.stroke()
    ctx.lineWidth = lw * (st.iris > 0.3 ? 1.9 : 1.45); ctx.beginPath(); upper(true); ctx.stroke()
    if (st.lash) lashes(ctx, x, y + yo * 0.4, rx, up, inner, lw, -1)
  }
  // Alis
  if (r.browStyle === 'tanpa') return
  const lift = p.browY + (side < 0 ? p.asym : -p.asym * 0.25)
  const by = y - Math.max(ry, e * 0.34) * 1.62 - lift * e * 0.24
  const bi = p.browA * e * 0.2, bo = -p.browA * e * 0.1
  const xi = x + inner * rx * 0.98, xo = x - inner * rx * 1.16
  const yi = by + bi, yo = by + bo + e * 0.05
  const cy = Math.min(yi, yo) - p.browCurve * e * 0.26 + Math.abs(yi - yo) * 0.45
  const t = e * (r.browStyle === 'tebal' ? 0.13 : r.browStyle === 'tipis' ? 0.045 : 0.085)
  ctx.fillStyle = r.brow; ctx.strokeStyle = r.brow; ctx.lineWidth = e * 0.03
  ctx.beginPath(); ctx.moveTo(xi, yi - t); ctx.quadraticCurveTo(x, cy - t * 1.1, xo, yo); ctx.quadraticCurveTo(x, cy + t * 1.2, xi, yi + t); ctx.closePath(); ctx.fill(); ctx.stroke()
}

/** Bulu mata di sisi luar. dir -1: mata terbuka (ke atas), 1: mata terpejam (ke bawah). */
function lashes(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, h: number, inner: number, lw: number, dir: number) {
  ctx.lineWidth = lw * 0.9; ctx.beginPath()
  for (const [t, l] of [[1, 0.34], [0.72, 0.3], [0.42, 0.24]]) { const px = x - inner * rx * t, py = dir < 0 ? y - h * Math.sqrt(Math.max(0, 1 - t * t)) * 0.95 : y + h * 0.55 * (1 - t * t); ctx.moveTo(px, py); ctx.lineTo(px - inner * rx * l * t, py + dir * rx * l) }
  ctx.stroke()
}
const shade = (hex: string, k: number) => { const n = parseInt(hex.slice(1), 16); return '#' + [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.min(255, Math.round(v * k)).toString(16).padStart(2, '0')).join('') }

function mouth(ctx: CanvasRenderingContext2D, r: FaceRig, f: Face) {
  const M = r.mouthSize, p = f.p, s = SHAPES[f.v]
  const talking = f.v !== 'X' && f.v !== 'A'
  const o = f.v === 'A' ? 0 : Math.max(s.o, talking ? 0 : p.mouthOpen) * (talking ? lerp(1, 1.18, clamp(p.mouthOpen * 1.5, 0, 1)) : 1)
  const w = M * 0.5 * s.w * p.mouthW * r.squash
  const { x, y } = r.mouth, lip = r.mouthStyle === 'bibir' ? r.lip ?? '#c0585a' : null
  const cy = y - p.smile * M * (talking ? 0.07 : 0.1), sk = talking ? 0 : p.skew * M * 0.09 // sk: satu sudut bibir naik
  const lw = M * (r.mouthStyle === 'tipis' ? 0.03 : 0.05)
  ctx.strokeStyle = INK
  if (!talking && f.v !== 'A' && p.pout > 0.5) { // manyun
    ctx.lineWidth = lw * 1.1; ctx.fillStyle = lip ?? '#c9797a'; ctx.beginPath(); ctx.ellipse(x, y, M * 0.13 * r.squash, M * 0.11, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x - M * 0.09, y); ctx.lineTo(x + M * 0.09, y); ctx.stroke(); return
  }
  if (!talking && f.v !== 'A' && p.tongue > 0.5) { // melet, digambar sebelum garis bibir
    ctx.lineWidth = lw * 0.9; ctx.fillStyle = '#e0757b'; ctx.beginPath(); ctx.moveTo(x - M * 0.13, y - M * 0.02); ctx.bezierCurveTo(x - M * 0.16, y + M * 0.34, x + M * 0.16, y + M * 0.34, x + M * 0.13, y - M * 0.02); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.lineWidth = lw * 0.5; ctx.beginPath(); ctx.moveTo(x, y + M * 0.04); ctx.lineTo(x, y + M * 0.15); ctx.stroke()
  }
  if (o < 0.05) {
    if (lip) { ctx.fillStyle = lip; ctx.beginPath(); ctx.moveTo(x - w, cy + sk); ctx.bezierCurveTo(x - w * 0.4, cy - M * 0.13, x - w * 0.12, y - M * 0.12, x, y - M * 0.07); ctx.bezierCurveTo(x + w * 0.12, y - M * 0.12, x + w * 0.4, cy - M * 0.13, x + w, cy - sk); ctx.bezierCurveTo(x + w * 0.5, y + M * 0.17 + p.smile * M * 0.09, x - w * 0.5, y + M * 0.17 + p.smile * M * 0.09, x - w, cy + sk); ctx.fill() }
    ctx.lineWidth = lw * 1.15
    ctx.beginPath(); ctx.moveTo(x - w, cy + sk); ctx.quadraticCurveTo(x, y + p.smile * M * 0.17, x + w, cy - sk); ctx.stroke()
    if (Math.abs(p.smile) > 0.45) { // sudut bibir
      const k = Math.sign(p.smile) * M * 0.045
      ctx.lineWidth = lw * 0.9; ctx.beginPath(); ctx.moveTo(x - w - M * 0.03, cy + sk + k * 0.6); ctx.lineTo(x - w + M * 0.02, cy + sk - k * 0.6); ctx.moveTo(x + w + M * 0.03, cy - sk + k * 0.6); ctx.lineTo(x + w - M * 0.02, cy - sk - k * 0.6); ctx.stroke()
    }
    if (f.v === 'A') { ctx.lineWidth = lw * 0.6; ctx.globalAlpha = 0.55; ctx.beginPath(); ctx.moveTo(x - w * 0.35, y + M * 0.13); ctx.quadraticCurveTo(x, y + M * 0.15, x + w * 0.35, y + M * 0.13); ctx.stroke(); ctx.globalAlpha = 1 }
    return
  }
  const H = o * M * 0.62
  const top = y - H * 0.42 + Math.max(0, p.smile) * H * 0.22, bot = y + H * 0.95 + Math.min(0, p.smile) * H * 0.12
  const round = f.v === 'F' || f.v === 'E' ? 1.0 : 0.62
  const path = () => {
    ctx.beginPath(); ctx.moveTo(x - w, cy + sk)
    ctx.bezierCurveTo(x - w * round, top * 1.33 - cy * 0.33, x + w * round, top * 1.33 - cy * 0.33, x + w, cy - sk)
    ctx.bezierCurveTo(x + w * (round + 0.12), bot * 1.33 - cy * 0.33, x - w * (round + 0.12), bot * 1.33 - cy * 0.33, x - w, cy + sk)
    ctx.closePath()
  }
  if (lip) { ctx.lineWidth = M * 0.17; ctx.strokeStyle = INK; path(); ctx.stroke(); ctx.lineWidth = M * 0.11; ctx.strokeStyle = lip; path(); ctx.stroke(); ctx.strokeStyle = INK }
  const grit = !talking && p.teeth > 0.5
  ctx.save(); path(); ctx.fillStyle = '#571a22'; ctx.fill(); ctx.clip()
  if (s.tongue) {
    ctx.fillStyle = '#d8636a'; ctx.beginPath()
    const ty = s.tongue > 1 ? lerp(top, bot, 0.42) : bot + H * 0.18
    ctx.ellipse(x, ty + (s.tongue > 1 ? H * 0.45 : 0), w * 0.66, H * (s.tongue > 1 ? 0.62 : 0.55 * s.tongue + 0.12), 0, 0, 7); ctx.fill()
  }
  if (grit) { ctx.fillStyle = '#fbf8f0'; ctx.fillRect(x - w * 1.2, top - H, w * 2.4, H * 4); ctx.lineWidth = lw * 0.5; ctx.beginPath(); const my = (top + bot) / 2; ctx.moveTo(x - w, my); ctx.lineTo(x + w, my); for (let i = -2; i <= 2; i++) { ctx.moveTo(x + i * w * 0.36, top - H); ctx.lineTo(x + i * w * 0.36, bot + H) } ctx.stroke() }
  else if (s.teeth) {
    ctx.fillStyle = '#fbf8f0'
    const th = s.lowerTeeth ? H * 2 : Math.min(H * 0.34, M * 0.13) * s.teeth + (f.v === 'G' ? H * 0.5 : 0)
    ctx.beginPath(); ctx.moveTo(x - w * 1.2, top - H); ctx.lineTo(x + w * 1.2, top - H); ctx.lineTo(x + w * 1.2, top + th * 0.7); ctx.quadraticCurveTo(x, top + th * 1.3, x - w * 1.2, top + th * 0.7); ctx.fill()
    if (s.lowerTeeth) { ctx.lineWidth = lw * 0.5; ctx.beginPath(); ctx.moveTo(x - w, (cy + y) / 2 + H * 0.12); ctx.quadraticCurveTo(x, y + H * 0.42, x + w, (cy + y) / 2 + H * 0.12); ctx.stroke() }
  }
  ctx.restore()
  ctx.lineWidth = lip ? lw * 0.6 : lw; path(); ctx.stroke()
}
