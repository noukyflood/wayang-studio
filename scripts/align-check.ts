// Cek manual alignment: node (lewat esbuild) align-check <raw f32 16k> <teks>
import { readFileSync } from 'fs'
import { alignText, phonesToCues, cuesToFrames } from '../src/shared/align'
const [, , file, text] = process.argv
const b = readFileSync(file)
const pcm = new Float32Array(b.buffer, b.byteOffset, b.length >> 2)
const t = performance.now()
const r = alignText(pcm, text)
console.log(`${(performance.now() - t).toFixed(0)} ms, audio ${r.duration.toFixed(2)} s`)
console.log(r.words.map((w) => `${w.text}[${w.start.toFixed(2)}-${w.end.toFixed(2)}]`).join(' '))
console.log(cuesToFrames(phonesToCues(r.phones), 24, r.duration).join(''))
