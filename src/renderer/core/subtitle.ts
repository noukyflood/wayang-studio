import { spokenText } from '../../shared/script'
import { clipDur, clipIn, type AudioClip, type ID, type Project, type Scene } from '../../shared/types'
import { edit, get, sceneIn } from './state'
import { buildSubs } from './subs'

const names = (s: Scene) => s.layers.filter((l) => l.type === 'actor').map((l) => l.name)
/** Rekaman yang punya naskah. */
export const scripted = (_p: Project, ss: Scene[]): { s: Scene; c: AudioClip }[] => ss.flatMap((s) => s.audio.filter((c) => c.text?.trim()).map((c) => ({ s, c })))
/** Buat subtitle dari naskah semua rekaman di adegan yang diminta. Waktu kata yang sudah ada dari lipsync dipakai lagi. */
export async function subtitleAll(ids: ID[]): Promise<{ count: number; failed: number }> {
  const p = get().project!, out: { scene: ID; clip: ID; a: number; b: number; subs: NonNullable<Scene['subs']>; words: number[]; ends?: number[] }[] = []; let failed = 0
  for (const { s, c } of scripted(p, p.scenes.filter((q) => ids.includes(q.id)))) {
    const asset = p.assets.find((a) => a.id === c.assetId), dur = clipDur(c, asset); if (!asset) continue
    let words = c.words, ends = c.ends, subs = words ? buildSubs(p, s, c, words, ends) : null
    if (!subs || !ends) {
      try { const r = await window.api.lipsync(asset.file, spokenText(c.text!, names(s)), clipIn(c), clipIn(c) + dur); if (r.words) { words = r.words.map((w) => w.start); ends = r.words.map((w) => w.end); subs = buildSubs(p, s, c, words, ends) } } catch { /* rekaman lain tetap diproses; yang ini dihitung gagal kalau belum punya waktu */ }
    }
    if (subs) out.push({ scene: s.id, clip: c.id, a: c.start, b: c.start + dur * p.fps, subs, words: words!, ends }); else failed++
  }
  if (get().project && out.length) edit((q) => {
    for (const o of out) {
      const s = q.scenes.find((x) => x.id === o.scene) && sceneIn(q, o.scene), c = s && s.audio.find((x) => x.id === o.clip); if (!s || !c) continue
      Object.assign(c, { words: o.words, ends: o.ends }); const mid = (x: { a: number; b: number }) => (x.a + x.b) / 2
      s.subs = [...(s.subs ?? []).filter((x) => mid(x) < o.a || mid(x) >= o.b), ...o.subs].sort((x, y) => x.a - y.a)
    }
  })
  return { count: out.reduce((n, o) => n + o.subs.length, 0), failed }
}
