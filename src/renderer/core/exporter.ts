import type { ExportClip, ExportOpts } from '../../shared/api'
import { clipDur, clipIn, type Project, type Scene } from '../../shared/types'
import { sceneAssetIds, Stage } from './stage'
import { toSrt } from './subs'

export interface ExportProgress { done: number; total: number; fps: number }
export interface Segment { scene: Scene; a: number; b: number } // frame a sampai sebelum b
/** Susun suara semua adegan di garis waktu video. Potongan rekaman yang bersambung disatukan lagi supaya tidak ada bunyi klik. */
export function exportClips(p: Project, segs: Segment[]): ExportClip[] {
  const out: ExportClip[] = []; let off = 0
  for (const { scene, a, b } of segs) {
    for (const c of scene.audio) {
      const asset = p.assets.find((x) => x.id === c.assetId); if (!asset || c.gain <= 0) continue
      const t0 = Math.max(c.start, a) / p.fps, t1 = Math.min(c.start / p.fps + clipDur(c, asset), b / p.fps); if (t1 - t0 < 0.001) continue
      out.push({ file: asset.file, start: off + t0 - a / p.fps, gain: c.gain, in: clipIn(c) + t0 - c.start / p.fps, dur: t1 - t0 })
    }
    off += (b - a) / p.fps
  }
  const near = (x: number, y: number) => Math.abs(x - y) < 0.02, done: ExportClip[] = []
  for (const c of out) { const m = done.find((d) => d.file === c.file && d.gain === c.gain && near(d.start + d.dur, c.start) && near(d.in + d.dur, c.in)); if (m) m.dur = c.start + c.dur - m.start; else done.push(c) }
  return done
}
/** Render tiap frame di GPU lalu kirim ke FFmpeg. Pembacaan memakai PBO supaya GPU dan encoder bekerja bersamaan. */
export async function exportVideo(p: Project, o: Pick<ExportOpts, 'out' | 'w' | 'h' | 'quality'> & { segments: Segment[]; burn: boolean; srt: boolean }, onProgress: (x: ExportProgress) => void, cancelled: () => boolean): Promise<{ size: number; encoder: string; seconds: number } | null> {
  const segs = o.segments, total = segs.reduce((n, x) => n + x.b - x.a, 0), t0 = performance.now()
  const canvas = new OffscreenCanvas(o.w, o.h), stage = new Stage(canvas), gl = stage.g.gl
  const enter = async (x: Segment) => { const ids = sceneAssetIds(p, x.scene); stage.prune(new Set(p.assets.filter((a) => ids.has(a.id)).map((a) => a.file))); await stage.preload(p, ids) } // hanya gambar adegan ini yang ada di memori kartu grafis
  await enter(segs[0])
  const clips = exportClips(p, segs)
  const nv12 = o.w % 4 === 0 && o.h % 2 === 0, [rw, rh] = nv12 ? [o.w / 4, o.h * 1.5] : [o.w, o.h]
  const { encoder } = await window.api.exportStart({ out: o.out, w: o.w, h: o.h, quality: o.quality, fps: p.fps, frames: total, clips, nv12, ...(o.srt ? { srt: toSrt(p, segs) } : {}) })
  const size = rw * rh * 4, N = 3
  const pbo = Array.from({ length: N }, () => { const x = gl.createBuffer()!; gl.bindBuffer(gl.PIXEL_PACK_BUFFER, x); gl.bufferData(gl.PIXEL_PACK_BUFFER, size, gl.STREAM_READ); return x })
  const pending: { buf: WebGLBuffer; sync: WebGLSync }[] = [], sends: Promise<void>[] = []
  const flush = async () => {
    const { buf, sync } = pending.shift()!
    while (gl.clientWaitSync(sync, gl.SYNC_FLUSH_COMMANDS_BIT, 0) === gl.TIMEOUT_EXPIRED) await new Promise((r) => setTimeout(r, 0))
    gl.deleteSync(sync)
    const data = new Uint8Array(size)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, data); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    const pr = window.api.exportFrame(data); pr.catch(() => {}); sends.push(pr)
    if (sends.length > 3) await sends.shift()
  }
  try {
    let si = 0, first = 0
    for (let i = 0; i < total; i++) {
      if (i - first >= segs[si].b - segs[si].a) { first = i; await enter(segs[++si]) }
      if (cancelled()) { await window.api.exportCancel(); return null }
      if (gl.isContextLost()) throw new Error('Kartu grafis berhenti merespons. Coba export lagi dengan resolusi lebih kecil.')
      stage.renderFrame(p, segs[si].scene, segs[si].a + i - first, o.w, o.h, true, o.burn)
      if (nv12) stage.g.packNV12(o.w, o.h)
      const buf = pbo[i % N]
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf); gl.readPixels(0, 0, rw, rh, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); if (nv12) stage.g.endPack()
      pending.push({ buf, sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)! }); gl.flush()
      if (pending.length === N) await flush()
      if (i % 6 === 0) onProgress({ done: i, total, fps: (i * 1000) / (performance.now() - t0) })
    }
    while (pending.length) await flush()
    await Promise.all(sends)
    onProgress({ done: total, total, fps: 0 })
    const r = await window.api.exportFinish()
    return { size: r.size, encoder, seconds: (performance.now() - t0) / 1000 }
  } catch (e) { await window.api.exportCancel().catch(() => {}); throw e } finally { gl.getExtension('WEBGL_lose_context')?.loseContext() }
}
