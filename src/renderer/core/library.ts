import { uid, VIEWS, type Asset, type Character, type ID } from '../../shared/types'
import { loadImage } from './stage'
import { PALETTES, sampleViewRig, type Hair, type Palette } from './sample'
import { addActor, addAudio, addImageLayer, edit, fail, get, set, toast } from './state'

export async function busy<T>(text: string, fn: () => Promise<T>): Promise<T | undefined> {
  set({ busy: text })
  try { return await fn() } catch (e) { fail(e) } finally { set({ busy: null }) }
}
export async function imageAsset(file: string, name: string): Promise<Asset> {
  const a: Asset = { id: uid(), name, kind: 'image', file, w: 1, h: 1 }
  const im = await loadImage(a), w = 'naturalWidth' in im ? im.naturalWidth : im.width, h = 'naturalHeight' in im ? im.naturalHeight : im.height
  return { ...a, w, h }
}
export const importImages = (kind: 'background' | 'prop', paths?: string[]) => busy('Memasukkan gambar…', async () => { for (const f of await window.api.importFiles('image', paths)) addImageLayer(await imageAsset(f.file, f.name), kind) })
export const importAudio = (paths?: string[]) => busy('Membaca audio…', async () => { for (const f of await window.api.importFiles('audio', paths)) addAudio({ id: uid(), name: f.name, kind: 'audio', file: f.file, w: 0, h: 0, duration: f.duration }) })

export async function addSampleCharacter(name: string, pal: Palette, hair: Hair): Promise<ID | undefined> {
  return busy('Menyiapkan tokoh…', async () => {
    const assets: Asset[] = []
    const save = async (n: string, svg: string, w: number, h: number) => { const id = uid(); assets.push({ id, name: n, kind: 'part', w, h, file: await window.api.writeAsset(`${name}-${n}.svg`, svg) }); return id }
    const c: Character = { id: uid(), name, views: {} }
    for (const v of VIEWS) c.views[v] = await sampleViewRig(v, pal, hair, save)
    edit((p) => { p.assets.push(...assets); p.characters.push(c) })
    addActor(c.id)
    return c.id
  })
}
export const samples = PALETTES
export async function newCharacter(name: string) { const id = uid(); edit((p) => { p.characters.push({ id, name, views: {} }) }); set({ rig: { characterId: id, view: 'front' } }) }
export function removeCharacter(id: ID) {
  const used = get().project!.scenes.some((s) => s.layers.some((l) => l.type === 'actor' && l.characterId === id))
  if (used) return toast('Tokoh ini masih dipakai di adegan. Hapus dulu dari timeline.', true)
  edit((p) => { p.characters = p.characters.filter((c) => c.id !== id) })
}
