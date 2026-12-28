// Pemanggilan FFmpeg dan Rhubarb. Semuanya program lokal, tidak ada akses internet.
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import { existsSync, promises as fs } from 'fs'
import os from 'os'
import path from 'path'
import type { ExportClip, ExportOpts } from '../shared/api'
import type { Cue, Viseme } from '../shared/types'

let root = ''
export const setToolRoot = (d: string) => { root = d }
const tool = (n: string) => { const p = path.join(root, 'vendor', n, `${n}.exe`); return existsSync(p) ? p : n }

export function run(cmd: string, args: string[], onOut?: (b: Buffer) => void): Promise<string> {
  return new Promise((ok, no) => {
    const p = spawn(tool(cmd), args, { windowsHide: true })
    let err = '', out = ''
    p.stdout.on('data', (b: Buffer) => { if (onOut) onOut(b); else out += b })
    p.stderr.on('data', (b: Buffer) => { err = (err + b).slice(-4000) })
    p.on('error', (e: NodeJS.ErrnoException) => no(new Error(e.code === 'ENOENT' ? `${cmd} tidak ditemukan. Taruh ${cmd}.exe di folder vendor/${cmd}.` : e.message)))
    p.on('close', (c) => (c === 0 ? ok(out || err) : no(new Error(`${cmd} gagal: ${err.trim().split('\n').slice(-3).join(' ')}`))))
  })
}

/** Baca mulai detik `from`. MP3 dan AAC butuh data sebelum titik mulai; tanpa itu sekitar 50 ms pertama rusak. Jadi dibaca sedikit lebih awal, lalu `pre` detik pertama dibuang setelah didekode. */
const lead = (from = 0) => Math.min(Math.max(0, from), 0.25)
const cut = (from = 0, to?: number) => { const a = Math.max(0, from) - lead(from); return [...(a > 0 ? ['-ss', a.toFixed(4)] : []), ...(to !== undefined ? ['-t', Math.max(0.01, to - a).toFixed(4)] : [])] }
const drop = (from: number, rate: number) => { const n = Math.round(lead(from) * rate); return n ? `,atrim=start_sample=${n},asetpts=N/SR/TB` : '' }
export async function decode(file: string, rate: number, from = 0, to?: number): Promise<Float32Array> {
  const chunks: Buffer[] = []
  await run('ffmpeg', ['-v', 'error', ...cut(from, to), '-i', file, '-vn', '-af', `aformat=sample_rates=${rate}:channel_layouts=mono${drop(from, rate)}`, '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-'], (b) => chunks.push(b))
  const b = Buffer.concat(chunks), n = b.length >> 2, out = new Float32Array(n)
  for (let i = 0; i < n; i++) out[i] = b.readFloatLE(i * 4)
  return out
}

/** Puncak gelombang, 100 titik per detik. Dialirkan supaya audio panjang tidak memenuhi memori. */
export async function computePeaks(file: string): Promise<{ data: Uint8Array; duration: number }> {
  const RATE = 8000, STEP = 80, out: number[] = []
  let rest = Buffer.alloc(0), peak = 0, n = 0, total = 0
  await run('ffmpeg', ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-'], (b) => {
    const buf = rest.length ? Buffer.concat([rest, b]) : b, len = buf.length & ~1
    for (let i = 0; i < len; i += 2) {
      const v = Math.abs(buf.readInt16LE(i)); if (v > peak) peak = v
      total++
      if (++n === STEP) { out.push(Math.min(255, Math.round(Math.sqrt(peak / 32768) * 255))); peak = 0; n = 0 }
    }
    rest = Buffer.from(buf.subarray(len))
  })
  if (!total) throw new Error('File ini tidak berisi suara yang bisa dibaca.')
  return { data: Uint8Array.from(out), duration: total / RATE }
}

export async function rhubarb(file: string, from = 0, to?: number): Promise<Cue[]> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'wayang-'))
  try {
    const wav = path.join(dir, 'a.wav'), json = path.join(dir, 'a.json')
    await run('ffmpeg', ['-v', 'error', ...cut(from, to), '-i', file, '-vn', '-af', `aformat=sample_rates=16000:channel_layouts=mono${drop(from, 16000)}`, '-ac', '1', '-ar', '16000', wav])
    await run('rhubarb', ['-q', '-r', 'phonetic', '-f', 'json', '--extendedShapes', 'GHX', '-o', json, wav])
    const j = JSON.parse(await fs.readFile(json, 'utf8')) as { mouthCues: { start: number; end: number; value: Viseme }[] }
    return j.mouthCues.map((c) => ({ start: c.start + from, end: c.end + from, v: c.value }))
  } finally { await fs.rm(dir, { recursive: true, force: true }) }
}

