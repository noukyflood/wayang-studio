import type { Character, Project, Scene, ViewName } from '../../shared/types'
import { faceAssets } from './artface'
import { emotionParams, resolveView, type ActorState } from './eval'
import { chain, scale, translate } from './math'
import { sceneAssetIds, Stage } from './stage'

let stage: Stage | null = null
let queue: Promise<unknown> = Promise.resolve()
const cache = new Map<string, string>()
export const plainState = (c: Character, view: ViewName, r = {}): ActorState => ({
  layer: { id: 'thumb-' + c.id, type: 'actor', name: '', characterId: c.id, autoBlink: false, autoIdle: false, tracks: { transform: [], pose: [], view: [], emotion: [], mouth: [] } },
  tf: { x: 0, y: 0, scale: 1, rot: 0, opacity: 1 }, pose: { r, hx: 0, hy: 0 }, view: { view, flip: false }, face: { p: emotionParams('netral', 1), gx: 0, gy: 0, v: 'X', blink: 0 }, idle: 0,
})
/** Gambar kecil tokoh, digambar mesin yang sama dengan panggung. */
export function characterThumb(p: Project, c: Character, view: ViewName, w: number, h: number): Promise<string> {
  const r = resolveView(c, view); if (!r) return Promise.resolve('')
  const key = [c.id, r.name, w, h, ...r.rig.parts.map((q) => q.assetId), JSON.stringify(r.rig.face)].join('|')
  const hit = cache.get(key); if (hit) return Promise.resolve(hit)
  const job = queue.then(async () => {
    stage ??= new Stage(document.createElement('canvas'), true)
    const cv = stage.g.canvas as HTMLCanvasElement; cv.width = w; cv.height = h
    await stage.preload(p, [...r.rig.parts.map((q) => q.assetId), ...faceAssets(r.rig.face)])
    stage.g.begin(w, h, [0, 0, 0, 0])
    const J = Object.values(r.rig.joints), top = Math.min(...J.map((q) => q.y)) - 60, k = Math.min(h / (-top + 20), w / 330)
    stage.drawActor(new Map([[c.id, c]]), new Map(p.assets.map((a) => [a.id, a])), plainState(c, r.name), chain(translate(w / 2, h - 10 * k), scale(k)))
    const url = cv.toDataURL(); cache.set(key, url); return url
  })
  queue = job.catch(() => {})
  return job
}

const shots = new WeakMap<Scene, { chars: Character[]; size: string; url: string }>()
/** Gambar kecil adegan, diambil dari tengah adegan. Adegan yang tidak berubah tidak digambar ulang. */
export function sceneThumb(p: Project, s: Scene): Promise<string> {
  const size = `${p.width}x${p.height}${p.background}`, hit = shots.get(s); if (hit && hit.chars === p.characters && hit.size === size) return Promise.resolve(hit.url)
  const job = queue.then(async () => {
    stage ??= new Stage(document.createElement('canvas'), true)
    const cv = stage.g.canvas as HTMLCanvasElement, h = 108, w = Math.round((h * p.width) / p.height), ids = sceneAssetIds(p, s); cv.width = w; cv.height = h
    await stage.preload(p, ids); stage.renderFrame(p, s, Math.floor(s.length / 2), w, h, false, false)
    const url = cv.toDataURL('image/jpeg', 0.8); shots.set(s, { chars: p.characters, size, url })
    stage.trim(p, ids); return url
  })
  queue = job.catch(() => {})
  return job
}
