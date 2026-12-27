import { build } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const test = process.argv.includes('--proof')
const {
  outputFiles: [script],
} = await build({
  entryPoints: ['tools/behavior/view.js'],
  bundle: true,
  write: false,
  minify: true,
  target: 'es2022',
  format: 'iife',
  define: { __TEST__: String(test) },
  loader: { '.gz': 'binary' },
})
const licenses = [
  'node_modules/three/LICENSE',
  'engine/licenses/Rapier.txt',
  'engine/licenses/RecastNavigation.txt',
  'node_modules/@recast-navigation/core/LICENSE',
]
  .map((path) => readFileSync(path, 'utf8'))
  .join('\n\n')
const page = readFileSync('tools/behavior/shell.html', 'utf8')
  .replace('<!-- LICENSE -->', () => licenses.replaceAll('&', '&amp;').replaceAll('<', '&lt;'))
  .replace('/* BUNDLE */', () => script.text.replace(/<\/script/gi, '<\\/script'))
mkdirSync('dist', { recursive: true })
const file = test ? 'dist/behavior-proof.html' : 'dist/Travessia-Comportamento.html'
writeFileSync(file, page)
console.log(file, Buffer.byteLength(page))
