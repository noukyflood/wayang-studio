// Lembar kontak tokoh bawaan, untuk memeriksa gambar dan sendi tanpa membuka aplikasi.
import { VIEWS, type ViewRig } from '../src/shared/types'
import { emotionParams, EMOTIONS, type Pose } from '../src/renderer/core/eval'
import { drawFace, faceBox } from '../src/renderer/core/face'
import { boneMatrices } from '../src/renderer/core/rig'
import { buildSample, PALETTES } from '../src/renderer/core/sample'
const poses: Pose[] = [{ r: {}, hx: 0, hy: 0 }, { r: { armR: 40, foreR: 95, handR: 10, armL: -25, foreL: -100, legL: -35, shinL: 45, legR: 12, shinR: 10, head: 8, torso: 4 }, hx: 0, hy: 0 }]
const emos = Object.keys(EMOTIONS) as (keyof typeof EMOTIONS)[]
const vis = 'XADBECFGH' as const
let html = ''; let i = 0
const cell = (view: (typeof VIEWS)[number], pi: number, pose: Pose, vb: string, w: number, h: number) => {
  const raw = buildSample(view, PALETTES[pi].p, PALETTES[pi].hair)
  const m = boneMatrices({ joints: raw.joints, bind: {}, parts: [], face: raw.face } as ViewRig, view, pose)
  const b = faceBox(raw.face), c = document.createElement('canvas'); c.width = b.w * 3; c.height = b.h * 3
  const x = c.getContext('2d')!; x.setTransform(3, 0, 0, 3, -b.x * 3, -b.y * 3)
  const e = emos[i % emos.length]
  drawFace(x, raw.face, { p: emotionParams(e, 1), gx: 0, gy: 0, v: vis[i % 9] as 'X', blink: 0 }); i++
  let s = '', done = !raw.face.show
  const face = () => { done = true; s += `<g transform="matrix(${m.head.join(' ')})"><image href="${c.toDataURL()}" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}"/></g>` }
  for (const p of [...raw.parts].sort((a, b) => a.z - b.z)) { if (!done && p.z > raw.face.z) face(); s += `<g transform="matrix(${m[p.bone].join(' ')})" style="filter:brightness(${p.shade ?? 1})">${p.svg}</g>` }
  if (!done) face()
  html += `<svg viewBox="${vb}" width="${w}" height="${h}" style="background:#8aa0a8;margin:2px">${s}</svg>`
}
for (const pi of [0, 1]) for (const pose of poses) for (const v of VIEWS) cell(v, pi, pose, '-230 -980 460 1000', 176, 382)
html += '<br>'
for (let k = 0; k < 5; k++) cell(k < 3 ? "front" : k < 4 ? 'quarter' : 'side', k % 2, poses[0], '-110 -960 220 250', 285, 324)
document.body.style.margin = '0'; document.body.innerHTML = html
