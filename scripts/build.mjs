import { build as vite } from 'vite'
import react from '@vitejs/plugin-react'
import { build } from 'esbuild'
const main = build({ entryPoints: { main: 'src/main/main.ts', preload: 'src/main/preload.ts' }, outdir: 'dist', outExtension: { '.js': '.cjs' }, bundle: true, platform: 'node', format: 'cjs', external: ['electron'], logLevel: 'warning' })
await Promise.all([main, vite({ root: 'src/renderer', base: './', plugins: [react()], logLevel: 'warn', build: { outDir: '../../dist/ui', emptyOutDir: true, chunkSizeWarningLimit: 2000 } })])
console.log('build selesai')
