import { build } from 'esbuild'
import { copyFile } from 'node:fs/promises'

const production = { bundle: true, minify: true, define: { 'process.env.NODE_ENV': '"production"' } }
await Promise.all([
  build({
    ...production,
    platform: 'node',
    target: 'node24',
    format: 'cjs',
    entryPoints: { main: 'src/main/main.ts', preload: 'src/preload.ts' },
    external: ['electron'],
    outdir: 'dist',
    outExtension: { '.js': '.cjs' },
  }),
  build({
    ...production,
    entryPoints: ['src/renderer/index.tsx'],
    outfile: 'dist/app.js',
    jsx: 'automatic',
    target: 'chrome140',
  }),
])
await copyFile('src/index.html', 'dist/index.html')
