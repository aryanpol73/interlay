import { build } from 'esbuild'
await build({
  entryPoints: ['desktop/main.ts', 'desktop/preload.ts'],
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  outdir: 'build',
  outExtension: { '.js': '.cjs' },
  external: ['electron'],
})