// ---------- Export ----------
const ENC: Record<string, (q: ExportOpts['quality']) => string[]> = {
  h264_nvenc: (q) => ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', q === 'bagus' ? '18' : '23', '-b:v', '0'],
  h264_amf: (q) => ['-c:v', 'h264_amf', '-quality', q === 'bagus' ? 'quality' : 'balanced', '-rc', 'cqp', '-qp_i', q === 'bagus' ? '17' : '22', '-qp_p', q === 'bagus' ? '19' : '24'],
  h264_qsv: (q) => ['-c:v', 'h264_qsv', '-global_quality', q === 'bagus' ? '18' : '23'],
  libx264: (q) => ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', q === 'bagus' ? 'medium' : 'veryfast', '-crf', q === 'bagus' ? '17' : '21'],
}
let chosen: string | null = null
/** Pakai encoder kartu grafis yang benar-benar jalan di komputer ini; kalau tidak ada, pakai CPU. */
export async function pickEncoder(): Promise<string> {
  if (chosen) return chosen
  for (const e of ['h264_nvenc', 'h264_amf', 'h264_qsv']) {
    try { await run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=s=640x360:r=24:d=0.3', '-pix_fmt', 'yuv420p', ...ENC[e]('bagus'), '-f', 'null', '-']); return (chosen = e) } catch { /* coba berikutnya */ }
  }
  return (chosen = 'libx264')
}

/** Argumen FFmpeg untuk menumpuk potongan suara di posisinya masing-masing. */
function mixGraph(clips: ExportClip[], first: number) {
  const inputs: string[] = [], graph: string[] = []
  clips.forEach((c, i) => {
    const d = Math.max(0, Math.round(c.start * 48000)) // jeda dihitung per sampel, jadi tidak ada pembulatan
    inputs.push(...cut(c.in, c.in + c.dur), '-i', c.file)
    graph.push(`[${i + first}:a]aformat=sample_rates=48000:channel_layouts=stereo${drop(c.in, 48000)},volume=${c.gain}${d ? `,adelay=${d}S:all=1` : ''}[a${i}]`)
  })
  return { inputs, graph, out: `${clips.map((_, i) => `[a${i}]`).join('')}amix=inputs=${clips.length}:normalize=0:duration=longest,` }
}
const GROUP = 24
/** Film dengan ratusan potongan suara dicampur bertahap, karena panjang perintah di Windows terbatas. */
export async function premix(clips: ExportClip[], dir: string): Promise<ExportClip[]> {
  let list = [...clips].sort((a, b) => a.start - b.start), n = 0
  while (list.length > GROUP) {
    const next: ExportClip[] = []
    for (let i = 0; i < list.length; i += GROUP) {
      const g = list.slice(i, i + GROUP), t0 = g[0].start, dur = Math.max(...g.map((c) => c.start + c.dur)) - t0, file = path.join(dir, `campur-${n++}.wav`), m = mixGraph(g.map((c) => ({ ...c, start: c.start - t0 })), 0)
      await run('ffmpeg', ['-y', '-v', 'error', ...m.inputs, '-filter_complex', [...m.graph, `${m.out}anull[a]`].join(';'), '-map', '[a]', '-c:a', 'pcm_f32le', '-rf64', 'auto', file])
      next.push({ file, start: t0, gain: 1, in: 0, dur })
    }
    list = next
  }
  return list
}
/** MP3 dipindah ke wadah M4A tanpa mengubah suaranya, supaya posisi di tengah file selalu tepat. */
export const remux = (src: string, dst: string) => run('ffmpeg', ['-y', '-v', 'error', '-i', src, '-map', '0:a:0', '-c', 'copy', '-f', 'mp4', dst])

export function exportArgs(o: ExportOpts, enc: string): string[] {
  const dur = o.frames / o.fps
  const a = ['-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', o.nv12 ? 'nv12' : 'rgba', '-s', `${o.w}x${o.h}`, '-r', String(o.fps), '-i', 'pipe:0']
  const mix = mixGraph(o.clips, 1), fc = mix.graph
  a.push(...mix.inputs)
  fc.unshift(o.nv12 ? '[0:v]setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709,format=nv12[v]' : '[0:v]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v]')
  if (o.clips.length) fc.push(`${mix.out}alimiter=limit=0.97:level=0,apad,atrim=0:${dur.toFixed(4)}[a]`)
  a.push('-filter_complex', fc.join(';'), '-map', '[v]')
  if (o.clips.length) a.push('-map', '[a]', '-c:a', 'aac', '-b:a', '192k')
  a.push(...ENC[enc](o.quality), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', '-t', dur.toFixed(4), '-f', 'mp4', o.out)
  return a
}

export class Exporter {
  private p: ChildProcessWithoutNullStreams
  private err = ''
  private done: Promise<void>
  private failed: Error | null = null
  constructor(private o: ExportOpts, private tmp: string, enc: string) {
    this.p = spawn(tool('ffmpeg'), exportArgs({ ...o, out: tmp }, enc), { windowsHide: true })
    this.p.stderr.on('data', (b) => { this.err = (this.err + b).slice(-3000) })
    this.p.stdin.on('error', () => {})
    this.done = new Promise((ok, no) => {
      this.p.on('error', no)
      this.p.on('close', (c) => { if (c === 0) ok(); else { this.failed = new Error('Export gagal: ' + (this.err.trim().split('\n').slice(-2).join(' ') || `ffmpeg berhenti (${c})`)); no(this.failed) } })
    })
    this.done.catch(() => {})
  }
  frame(b: Uint8Array): Promise<void> {
    if (this.failed) return Promise.reject(this.failed)
    if (this.p.stdin.write(b)) return Promise.resolve()
    return Promise.race([new Promise<void>((r) => this.p.stdin.once('drain', r)), this.done])
  }
  async finish() {
    this.p.stdin.end(); await this.done
    await fs.rename(this.tmp, this.o.out)
    if (this.o.srt !== undefined) await fs.writeFile(this.o.out.replace(/\.mp4$/i, '') + '.srt', '\ufeff' + this.o.srt)
    return (await fs.stat(this.o.out)).size
  }
  async cancel() { this.p.kill(); await this.done.catch(() => {}); await fs.rm(this.tmp, { force: true }).catch(() => {}) }
}
