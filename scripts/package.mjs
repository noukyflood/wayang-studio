// Bungkus jadi aplikasi Windows yang bisa dipindah-pindah: release/Wayang Studio-win32-x64
// Kalau versi lama sedang dibuka, simpan ke folder lain: npm run package -- release/baru
import { packager } from '@electron/packager'
import { execFileSync } from 'child_process'
import { copyFileSync, existsSync, mkdirSync, realpathSync } from 'fs'
import path from 'path'
const ff = path.resolve('vendor/ffmpeg'), exe = path.join(ff, 'ffmpeg.exe')
if (!existsSync(exe)) { // salin dari ffmpeg yang terpasang di laptop ini
  const src = realpathSync(execFileSync('where', ['ffmpeg'], { encoding: 'utf8' }).split(/\r?\n/)[0].trim()); mkdirSync(ff, { recursive: true })
  const lic = path.join(path.dirname(src), '..', 'LICENSE'); if (existsSync(lic)) copyFileSync(lic, path.join(ff, 'LICENSE')); copyFileSync(src, exe)
}
const keep = /^\/(dist(\/.*)?|package\.json)?$/ // React dll. sudah menyatu di dist
const [dir] = await packager({ dir: '.', out: process.argv[2] ?? 'release', name: 'Wayang Studio', platform: 'win32', arch: 'x64', overwrite: true, asar: true, prune: false, ignore: (f) => f !== '' && !keep.test(f), extraResource: ['vendor'], quiet: true })
console.log('jadi: ' + dir)
