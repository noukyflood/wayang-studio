// Uji film panjang. node scripts/long.mjs <project hasil e2e> <folder kerja> <audio panjang> <jumlah adegan> <detik per adegan> [export]
import { _electron } from 'playwright-core'
import { cpSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import path from 'path'
const [src, work, audio, N, SEC, exp] = process.argv.slice(2), n = +N, home = path.resolve(work), dir = path.join(home, 'projects', 'Panjang'), log = (m) => console.log(m)
rmSync(home, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); cpSync(path.join(src, 'assets'), path.join(dir, 'assets'), { recursive: true }); copyFileSync(audio, path.join(dir, 'assets', 'panjang.m4a'))
const p = JSON.parse(readFileSync(path.join(src, 'project.json'), 'utf8')), len = Math.round(+SEC * p.fps), base = p.scenes; p.name = 'Panjang'
p.assets.push({ id: 'pj', name: 'panjang', kind: 'audio', file: 'assets/panjang.m4a', w: 0, h: 0, duration: 3600 })
let k = 0; const nid = () => 'x' + k++
p.scenes = Array.from({ length: n }, (_, i) => { const s = structuredClone(base[i % base.length]); s.id = nid(); s.name = `Adegan ${i + 1}`; s.length = len; s.layers.forEach((l) => { l.id = nid() })
  s.audio = [{ id: nid(), assetId: 'pj', name: 'panjang', start: 0, gain: 1, in: ((i * 37) % n) * +SEC, out: ((i * 37) % n) * +SEC + +SEC }]; return s }) // urutan diacak supaya potongan suara tidak bisa disatukan
writeFileSync(path.join(dir, 'project.json'), JSON.stringify(p)); log(`project.json ${(JSON.stringify(p).length / 1e6).toFixed(1)} MB, ${n} adegan, ${(n * len / p.fps / 60).toFixed(1)} menit`)
const app = await _electron.launch({ ...(process.env.WAYANG_EXE ? { executablePath: process.env.WAYANG_EXE, args: [] } : { args: ['.'] }), env: { ...process.env, WAYANG_HOME: home }, timeout: 20000 }), kill = setTimeout(() => { log('GAGAL lewat batas waktu'); app.process().kill(); process.exit(1) }, 85000)
const page = await app.firstWindow(); page.setDefaultTimeout(70000); page.on('pageerror', (e) => log('GAGAL ' + e.message)); page.on('console', (m) => { if (m.type() === 'error') log('GAGAL konsol: ' + m.text()) })
const mem = () => app.evaluate(({ app }) => app.getAppMetrics().map((m) => `${m.type} ${Math.round(m.memory.workingSetSize / 1024)}`).join(', '))
const frames = (ms) => page.evaluate((ms) => new Promise((done) => { const g = []; let a = performance.now(); const t0 = a, f = () => { const b = performance.now(); g.push(b - a); a = b; b - t0 < ms ? requestAnimationFrame(f) : done({ max: Math.max(...g), slow: g.filter((x) => x > 50).length, n: g.length }) }; requestAnimationFrame(f) }), ms)
const show = (t, f) => log(`${t}: jeda terlama ${f.max.toFixed(0)} ms, ${f.slow} dari ${f.n} frame di atas 50 ms`)
let t = Date.now(); await page.locator('.recent button', { hasText: 'Panjang' }).click(); await page.locator('.shot').first().waitFor(); log(`buka: ${Date.now() - t} ms`); await page.waitForTimeout(1500); show('diam', await frames(1500))
await page.getByRole('button', { name: 'Semua', exact: true }).click(); await page.keyboard.press('Space'); show('putar semua', await frames(6000)); await page.keyboard.press('Space')
await page.locator('.nmain', { hasText: 'Sari' }).click(); const b = await page.evaluate(() => window.__handles().find((h) => h.label === 'Tangan kanan')); await page.mouse.move(b.x, b.y); await page.mouse.down(); const g = frames(2500); for (let i = 0; i < 60; i++) { await page.mouse.move(b.x - i, b.y - i); await page.waitForTimeout(25) } show('tarik tangan', await g); await page.mouse.up()
const g2 = frames(3000); await page.waitForTimeout(100); show('simpan otomatis', await g2); log('memori (MB): ' + await mem())
if (exp) {
  await app.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }) }, path.join(home, 'Panjang.mp4'))
  await page.getByRole('button', { name: 'Export MP4' }).click(); t = Date.now(); await page.getByRole('button', { name: /Pilih lokasi/ }).click(); await page.getByText('Video selesai.').waitFor(); log(`export: ${((Date.now() - t) / 1000).toFixed(1)} detik, berkas ${existsSync(path.join(home, 'Panjang.mp4'))}`); log('memori (MB): ' + await mem())
}
clearTimeout(kill); await Promise.race([app.close(), new Promise((r) => setTimeout(r, 4000))]).catch(() => {}); process.exit(0)
