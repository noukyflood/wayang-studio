import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, shell } from 'electron'
import { createReadStream, existsSync, promises as fs } from 'fs'
import os from 'os'
import path from 'path'
import { Readable } from 'stream'
import { alignText, phonesToCues } from '../shared/align'
import type { ExportOpts, ImportedFile, OpenProject, ProjectInfo } from '../shared/api'
import type { Project } from '../shared/types'
import { computePeaks, decode, Exporter, pickEncoder, premix, remux, rhubarb, setToolRoot } from './tools'

const HOME = process.env.WAYANG_HOME // hanya untuk tes otomatis
if (HOME) app.setPath('userData', path.join(HOME, 'appdata'))
setToolRoot(app.isPackaged ? process.resourcesPath : path.join(__dirname, '..'))
protocol.registerSchemesAsPrivileged([{ scheme: 'proj', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }])
if (!app.requestSingleInstanceLock()) app.quit()

let win: BrowserWindow | null = null
let dir: string | null = null
let exporter: Exporter | null = null, starting = false, mixDir: string | null = null // folder sementara untuk campuran suara
const clearMix = async () => { const d = mixDir; mixDir = null; if (d) await fs.rm(d, { recursive: true, force: true }).catch(() => {}) }
const projectsRoot = () => (HOME ? path.join(HOME, 'projects') : path.join(app.getPath('documents'), 'Wayang Studio'))
const motionFile = () => path.join(app.getPath('userData'), 'gerakan.json')
const recentFile = () => path.join(app.getPath('userData'), 'recent.json')

/** Semua akses file dari tampilan dibatasi ke folder project yang sedang terbuka. */
function inside(rel: string): string {
  if (!dir) throw new Error('Belum ada project yang terbuka.')
  const p = path.resolve(dir, rel)
  if (!p.startsWith(path.resolve(dir) + path.sep)) throw new Error('Lokasi file di luar project.')
  return p
}
const safeName = (s: string) => s.normalize('NFKD').replace(/[^\w\- .]+/g, '').replace(/\s+/g, '-').replace(/^[.\-]+|[.\-]+$/g, '').slice(0, 60) || 'file'

const MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4' }
async function serve(req: Request): Promise<Response> {
  try {
    const p = inside(decodeURIComponent(new URL(req.url).pathname).slice(1))
    const size = (await fs.stat(p)).size
    const h: Record<string, string> = { 'content-type': MIME[path.extname(p).toLowerCase()] ?? 'application/octet-stream', 'access-control-allow-origin': '*', 'accept-ranges': 'bytes' }
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') ?? '')
    if (m && size) { // audio butuh ini supaya bisa diputar dari tengah
      const a = m[1] ? +m[1] : Math.max(0, size - +m[2]), b = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1
      if (a >= size) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } })
      return new Response(Readable.toWeb(createReadStream(p, { start: a, end: b })) as ReadableStream, { status: 206, headers: { ...h, 'content-range': `bytes ${a}-${b}/${size}`, 'content-length': String(b - a + 1) } })
    }
    return new Response(new Uint8Array(await fs.readFile(p)), { headers: h })
  } catch { return new Response('tidak ada', { status: 404 }) }
}

