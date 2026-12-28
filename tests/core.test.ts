import { describe, expect, it } from 'vitest'
import { alignText, cuesToFrames, numberToWords, phonesToCues, textToWords, wordToSymbols } from '../src/shared/align'
import { JOINTS, type Joint, type Project, type Pt, type ViewRig } from '../src/shared/types'
import { exportArgs } from '../src/main/tools'
import { snapToBackground, cutFigure, eraseArea, findFigures, guessJoints, removeBackground, type Img } from '../src/renderer/core/autocut'
import { evalCamera, evalPose, evalTransform } from '../src/renderer/core/eval'
import { boneMatrices, solveLimb, tipPos } from '../src/renderer/core/rig'
import { buildSample, PALETTES } from '../src/renderer/core/sample'
import { mergeMouth, newProject, putKey, rescaleFps } from '../src/renderer/core/state'

describe('lipsync dari teks', () => {
  it('membaca ejaan Indonesia', () => {
    expect(wordToSymbols('nyanyang')).toEqual(['ny', 'a', 'ny', 'a', 'ng']); expect(wordToSymbols('baksooo')).toEqual(['b', 'a', 'k', 's', 'o'])
    expect(numberToWords(10500)).toBe('sepuluh ribu lima ratus'); expect(textToWords('(berbisik) Rp 1.250, Bu!')).toEqual(['rp', 'seribu', 'dua', 'ratus', 'lima', 'puluh', 'bu'])
  })
  it('menaruh jeda di antara dua ucapan', () => { // vokal sintetis, hening 0,6 detik, vokal lagi
    const R = 16000, pcm = new Float32Array(R * 2.2), voice = (a: number, b: number) => { for (let i = a * R; i < b * R; i++) for (const [f, g] of [[130, 0.2], [720, 0.35], [1100, 0.25], [2500, 0.08]]) pcm[i | 0] += g * Math.sin((2 * Math.PI * f * i) / R) }
    voice(0.2, 0.7); voice(1.3, 1.9); const r = alignText(pcm, 'a a'); expect(r.words[0].end).toBeGreaterThan(0.6); expect(r.words[0].end).toBeLessThan(0.85); expect(r.words[1].start).toBeGreaterThan(1.2); expect(r.words[1].start).toBeLessThan(1.4)
    const f = cuesToFrames(phonesToCues(r.phones), 24, 2.2); expect(f[10]).toBe('D'); expect(f[24]).toBe('X'); expect(f[38]).toBe('D')
  })
  it('hanya mengganti bagian yang ditandai', () => {
    const old = [{ f: 0, v: 'A' as const }, { f: 50, v: 'C' as const }], m = mergeMouth(old, Array(100).fill('D'), 0, 20, 40)
    expect(m).toEqual([{ f: 0, v: 'A' }, { f: 20, v: 'D' }, { f: 40, v: 'A' }, { f: 50, v: 'C' }])
  })
})
describe('keyframe', () => {
  it('menyisipkan, menahan, dan mencampur nilai', () => {
    const k = [{ f: 0, x: 0, y: 0, scale: 1, rot: 0, opacity: 1 }]; putKey(k, { ...k[0], f: 10, x: 100 }); putKey(k, { ...k[0], f: 5, x: 20 }); expect(k.map((q) => q.f)).toEqual([0, 5, 10])
    expect(evalTransform(k, 99).x).toBe(100); expect(evalTransform([{ ...k[0], ease: 'hold' as const }, k[2]], 9).x).toBe(0); expect(evalPose([], 3)).toEqual({ r: {}, hx: 0, hy: 0 })
    expect(evalCamera([{ f: 0, x: 0, y: 0, zoom: 1, rot: 0, shake: 0, ease: 'linear' }, { f: 10, x: 0, y: 0, zoom: 4, rot: 0, shake: 0 }], 5).zoom).toBeCloseTo(2)
  })
  it('ganti fps tidak mengubah waktu', () => { const p: Project = newProject('x', 24, 1920, 1080); p.scenes[0].camera.push({ f: 48, x: 5, y: 0, zoom: 1, rot: 0, shake: 0 }); rescaleFps(p, 30); expect(p.scenes[0].length).toBe(300); expect(p.scenes[0].camera[1].f).toBe(60) })
})
describe('rig', () => {
  it('IK mencapai target di semua sudut', () => {
    for (const v of ['front', 'quarter', 'side', 'back'] as const) for (const s of ['L', 'R'] as const) {
      const raw = buildSample(v, PALETTES[0].p, 'pendek'), rig = { joints: raw.joints, bind: {}, parts: [], face: raw.face } as ViewRig, sh = raw.joints[`shoulder${s}`], t: Pt = { x: sh.x + (s === 'L' ? 110 : -110), y: sh.y - 90 }
      const e = tipPos(rig, boneMatrices(rig, v, solveLimb(rig, v, { r: {}, hx: 0, hy: 0 }, `arm${s}`, `fore${s}`, t)), `fore${s}`); expect(Math.hypot(e.x - t.x, e.y - t.y)).toBeLessThan(1)
    }
  })
})
describe('pemotong wayang', () => {
  const W = 400, H = 620, make = (): Img => { // boneka sederhana pose A di latar putih
    const d = new Uint8ClampedArray(W * H * 4).fill(255), cap = (a: Pt, b: Pt, r: number, c: number[]) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const vx = b.x - a.x, vy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / (vx * vx + vy * vy || 1))); if (Math.hypot(x - a.x - vx * t, y - a.y - vy * t) < r) d.set([...c, 255], (y * W + x) * 4) } }
    cap({ x: 200, y: 80 }, { x: 200, y: 100 }, 42, [210, 150, 110]); cap({ x: 200, y: 130 }, { x: 200, y: 170 }, 14, [210, 150, 110]); cap({ x: 200, y: 200 }, { x: 200, y: 330 }, 44, [180, 60, 50])
    for (const s of [-1, 1]) { cap({ x: 200 + s * 38, y: 185 }, { x: 200 + s * 150, y: 330 }, 14, [180, 60, 50]); cap({ x: 200 + s * 22, y: 360 }, { x: 200 + s * 34, y: 590 }, 18, [50, 60, 90]) }
    return { data: d, width: W, height: H }
  }
  it('membuang latar, menemukan figur, menebak sendi, dan memotong', () => {
    const im = removeBackground(make(), 24), { figs } = findFigures(im); expect(figs.length).toBe(1); expect(im.data[3]).toBe(0)
    const J = guessJoints(im, 'front'); expect(Math.abs(J.neck.y - 140)).toBeLessThan(25); expect(J.handTipR.x).toBeLessThan(70); expect(J.handTipL.x).toBeGreaterThan(330); expect(JOINTS.every((n: Joint) => Number.isFinite(J[n].x) && Number.isFinite(J[n].y))).toBe(true)
    const r = cutFigure(im, J, { thick: 1, armsOver: false, oneSide: false }), has = (b: 'foreR' | 'torso' | 'shinL' | 'head', x: number, y: number) => r.masks.get(b)![Math.floor(y / r.k) * r.gw + Math.floor(x / r.k)]
    expect(has('foreR', 85, 288)).toBe(1); expect(has('torso', 85, 288)).toBe(0); expect(has('torso', 200, 260)).toBe(1); expect(has('head', 200, 80)).toBe(1); expect(has('shinL', 230, 520)).toBe(1)
    let lost = 0; for (let i = 0; i < r.gw * r.gh; i++) { const p = (Math.min(H - 1, Math.round((((i / r.gw) | 0) + 0.5) * r.k)) * W + Math.min(W - 1, Math.round(((i % r.gw) + 0.5) * r.k))) * 4; if (im.data[p + 3] > 40 && ![...r.masks.values()].some((m) => m[i])) lost++ } expect(lost).toBe(0) // tidak ada piksel tokoh yang hilang
  })
  it('klik dekat celah menempel ke latar, klik jauh tidak', () => { const im = make(); expect(snapToBackground(im, [255, 255, 255], { x: 200, y: 260 }, 5)).toEqual({ x: 200, y: 260 }); const p = snapToBackground(im, [255, 255, 255], { x: 242, y: 260 }, 5); expect(im.data[(p.y * W + p.x) * 4]).toBe(255) })
  it('membuang sisa latar yang diklik saja', () => { const im = make(); eraseArea(im, 5, 5, 10); expect(im.data[(5 * W + 5) * 4 + 3]).toBe(0); expect(im.data[(260 * W + 200) * 4 + 3]).toBe(255) })
})
it('argumen export menggeser dan memotong audio', () => {
  const a = exportArgs({ out: 'o.mp4', w: 1920, h: 1080, fps: 24, frames: 48, quality: 'bagus', nv12: true, clips: [{ file: 'a.wav', start: 1.5, gain: 0.5, in: 0, dur: 1 }, { file: 'b.wav', start: 0, gain: 1, in: 2, dur: 2 }] }, 'libx264'), s = a.join(' ')
  expect(s).toContain('-pix_fmt nv12 -s 1920x1080'); expect(s).toContain('volume=0.5,adelay=72000S:all=1'); expect(s).toContain('-ss 1.7500 -t 2.2500 -i b.wav'); expect(s).toContain('amix=inputs=2'); expect(s).toContain('-t 2.0000')
})
