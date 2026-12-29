// Tes alur di aplikasi asli lewat klik yang sama seperti pengguna. Semua bagian jalan bersamaan.
// node scripts/e2e.mjs <folder bahan> <folder hasil> <teks dialog>
import { _electron } from 'playwright-core'
import { existsSync, readFileSync, readdirSync, rmSync, mkdirSync } from 'fs'
import path from 'path'
const mat = path.resolve(process.argv[2]), out = path.resolve(process.argv[3]), TEXT = process.argv[4] ?? '', LIMIT = 70000

async function session(id, fn) {
  const t0 = Date.now(), home = path.join(out, 'home-' + id), log = [], errors = []
  rmSync(home, { recursive: true, force: true }); mkdirSync(home, { recursive: true })
  const app = await _electron.launch({ ...(process.env.WAYANG_EXE ? { executablePath: process.env.WAYANG_EXE, args: [] } : { args: ['.'] }), env: { ...process.env, WAYANG_HOME: home }, timeout: 20000 })
  const kill = setTimeout(() => { log.push('GAGAL lewat batas waktu'); process.exitCode = 1; app.process().kill() }, LIMIT)
  const page = await app.firstWindow(); page.setDefaultTimeout(10000)
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  const T = {
    page, home, log: (m) => log.push('      ' + m), shot: (n) => page.screenshot({ path: path.join(out, `${id}-${n}.png`) }),
    pick: (f) => app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }) }, path.join(mat, f)),
    ok: (c, m) => { log.push((c ? 'OK    ' : 'GAGAL ') + m); if (!c) process.exitCode = 1 },
    saved: async () => { await page.getByText('Tersimpan', { exact: true }).waitFor(); const d = path.join(home, 'projects'); return JSON.parse(readFileSync(path.join(d, readdirSync(d)[0], 'project.json'), 'utf8')) },
    handle: (n) => page.evaluate((n) => window.__handles?.().find((h) => h.label === n) ?? null, n),
    drag: async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 }); await page.mouse.move(x1, y1, { steps: 4 }); await page.mouse.up() },
    addBg: async () => { await T.pick('jalan malam.png'); await page.locator('.library .sec').nth(1).getByRole('button', { name: 'Gambar', exact: true }).click(); await page.locator('.thumbs img').first().waitFor() },
    addChar: () => page.locator('.library').getByRole('button', { name: 'Tokoh', exact: true }).click(),
  }
  try { await page.getByLabel('Judul').fill('Tes Alur'); await T.shot('0-home'); await page.getByRole('button', { name: 'Buat project' }).click(); await fn(T) } catch (e) { log.push('GAGAL ' + e.message.split('\n').slice(0, 5).join('\n')); process.exitCode = 1; await T.shot('gagal').catch(() => {}) }
  clearTimeout(kill); if (errors.length) { log.push('ERROR KONSOL: ' + [...new Set(errors)].slice(0, 6).join('\n')); process.exitCode = 1 }
  await Promise.race([app.close(), new Promise((r) => setTimeout(r, 4000))]).catch(() => {}); console.log(`== ${id} (${((Date.now() - t0) / 1000).toFixed(0)} detik)\n` + log.join('\n'))
}
const actor = (p, n) => p.scenes[0].layers.find((l) => l.type === 'actor' && (!n || l.name === n))