async function readRecent(): Promise<string[]> { try { return JSON.parse(await fs.readFile(recentFile(), 'utf8')) } catch { return [] } }
async function remember(d: string) {
  const r = [d, ...(await readRecent()).filter((x) => x !== d)].slice(0, 30)
  await fs.mkdir(path.dirname(recentFile()), { recursive: true }); await fs.writeFile(recentFile(), JSON.stringify(r))
}
async function load(d: string): Promise<OpenProject> {
  const f = path.join(d, 'project.json')
  if (!existsSync(f) && !existsSync(f + '.bak')) throw new Error('Folder ini bukan project Wayang Studio (project.json tidak ada).')
  let project: Project, recovered = false
  try { project = JSON.parse(await fs.readFile(f, 'utf8')) } catch { project = JSON.parse(await fs.readFile(f + '.bak', 'utf8')); recovered = true }
  if (project.version !== 1) throw new Error('Project ini dibuat dengan versi aplikasi yang lebih baru.')
  dir = d; await remember(d)
  return { dir: d, project, recovered }
}
// Tulis ke file sementara dulu lalu ganti nama, supaya project tidak rusak kalau listrik mati saat menyimpan
let saving: Promise<void> = Promise.resolve()
function save(json: string): Promise<void> {
  const f = inside('project.json')
  saving = saving.catch(() => {}).then(async () => {
    await fs.writeFile(f + '.tmp', json)
    if (existsSync(f)) await fs.copyFile(f, f + '.bak')
    await fs.rename(f + '.tmp', f)
  })
  return saving
}
async function freeName(folder: string, base: string, ext: string) {
  let n = base, i = 2
  while (existsSync(path.join(folder, n + ext))) n = `${base}-${i++}`
  return n + ext
}

