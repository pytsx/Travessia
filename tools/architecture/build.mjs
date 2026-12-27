import { build } from 'esbuild'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
const {
  outputFiles: [bundle],
} = await build({
  entryPoints: ['tools/architecture/view.js'],
  bundle: true,
  minify: true,
  write: false,
  target: 'es2022',
  format: 'iife',
  loader: { '.webp': 'dataurl' },
  define: { __TEST__: 'false' },
})
const licenses = ['node_modules/three/LICENSE', 'engine/licenses/PolyHaven-Terrain.txt']
  .map((path) => readFileSync(path, 'utf8'))
  .join('\n\n')
const html = readFileSync('tools/architecture/shell.html', 'utf8')
  .replace('<!--licenses-->', () => licenses.replaceAll('&', '&amp;').replaceAll('<', '&lt;'))
  .replace(
    '<!--bundle-->',
    () => '<script>' + bundle.text.replace(/<\/script/gi, '<\\/script') + '</script>',
  )
mkdirSync('dist', { recursive: true })
writeFileSync('dist/Travessia-Arquitetura.html', html)
console.log('Travessia-Arquitetura.html', Buffer.byteLength(html), 'bytes')
