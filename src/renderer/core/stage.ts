import type { Asset, Character, FaceRig, ID, Part, Project, Scene } from '../../shared/types'
import { cameraWithShake, evalCamera, evalScene, resolveView, type ActorState, type Camera } from './eval'
import { artBox, artKey, drawArt, faceAssets, useArt } from './artface'
import { drawFace, faceBox, faceKey } from './face'
import { GL, hexColor, type Tex } from './gl'
import { chain, matScale, mul, rotate, scale, translate, type Mat } from './math'
import { FxRenderer } from './fx'
import { imageMat, spinAngle, spins } from './attach'
import { actorMatrix, boneMatrices } from './rig'
import { SubRenderer } from './subs'

// ---------- Gambar sumber, dipakai bersama oleh preview, thumbnail, dan export ----------
const images = new Map<string, Promise<HTMLCanvasElement | HTMLImageElement>>()
export const assetUrl = (a: { file: string }) => 'proj://p/' + a.file.split('/').map(encodeURIComponent).join('/')
const ready = new Map<string, HTMLCanvasElement | HTMLImageElement>() // gambar yang sudah selesai dibaca
export const clearImages = () => { images.clear(); ready.clear() }
export const readyImage = (file: string) => ready.get(file)
const SVG_SCALE = 3
export function loadImage(a: Asset): Promise<HTMLCanvasElement | HTMLImageElement> {
  let p = images.get(a.file)
  if (!p) {
    p = new Promise((ok, no) => {
      const im = new Image(); im.crossOrigin = 'anonymous'
      im.onerror = () => no(new Error(`Gambar "${a.name}" tidak bisa dibaca (${a.file}).`))
      im.onload = () => {
        const svg = a.file.endsWith('.svg'), k = svg ? SVG_SCALE : 1
        const w = im.naturalWidth * k, h = im.naturalHeight * k, lim = Math.min(1, 4096 / Math.max(w, h))
        if (!svg && lim === 1) return ok(im)
        const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * lim)); c.height = Math.max(1, Math.round(h * lim))
        c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height); ok(c)
      }
      im.src = assetUrl(a)
    })
    images.set(a.file, p)
    p.then((im) => { if (images.get(a.file) === p) ready.set(a.file, im) }, () => images.delete(a.file))
  }
  return p
}

interface FaceTex { canvas: HTMLCanvasElement; key: string; tex?: Tex; s: number }

export class Stage {
  g: GL
  private tex = new Map<string, Tex | null>() // null = sedang dimuat
  private faces = new Map<ID, FaceTex>()
  onReady: () => void = () => {}
  private fx: FxRenderer; private subs: SubRenderer
  constructor(canvas: HTMLCanvasElement | OffscreenCanvas, preserve = false) { this.g = new GL(canvas, preserve); this.fx = new FxRenderer(this.g); this.subs = new SubRenderer(this.g) }

  texture(a: Asset | undefined): Tex | null {
    if (!a) return null
    const t = this.tex.get(a.file)
    if (t !== undefined) return t
    this.tex.set(a.file, null)
    loadImage(a).then((im) => { this.put(a, im); this.onReady() }, () => {})
    return null
  }
  private put(a: Asset, im: HTMLCanvasElement | HTMLImageElement) { this.tex.set(a.file, this.g.upload(im, a.w, a.h)) }
  /** Pastikan semua gambar adegan siap (wajib sebelum export). */
  async preload(p: Project, ids: Iterable<ID>) {
    const by = new Map(p.assets.map((a) => [a.id, a])), faces = new Set(p.characters.flatMap((c) => Object.values(c.views).flatMap((v) => faceAssets(v.face)))) // gambar wajah disusun di kanvas dulu, jadi tidak perlu masuk kartu grafis satu per satu
    await Promise.all([...ids].map(async (id) => { const a = by.get(id); if (a && faces.has(id)) await loadImage(a); else if (a && !this.tex.get(a.file)) this.put(a, await loadImage(a)) }))
  }
  prune(files: Set<string>) { for (const [f, t] of this.tex) if (t && !files.has(f)) { this.g.free(t); this.tex.delete(f) } }

  /** Lepas gambar adegan lain kalau sudah terlalu banyak di memori kartu grafis. */
  trim(p: Project, keep: Set<ID>, limit = 90) { if (this.tex.size > limit) this.prune(new Set(p.assets.filter((a) => keep.has(a.id)).map((a) => a.file))) }

  drawActor(chars: Map<ID, Character>, assets: Map<ID, Asset>, s: ActorState, view: Mat, key = s.layer.id) {
    const c = chars.get(s.layer.characterId), v = c && resolveView(c, s.view.view)
    if (!v) return
    const bones = boneMatrices(v.rig, v.name, s.pose, s.idle)
    const root = mul(view, actorMatrix(s.tf, s.view))
    const face = v.rig.face, art = useArt(face)
    let faceDone = !art && !face.show
    const doFace = () => { faceDone = true; this.drawFaceQuad(key, face, s, mul(root, bones.head), s.tf.opacity, assets) }
    for (const p of layered(v.rig.parts, s.pose.over)) {
      if (art && p.bone === 'head') { if (!faceDone) doFace(); continue } // kepalanya diganti gambar ekspresi
      if (!art && !faceDone && p.z > face.z) doFace()
      if (p.hidden) continue
      const t = this.texture(assets.get(p.assetId))
      if (t) this.g.quad(t, mul(root, bones[p.bone]), p.x, p.y, p.w, p.h, s.tf.opacity, p.shade ?? 1)
    }
    if (!faceDone) doFace()
  }

