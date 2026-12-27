import { build } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { referencePlugin } from './baseline.mjs'
const turns = process.argv.includes('--turns')
const test = process.argv.includes('--proof')
const {
  outputFiles: [script],
} = await build({
  entryPoints: [turns ? 'tools/animal-motion/turn-view.js' : 'tools/animal-motion/view.js'],
  bundle: true,
  write: false,
  format: 'iife',
  target: 'es2022',
  minify: true,
  plugins: turns ? [referencePlugin, (await import('./turn-reference.mjs')).turnsPlugin] : [referencePlugin],
  loader: { '.gz': 'binary' },
  define: { __TEST__: String(test) },
})
const licenses = [
  'node_modules/three/LICENSE',
  'engine/licenses/Rapier.txt',
  'node_modules/@recast-navigation/core/LICENSE',
  'engine/licenses/RecastNavigation.txt',
]
  .map((name) => readFileSync(name, 'utf8'))
  .join('\n\n')
const page = readFileSync(
  turns ? 'tools/animal-motion/turn-panel.html' : 'tools/animal-motion/panel.html',
  'utf8',
)
  .replace('<!-- LICENSE -->', () => licenses.replaceAll('&', '&amp;').replaceAll('<', '&lt;'))
  .replace('/* BUNDLE */', () => script.text.replace(/<\/script/gi, '<\\/script'))
mkdirSync('dist', { recursive: true })
const file = turns
  ? test
    ? 'dist/turn-proof.html'
    : 'dist/Travessia-Giros-ABC.html'
  : test
    ? 'dist/animal-proof.html'
    : 'dist/Travessia-Locomocao-Animal.html'
writeFileSync(file, page)
console.log(file, Buffer.byteLength(page))