const handlers: Record<string, (...a: any[]) => Promise<unknown>> = {
  async listProjects(): Promise<ProjectInfo[]> {
    const found = new Set(await readRecent())
    try { for (const d of await fs.readdir(projectsRoot())) found.add(path.join(projectsRoot(), d)) } catch { /* folder belum ada */ }
    const out: ProjectInfo[] = []
    for (const d of found) try { const st = await fs.stat(path.join(d, 'project.json')); out.push({ dir: d, name: path.basename(d), modified: st.mtimeMs }) } catch { /* sudah dihapus/dipindah */ }
    return out.sort((a, b) => b.modified - a.modified)
  },
  async createProject(p: Project): Promise<OpenProject> {
    await fs.mkdir(projectsRoot(), { recursive: true })
    const d = path.join(projectsRoot(), await freeName(projectsRoot(), safeName(p.name), ''))
    await fs.mkdir(path.join(d, 'assets'), { recursive: true })
    dir = d; await save(JSON.stringify(p)); await remember(d)
    return { dir: d, project: p }
  },
  async openProject(d?: string) {
    if (!d) {
      const r = await dialog.showOpenDialog(win!, { title: 'Buka folder project', properties: ['openDirectory'], defaultPath: projectsRoot() })
      if (r.canceled) return null
      d = r.filePaths[0]
    }
    return load(d)
  },
  saveProject: (json: string) => save(json),
  async importFiles(kind: 'image' | 'audio', paths?: string[]): Promise<ImportedFile[]> {
    const ext = kind === 'image' ? ['png', 'jpg', 'jpeg', 'webp', 'svg'] : ['mp3', 'wav', 'm4a', 'ogg']
    if (!paths) {
      const r = await dialog.showOpenDialog(win!, { title: kind === 'image' ? 'Pilih gambar' : 'Pilih audio', properties: ['openFile', 'multiSelections'], filters: [{ name: kind === 'image' ? 'Gambar' : 'Audio', extensions: ext }] })
      if (r.canceled) return []
      paths = r.filePaths
    }
    const out: ImportedFile[] = [], folder = inside('assets')
    await fs.mkdir(folder, { recursive: true })
    for (const p of paths) {
      const e = path.extname(p).toLowerCase()
      if (!ext.includes(e.slice(1))) throw new Error(`Format ${e || 'file ini'} belum didukung. Pakai ${ext.join(', ')}.`)
      const base = safeName(path.basename(p, path.extname(p)))
      let file = await freeName(folder, base, e === '.mp3' ? '.m4a' : e)
      if (e !== '.mp3') await fs.copyFile(p, path.join(folder, file))
      else try { await remux(p, path.join(folder, file)) } catch { await fs.rm(path.join(folder, file), { force: true }); file = await freeName(folder, base, e); await fs.copyFile(p, path.join(folder, file)) }
      const rel = 'assets/' + file
      out.push({ file: rel, name: path.basename(p, path.extname(p)), duration: kind === 'audio' ? (await peaks(rel)).duration : undefined })
    }
    return out
  },
  async writeAsset(name: string, data: Uint8Array | string) {
    const e = path.extname(name), folder = inside('assets')
    if (!['.png', '.svg'].includes(e)) throw new Error('Jenis file tidak didukung.')
    await fs.mkdir(folder, { recursive: true })
    const file = `${safeName(path.basename(name, e))}-${Math.random().toString(36).slice(2, 8)}${e}`
    await fs.writeFile(path.join(folder, file), data)
    return 'assets/' + file
  },
  async peaks(file: string) { const p = await peaks(file); return { rate: 100, data: p.data } },
  async lipsync(file: string, text?: string, from = 0, to?: number) {
    const p = inside(file)
    if (!text?.trim()) return { cues: await rhubarb(p, from, to), source: 'rhubarb' }
    const r = alignText(await decode(p, 16000, from, to), text), move = <T extends { start: number; end: number }>(x: T): T => ({ ...x, start: +(x.start + from).toFixed(3), end: +(x.end + from).toFixed(3) })
    return { cues: phonesToCues(r.phones).map(move), source: 'teks', words: r.words.map(move) }
  },
  async chooseExport(name: string) {
    if (HOME) return path.join(HOME, safeName(name) + '.mp4')
    const r = await dialog.showSaveDialog(win!, { title: 'Simpan video', defaultPath: path.join(app.getPath('videos'), safeName(name) + '.mp4'), filters: [{ name: 'Video MP4', extensions: ['mp4'] }] })
    return r.canceled ? null : r.filePath
  },
  async exportStart(o: ExportOpts) {
    if (exporter || starting) throw new Error('Export lain masih berjalan.')
    starting = true
    try {
      const enc = await pickEncoder(); mixDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wayang-'))
      const clips = await premix(o.clips.map((c) => ({ ...c, file: inside(c.file) })), mixDir)
      exporter = new Exporter({ ...o, clips }, o.out + '.sebagian', enc)
      return { encoder: enc }
    } catch (e) { await clearMix(); throw e } finally { starting = false }
  },
  async exportFrame(b: Uint8Array) { if (!exporter) throw new Error('Export sudah berhenti.'); await exporter.frame(b) },
  async exportFinish() { const e = exporter!; try { return { size: await e.finish() } } finally { exporter = null; await clearMix() } },
  async exportCancel() { const e = exporter; exporter = null; await e?.cancel(); await clearMix() },
  // Gerakan buatan sendiri disimpan di luar project supaya bisa dipakai di semua project
  async loadMotions() { try { return await fs.readFile(motionFile(), 'utf8') } catch { return '[]' } },
  async saveMotions(json: string) { JSON.parse(json); await fs.mkdir(path.dirname(motionFile()), { recursive: true }); await fs.writeFile(motionFile() + '.tmp', json); await fs.rename(motionFile() + '.tmp', motionFile()) },
  async showFile(p: string) { shell.showItemInFolder(p) },
}
const peakCache = new Map<string, Promise<{ data: Uint8Array; duration: number }>>()
function peaks(rel: string) {
  const p = inside(rel)
  let r = peakCache.get(p)
  if (!r) { r = computePeaks(p); peakCache.set(p, r); r.catch(() => peakCache.delete(p)) }
  return r
}

app.whenReady().then(() => {
  protocol.handle('proj', serve)
  for (const [n, h] of Object.entries(handlers)) ipcMain.handle(n, (_e, ...a) => h(...a))
  Menu.setApplicationMenu(null)
  win = new BrowserWindow({
    width: 1500, height: 920, minWidth: 1080, minHeight: 680, show: false, backgroundColor: '#23262b', title: 'Wayang Studio',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
  })
  win.once('ready-to-show', () => { if (!HOME) win!.maximize(); win!.show() })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.on('before-input-event', (_e, i) => { if (i.type === 'keyDown' && i.key === 'F12') win!.webContents.toggleDevTools() })
  win.loadFile(path.join(__dirname, 'ui', 'index.html'))
})
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })
app.on('window-all-closed', () => { exporter?.cancel(); app.quit() })