  private drawFaceQuad(id: ID, rig: FaceRig, s: ActorState, m: Mat, alpha: number, assets: Map<ID, Asset>) {
    const art = useArt(rig), box = art ? artBox(art) : faceBox(rig)
    const pic = (q: ID) => { const a = assets.get(q); if (!a) return null; const im = ready.get(a.file); if (!im) loadImage(a).then(() => this.onReady(), () => {}); return im }
    // Resolusi wajah mengikuti ukuran di layar, dibulatkan supaya tidak dibuat ulang tiap frame saat zoom
    let k = Math.pow(2, Math.ceil(Math.log2(Math.max(0.25, matScale(m))) * 2) / 2)
    k = Math.min(k, 1400 / Math.max(box.w, box.h))
    let ft = this.faces.get(id)
    if (!ft) this.faces.set(id, (ft = { canvas: document.createElement('canvas'), key: '', s: 0 }))
    const key = (art ? artKey(art, s.face) : faceKey(rig, s.face)) + '|' + k
    if (ft.key !== key) {
      const w = Math.ceil(box.w * k), h = Math.ceil(box.h * k)
      if (ft.canvas.width !== w || ft.canvas.height !== h) { ft.canvas.width = w; ft.canvas.height = h }
      const x = ft.canvas.getContext('2d')!
      x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); x.setTransform(k, 0, 0, k, -box.x * k, -box.y * k)
      let ok = true // gambar yang belum siap: digambar ulang begitu selesai dimuat
      if (art) ok = drawArt(x, art, s.face, pic)
      else { const clean = rig.cover && rig.clean ? pic(rig.clean.assetId) : null; ok = !(rig.cover && rig.clean) || !!clean; drawFace(x, rig, s.face, clean) }
      ft.tex = this.g.upload(ft.canvas, box.w, box.h, ft.tex); ft.key = ok ? key : ''; ft.s = k
    }
    this.g.quad(ft.tex!, m, box.x, box.y, ft.canvas.width / k, ft.canvas.height / k, alpha)
  }

  drawScene(p: Project, scene: Scene, f: number, view: Mat) {
    const assets = new Map(p.assets.map((a) => [a.id, a])), chars = new Map(p.characters.map((c) => [c.id, c]))
    for (const s of evalScene(scene, f, p.fps).layers) {
      if (s.tf.opacity <= 0.002) continue
      if (s.layer.type === 'actor') this.drawActor(chars, assets, s as ActorState, view)
      else {
        const l = s.layer, a = assets.get(l.assetId), t = this.texture(a); if (!t || !a) continue
        const w = l.follow || a.spin || l.flip ? imageMat((id) => chars.get(id), scene, l, f, p.fps) : chain(translate(s.tf.x, s.tf.y), rotate(s.tf.rot), scale(s.tf.scale)), m = mul(view, w)
        for (const q of spins(a)) { const b = assets.get(q.assetId), z = this.texture(b); if (z && b) this.g.quad(z, chain(m, translate(q.x, q.y), rotate(spinAngle(w, q.r, l, f, p.fps))), -b.w / 2, -b.h / 2, b.w, b.h, s.tf.opacity) }
        this.g.quad(t, m, -a.w / 2, -a.h / 2, a.w, a.h, s.tf.opacity)
      }
    }
  }

  /** Suasana dan subtitle di atas bingkai kamera. frame: bingkai video ke kanvas, cam: dunia ke bingkai video. */
  overlay(p: Project, scene: Scene, f: number, frame: Mat, cam: Mat, subs = true) {
    if (scene.fx?.length) this.fx.draw(p, scene, f, frame, cam)
    if (subs && scene.subs?.length) this.subs.draw(p, scene, f, frame)
  }
  /** Render final persis seperti yang dilihat kamera. */
  renderFrame(p: Project, scene: Scene, f: number, w: number, h: number, flipY = false, subs = true) {
    const cam = cameraMatrix(cameraWithShake(evalCamera(scene.camera, f), f, p.fps), p), frame = scale(w / p.width)
    this.g.begin(w, h, hexColor(p.background), flipY)
    this.drawScene(p, scene, f, mul(frame, cam)); this.overlay(p, scene, f, frame, cam, subs)
  }
}

/** Urutan gambar bagian tubuh. over: kaki yang diangkat ke depan badan, tapi tetap di belakang kepala dan lengan. */
function layered(parts: Part[], over?: ('L' | 'R')[]): Part[] {
  const list = [...parts].sort((a, b) => a.z - b.z); if (!over?.length) return list
  const up = list.filter((p) => over.some((s) => p.bone === `leg${s}` || p.bone === `shin${s}` || p.bone === `foot${s}`)), rest = list.filter((p) => !up.includes(p))
  const at = rest.findLastIndex((p) => p.bone === 'torso' || p.bone === 'hip') + 1; return [...rest.slice(0, at), ...up, ...rest.slice(at)]
}
export const cameraMatrix = (c: Camera, p: { width: number; height: number }): Mat =>
  chain(translate(p.width / 2, p.height / 2), scale(c.zoom), rotate(-c.rot), translate(-c.x, -c.y))

export function sceneAssetIds(p: Project, scene: Scene): Set<ID> {
  const ids = new Set<ID>()
  for (const l of scene.layers) {
    if (l.type === 'image') { ids.add(l.assetId); for (const q of p.assets.find((a) => a.id === l.assetId)?.spin ?? []) ids.add(q.assetId) }
    else for (const v of Object.values(p.characters.find((c) => c.id === l.characterId)?.views ?? {})) { for (const part of v.parts) ids.add(part.assetId); for (const id of faceAssets(v.face)) ids.add(id) }
  }
  return ids
}