async function animasi({ page, ok, shot, pick, saved, handle, drag, addBg, addChar, home, log }) {
  await pick('dialog.mp3'); await page.getByRole('button', { name: 'MP3 / WAV' }).click(); await page.getByPlaceholder(/Tempel naskah/).waitFor()
  await addBg(); await addChar(); await page.getByRole('button', { name: 'Bima' }).click(); await page.getByRole('heading', { name: 'Sudut' }).waitFor(); await page.waitForTimeout(600); await shot('1-tokoh')
  await page.locator('.tl-names .nm').first().click(); await page.getByPlaceholder(/Tempel naskah/).fill(TEXT); await page.getByRole('button', { name: 'Buat lipsync' }).click(); await page.getByText(/Lipsync Bima selesai/).waitFor()
  await page.locator('.nmain', { hasText: 'Bima' }).click(); for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowRight')
  await page.locator('.views button').nth(1).click(); await page.locator('.faces button', { hasText: 'Marah' }).click(); let a = actor(await saved())
  ok(a.tracks.mouth.length > 40, `lipsync: ${a.tracks.mouth.length} keyframe mulut`); ok(a.tracks.view.some((k) => k.f === 60 && k.view === 'quarter'), 'sudut 3/4 di frame 60'); ok(a.tracks.emotion.some((k) => k.f === 60 && k.emo === 'marah'), 'emosi marah di frame 60')
  const st = await page.locator('.stage').boundingBox(), h = await handle('Tangan kanan'); ok(!!h, 'titik kendali tangan ada'); await drag(h.x, h.y, h.x - st.height * 0.1, h.y - st.height * 0.22)
  a = actor(await saved()); const pk = a.tracks.pose.find((k) => k.f === 60); ok(pk && Math.abs(pk.r.armR ?? 0) > 5 && Math.abs(pk.r.foreR ?? 0) > 5, 'tarik tangan memutar lengan atas dan bawah'); ok(a.tracks.pose.some((k) => k.f === 59), 'pose lama ditahan sampai sudut berganti'); await shot('2-pose')
  await page.keyboard.press('Control+z'); ok(!actor(await saved()).tracks.pose.some((k) => k.f === 60), 'undo membatalkan satu drag penuh'); await page.keyboard.press('Control+y')
  await page.locator('.tl-names .nm', { hasText: 'Kamera' }).click(); const cx = st.x + st.width / 2, cy = st.y + st.height / 2; await page.mouse.move(cx, cy); for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -120)
  await drag(cx, cy, cx, cy + 90); ok((await saved()).scenes[0].camera.some((k) => k.f === 60 && k.zoom > 1.3), 'zoom kamera jadi keyframe'); await shot('3-kamera')
  await page.keyboard.press('Home'); await page.keyboard.press('Space'); await page.waitForTimeout(2500); const f = +/frame (\d+)/.exec(await page.locator('.tc').innerText())[1]; await page.keyboard.press('Space'); ok(f > 48 && f < 72, `pemutaran 2,5 detik sampai frame ${f} (ideal 60)`)
  await page.getByRole('button', { name: 'Export MP4' }).click(); const t = Date.now(); await page.getByRole('button', { name: /Pilih lokasi/ }).click(); await page.getByText('Video selesai.').waitFor({ timeout: 40000 }); log(`export 13,3 detik video: ${((Date.now() - t) / 1000).toFixed(1)} detik`); await shot('4-export'); ok(existsSync(path.join(home, 'Tes-Alur.mp4')), 'file MP4 dibuat')
}
async function wayang({ page, ok, shot, pick, saved, addBg, addChar }) {
  await addBg(); await addChar(); await page.getByPlaceholder('Nama tokoh').fill('Pak Karman'); await page.getByRole('button', { name: 'Buat wayang' }).click(); await pick('lembar karakter.png')
  const step = (n) => page.locator('.rig-steps button', { hasText: n }).click()
  for (const [i, v] of ['Depan', '3/4', 'Samping', 'Belakang'].entries()) {
    if (i) await page.getByRole('tab', { name: v }).click()
    await page.getByRole('button', { name: 'Pilih gambar' }).click(); await page.getByText(/Ada 4 figur/).waitFor(); if (!i) await shot('1-figur')
    if (i === 1) { // sisa latar putih di antara kaki
      const b = await page.locator('.rig-canvas canvas').boundingBox(), clip = { x: b.x + b.width * 0.3925 - 1, y: b.y + b.height * 0.756 - 1, width: 3, height: 3 }, before = await page.screenshot({ clip })
      await page.getByRole('button', { name: 'Buang sisa latar' }).click(); await page.mouse.click(clip.x + 1, clip.y + 1); await page.waitForTimeout(300); await shot('1-sisa')
      ok(!before.equals(await page.screenshot({ clip })) && await page.getByRole('button', { name: 'Batalkan satu' }).isVisible() && await page.getByRole('button', { name: 'Buang sisa latar' }).getAttribute('aria-pressed') === 'true', 'sisa latar terbuang dengan klik'); await page.getByRole('button', { name: 'Buang sisa latar' }).click()
    }
    await step('Sendi'); await page.waitForTimeout(120); await shot(`2-sendi-${i}`); await step('Potongan'); await page.locator('.parts li').nth(9).waitFor()
    if (!i) { await page.locator('.parts .pn', { hasText: 'Lengan atas kanan' }).click(); await page.waitForTimeout(120); await shot('3-potongan') }
    if (i < 3) { await step('Wajah'); await page.waitForTimeout(150); if (i < 2) await shot(`4-wajah-${i}`) }
    await step('Tes gerak'); await page.waitForTimeout(400); await shot(`5-gerak-${i}`); await page.getByRole('button', { name: 'Simpan sudut' }).click(); await page.getByText(`Sudut ${v} tersimpan`).waitFor()
  }
  await page.getByRole('button', { name: 'Selesai' }).click(); await page.locator('.cbtn', { hasText: 'Pak Karman' }).click(); await page.waitForTimeout(700); await shot('6-panggung')
  ok(Object.keys((await saved()).characters[0].views).length === 4, 'wayang dari gambar punya 4 sudut')
  await page.locator('.cbtn + div').getByRole('button', { name: /Atur wayang/ }).click(); await page.locator('.parts li').nth(9).waitFor(); await page.waitForTimeout(300); await shot('7-buka-lagi'); ok(await page.getByRole('button', { name: 'Simpan sudut' }).isDisabled(), 'wayang tersimpan bisa dibuka lagi')
}
// Tahap produksi: dua tokoh berdialog, beberapa adegan, bidikan kamera, putar dan export satu film
async function produksi({ page, ok, shot, pick, saved, drag, addBg, addChar, home, log }) {
  const btn = (n, exact = true) => page.getByRole('button', { name: n, exact }), scenes = async () => (await saved()).scenes, cam = () => page.locator('.tl-names .nm', { hasText: 'Kamera' }).click()
  await page.evaluate(() => { const A = window.Audio; window.__au = []; window.Audio = function (u) { const e = new A(u); window.__au.push(e); return e } }) // catat pemutar suara
  await pick('dialog.mp3'); await btn('MP3 / WAV').click(); await page.getByPlaceholder(/Tempel naskah/).waitFor(); await addBg()
  for (const n of ['Bima', 'Sari']) { await addChar(); await btn(n).click(); await page.locator('.nmain', { hasText: n }).waitFor() }
  const w = TEXT.split(' '), cut = w.indexOf('Kisah'); await page.locator('.tl-names .nm').first().click()
  await page.getByPlaceholder(/Tempel naskah/).fill(`Bima: ${w.slice(0, 5).join(' ')}\nSari: ${w.slice(5, cut).join(' ')}\nNarator: ${w.slice(cut).join(' ')}`); await btn('Buat lipsync').click(); await page.getByText(/Lipsync Bima dan Sari selesai/).waitFor(); await shot('1-dialog')
  let [s] = await scenes(); const open = (n) => s.layers.find((l) => l.name === n).tracks.mouth, spans = (t) => t.flatMap((k, i) => (k.v !== 'X' ? [[k.f, t[i + 1]?.f ?? 1e9]] : [])), B = spans(open('Bima')), J = spans(open('Sari'))
  ok(B.length > 3 && J.length > 10 && B.at(-1)[1] <= J[0][0] + 3, `dialog terbagi: Bima selesai frame ${B.at(-1)[1]}, Sari mulai frame ${J[0][0]}`); const narr = J.at(-1)[1]; ok(narr < s.length - 40, `suara Narator tidak menggerakkan mulut (Sari selesai frame ${narr} dari ${s.length})`)
  await page.keyboard.press('Home'); for (let i = 0; i < 9; i++) await page.keyboard.press('Shift+ArrowRight'); await page.locator('body').press('s'); await page.locator('.shot').nth(1).waitFor(); let all = await scenes()
  ok(all.length === 2 && all[0].length === 90 && all[0].length + all[1].length === s.length && Math.abs(all[1].audio[0].in - 3.75) < 1e-6, 'potong di frame 90 jadi dua adegan bersambung'); ok(all[0].audio[0].text.startsWith('Bima:') && /^(Sari|Bima):/.test(all[1].audio[0].text), 'naskah ikut terbagi')
  await cam(); await page.locator('.inspector').getByRole('combobox').selectOption({ label: 'Sari' }); await btn('Close-up').click(); let c = (await scenes())[1].camera; ok(c[0].f === 0 && c[0].zoom > 1.8, `close-up Sari zoom ${c[0].zoom}`); await page.waitForTimeout(300); await shot('2-closeup')
  await btn('Mendekat').click(); c = (await scenes())[1].camera; ok(c.length === 2 && c[1].zoom > c[0].zoom * 1.2, 'gerak mendekat sampai akhir adegan')
  await page.locator('.nmain', { hasText: 'Sari' }).click(); await page.keyboard.press('Space'); await page.waitForTimeout(900); await page.keyboard.press('5'); await page.waitForTimeout(500); await page.keyboard.press('4'); await page.keyboard.press('Space')
  const emo = (await scenes())[1].layers.find((l) => l.name === 'Sari').tracks.emotion; ok(emo.some((k) => k.emo === 'takut' && k.f > 8) && emo.at(-1).emo === 'marah', 'emosi diganti lewat angka sambil memutar')
  await btn('Adegan').last().click(); await page.getByRole('menuitem', { name: /Lanjutan/ }).click(); all = await scenes(); ok(all.length === 3 && all[2].layers.length === 3 && !all[2].audio.length, 'adegan lanjutan membawa latar dan tokoh')
  await cam(); await btn('Semua tokoh').click(); await page.waitForTimeout(300); await btn('Hentakan').click(); await page.waitForTimeout(900); await shot('3-tiga-adegan')
  await page.locator('.shot').nth(2).dragTo(page.locator('.shot').nth(0)); ok((await scenes())[0].id === all[2].id, 'urutan adegan berubah dengan digeser'); await page.keyboard.press('Control+z'); ok((await scenes())[2].id === all[2].id, 'undo mengembalikan urutan')
  // putar melewati potongan
  await page.locator('.shot').nth(0).click(); await btn('Semua').click(); for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowRight')
  const run = await page.evaluate(async () => { const t = [], au = [], t0 = performance.now(); document.querySelector('.playbtn').click(); while (performance.now() - t0 < 3000) { await new Promise(requestAnimationFrame); t.push([performance.now() - t0, document.querySelector('.shot.on .cap b').textContent, +/frame (\d+)/.exec(document.querySelector('.tc').innerText)[1], window.__au.filter((e) => !e.paused).map((e) => [window.__au.indexOf(e), e.currentTime])]) } document.querySelector('.playbtn').click(); return t })
  const g = run.map(([t, n, f]) => [t, (n === '2' ? 90 : 0) + f]), gap = Math.max(...g.slice(1).map((x, i) => x[0] - g[i][0])), end = g.at(-1), back = g.slice(1).some((x, i) => x[1] < g[i][1] - 1)
  ok(run.at(-1)[1] === '2' && Math.abs(end[1] - 60 - end[0] * 0.024) < 6 && !back, `putar semua melewati potongan: frame ${end[1]} (ideal ${(60 + end[0] * 0.024).toFixed(0)}), jeda gambar terlama ${gap.toFixed(0)} ms`)
  const heard = run.filter((x) => x[0] > 400), one = heard.every((x) => x[3].length === 1), ids = new Set(heard.map((x) => x[3][0]?.[0])), off = Math.max(...heard.map(([, n, f, a]) => Math.abs((a[0]?.[1] ?? 99) - ((n === '2' ? 90 : 0) + f + 0.5) / 24)))
  ok(one && ids.size === 1 && off < 0.08, `suara tidak terputus di potongan, selisih gambar dan suara paling besar ${(off * 1000).toFixed(0)} ms`)
  // pangkas ujung rekaman di timeline
  await page.locator('.shot').nth(0).click(); await btn('Muat semua').click(); const cv = await page.locator('.timeline canvas').first().boundingBox(), row = await page.locator('.tl-names .nm').first().boundingBox(), a0 = (await scenes())[0].audio[0], y = row.y + row.height / 2
  const pxs = await page.evaluate(() => window.__tl?.()); const X = (f) => cv.x + (f - pxs.x) * pxs.pxf; await drag(X(90) - 1, y, X(60), y); let a1 = (await scenes())[0].audio[0]; ok(Math.abs(a1.out - 2.5) < 0.06 && !a1.in, `ujung akhir dipangkas ke ${a1.out?.toFixed(2)} detik`)
  await drag(X(0) + 2, y, X(12), y); a1 = (await scenes())[0].audio[0]; ok(a1.start > 9 && Math.abs(a1.in - a1.start / 24) < 0.01 && Math.abs(a1.out - 2.5) < 0.06, `ujung awal dipangkas ke ${a1.in?.toFixed(2)} detik, suara tetap di tempat`); await shot('5-pangkas'); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); ok(JSON.stringify((await scenes())[0].audio[0]) === JSON.stringify(a0), 'undo mengembalikan rekaman')
  await page.locator('.nmain', { hasText: 'Bima' }).click(); await page.keyboard.press('Control+c'); await page.locator('.shot').nth(2).click(); await page.keyboard.press('Control+v'); all = await scenes(); ok(all[2].layers.filter((l) => l.name === 'Bima').length === 2 && new Set(all.flatMap((x) => x.layers.map((l) => l.id))).size === all.reduce((q, x) => q + x.layers.length, 0), 'tokoh disalin ke adegan lain'); await page.keyboard.press('Control+z')
  await btn('Export MP4').click(); await shot('4-export'); const t = Date.now(); await page.getByRole('button', { name: /Pilih lokasi/ }).click(); await page.getByText('Video selesai.').waitFor({ timeout: 45000 }); const sum = (await scenes()).reduce((n, x) => n + x.length, 0); log(`export 3 adegan, ${(sum / 24).toFixed(1)} detik video: ${((Date.now() - t) / 1000).toFixed(1)} detik`); ok(existsSync(path.join(home, 'Tes-Alur.mp4')), `film ${sum} frame dibuat`)
}
// Tahap percepatan: gerakan siap pakai, suasana, subtitle, dan hasil exportnya
async function percepatan({ page, ok, shot, pick, saved, drag, handle, addBg, addChar, home, log }) {
  const btn = (n, exact = true) => page.getByRole('button', { name: n, exact }), row = (n) => page.locator('.tl-names .nm', { hasText: n }).first(), cur = async () => (await saved()).scenes[0], bima = () => page.locator('.nmain', { hasText: 'Bima' }).click(), at = async () => +/frame (\d+)/.exec(await page.locator('.tc').innerText())[1]
  await pick('dialog.mp3'); await btn('MP3 / WAV').click(); await page.getByPlaceholder(/Tempel naskah/).fill(TEXT); await addBg(); await addChar(); await btn('Bima').click(); await page.getByRole('heading', { name: 'Gerakan' }).waitFor()
  // gerakan disambung: jalan, duduk, lalu bicara
  await btn('Jalan').click(); let s = await cur(), a = s.layers.find((l) => l.name === 'Bima').tracks; ok(await at() === 72 && a.view.some((k) => k.view === 'side') && a.transform.at(-1).x - a.transform[0].x > 200, `jalan 3 detik maju ${(a.transform.at(-1).x - a.transform[0].x).toFixed(0)} satuan, playhead di ${await at()}`)
  await shot('1-jalan'); await page.keyboard.press('Home'); for (let i = 0; i < 2; i++) await page.keyboard.press('Shift+ArrowRight'); await page.waitForTimeout(200); await shot('1-langkah'); await page.keyboard.press('End'); await page.keyboard.press('Home'); for (let i = 0; i < 7; i++) await page.keyboard.press('Shift+ArrowRight'); for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowRight')
  const jenis = page.getByLabel('Jenis gerakan'); await jenis.selectOption('Duduk'); await btn('Duduk di kursi').click(); await page.waitForTimeout(150); await jenis.selectOption('Tangan'); await btn('Bicara').click(); s = await cur(); a = s.layers.find((l) => l.name === 'Bima').tracks; ok(a.pose.at(-1).hy > 100 && a.pose.length > 40, `duduk lalu bicara sambil duduk, ${a.pose.length} keyframe pose`); await shot('2-duduk')
  // simpan gerakan sendiri lalu pakai lagi
  await page.keyboard.press('Home'); await page.keyboard.press('i'); for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight'); await page.keyboard.press('o'); await jenis.selectOption('Buatan sendiri'); await page.getByPlaceholder('Nama gerakan').fill('Masuk pelan'); await btn('Simpan').click(); await btn('Masuk pelan').waitFor()
  ok(readdirSync(home, { recursive: true }).some((f) => String(f).endsWith('gerakan.json')), 'gerakan sendiri tersimpan di luar project'); await btn('Hapus').click(); await jenis.selectOption('Pindah')
  // suasana
  await row('Suasana').click(); await btn('Berjalan dengan senter').click(); s = await cur(); ok(s.fx.length === 4 && s.fx.find((x) => x.kind === 'senter').who === s.layers.find((l) => l.name === 'Bima').characterId, 'suasana siap pakai memasang 4 efek, senter dipegang Bima')
  await page.locator('.tl-names .nm', { hasText: 'Senter' }).click(); await page.keyboard.press('Home'); const legs = (p) => JSON.stringify(p.scenes[0].layers.find((l) => l.name === 'Bima').tracks.pose.filter((k) => k.f > 0 && k.f < 72).map((k) => [k.f, k.r.legL, k.r.shinL])), before = legs(await saved()); await btn('Angkat lengannya').click(); await page.waitForTimeout(400); const lift = await saved(); ok(legs(lift) === before && lift.scenes[0].layers.find((l) => l.name === 'Bima').tracks.pose.every((k) => k.r.armR < -30), 'lengan terangkat sambil jalan, langkah tidak berubah'); await shot('3-senter')
  for (const n of ['Hujan', 'Kabut', 'Petir', 'Butiran film']) await btn(n).click(); await page.waitForTimeout(300); await shot('4-badai'); await page.getByRole('button', { name: 'Suasana tampil' }).click(); await page.waitForTimeout(200); await shot('4-tanpa'); await page.getByRole('button', { name: 'Suasana disembunyikan' }).click()
  await btn('Lampu').click(); await page.waitForTimeout(200); const h = await handle('Lampu'); await drag(h.x, h.y, h.x + 60, h.y - 20); s = await cur(); const lamp = s.fx.find((x) => x.kind === 'lampu'); ok(lamp.x > 40, `lampu digeser di panggung ke x ${lamp.x}`); await page.keyboard.press('Delete'); ok(!(await cur()).fx.some((x) => x.kind === 'lampu'), 'Delete menghapus efek terpilih')
  // subtitle
  await page.locator('.tl-names .nm').first().click(); await btn('Buat subtitle').click(); await page.getByText(/subtitle dibuat/).waitFor({ timeout: 20000 }); s = await cur(); ok(s.subs.length >= 4 && s.subs[0].text === 'Salah satunya bernama Alas Windu.', `${s.subs.length} subtitle: ${s.subs.map((x) => `${(x.a / 24).toFixed(1)} "${x.text}"`).join(' | ')}`)
  await page.getByLabel('Warnai kata yang sedang diucapkan').check(); await btn('Muat semua').click(); const cv = await page.locator('.timeline canvas').first().boundingBox(), r = await row('Subtitle').boundingBox(), y = r.y + r.height / 2, v = await page.evaluate(() => window.__tl()), X = (f) => cv.x + (f - v.x) * v.pxf, q = s.subs[0]
  await page.mouse.click(X((q.a + q.b) / 2), y); await page.waitForTimeout(250); await shot('5-subtitle'); await drag(X(q.b) - 2, y, X(q.b - 10), y); s = await cur(); ok(Math.abs(s.subs[0].b - (q.b - 10)) <= 2 && s.subs[0].a === q.a, 'ujung subtitle ditarik di timeline'); await page.keyboard.press('Control+z')
  await page.getByLabel('Teks subtitle').fill('Salah satunya: Alas Windu.'); await page.keyboard.press('Escape'); ok((await cur()).subs[0].text === 'Salah satunya: Alas Windu.', 'teks subtitle diubah')
  // kecepatan dengan semua efek
  await page.locator('.stage').click({ position: { x: 5, y: 200 } }).catch(() => {}); await page.keyboard.press('Home'); const run = await page.evaluate(async () => { const t0 = performance.now(), t = []; document.querySelector('.playbtn').click(); while (performance.now() - t0 < 2500) { await new Promise(requestAnimationFrame); t.push(performance.now()) } document.querySelector('.playbtn').click(); return Math.max(...t.slice(5).map((x, i, z) => (i ? x - z[i - 1] : 0))) }); const f = await at(); ok(f > 50 && f < 68, `diputar 2,5 detik dengan ${(await cur()).fx.length} efek sampai frame ${f} (ideal 60), jeda terlama ${run.toFixed(0)} ms`)
  // potong lalu export dengan .srt
  await page.keyboard.press('Home'); for (let i = 0; i < 10; i++) await page.keyboard.press('Shift+ArrowRight'); await page.keyboard.press('s'); await page.locator('.shot').nth(1).waitFor()
  await btn('Export MP4').click(); await page.getByLabel('Simpan juga file subtitle .srt').check(); await shot('6-export'); const t = Date.now(); await page.getByRole('button', { name: /Pilih lokasi/ }).click(); await page.getByText('Video selesai.').waitFor({ timeout: 45000 }); log(`export 13,3 detik video dengan efek dan subtitle: ${((Date.now() - t) / 1000).toFixed(1)} detik`)
  const srt = readFileSync(path.join(home, 'Tes-Alur.srt'), 'utf8'); ok(srt.includes('Salah satunya: Alas Windu.') && srt.trim().split(/\r?\n\r?\n/).length === s.subs.length, 'file .srt utuh walau adegan dipotong')
}
const only = process.argv[5]
await Promise.all(Object.entries({ animasi, wayang, produksi, percepatan }).filter(([n]) => !only || n === only).map(([n, f]) => session(n, f)))
process.exit(process.exitCode ?? 0)
