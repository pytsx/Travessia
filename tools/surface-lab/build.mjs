import { build } from 'esbuild'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
const {
  outputFiles: [bundle],
} = await build({
  entryPoints: ['tools/surface-lab/preview.js'],
  write: false,
  bundle: true,
  minify: true,
  target: 'es2022',
  format: 'iife',
  loader: { '.gz': 'binary', '.webp': 'dataurl' },
})
const license = readFileSync('node_modules/three/LICENSE', 'utf8')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
const html = readFileSync('tools/surface-lab/panel.html', 'utf8')
  .replace('<!--license-->', () => license)
  .replace('/*bundle*/', () => bundle.text.replace(/<\/script/gi, '<\\/script'))
mkdirSync('dist', { recursive: true })
writeFileSync('dist/Travessia-Materiais.html', html)
