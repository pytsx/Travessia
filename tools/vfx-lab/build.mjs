import { build } from 'esbuild'
import { readFileSync as read, writeFileSync as write, readdirSync, existsSync } from 'node:fs'
import { humanCredits } from '@travessia/engine/credits'
import { actorMeshes } from '../optimize-actors.mjs'
if (!existsSync('dist/vfx-tapes.json')) await import('./fixtures.mjs')
const root = 'tools/vfx-lab/'
const {
  outputFiles: [js],
  metafile,
} = await build({
  entryPoints: [root + 'view.js'],
  bundle: true,
  write: false,
  minify: true,
  target: 'es2022',
  format: 'iife',
  loader: { '.gz': 'binary', '.webp': 'dataurl' },
  plugins: [actorMeshes],
  metafile: true,
  define: { __TEST__: 'false' },
})
if (
  Object.keys(Object.values(metafile.outputs)[0].inputs).some(
    (p) => p.endsWith('/jogo.js') || p.endsWith('/dons.js') || p.endsWith('/main.js'),
  )
)
  throw Error('gameplay dependency')
const licenses = 'games/divina-comedia/docs/licencas/'
const notes = [
  humanCredits,
  ...[
    ...readdirSync(licenses).map((f) => licenses + f),
    'node_modules/three/LICENSE',
    'engine/licenses/Meshoptimizer.txt',
  ].map((p) => read(p, 'utf8')),
].join('\n')
const page = read(root + 'shell.html', 'utf8')
  .replace('<!--credits-->', () => notes.replaceAll('&', '&amp;').replaceAll('<', '&lt;'))
  .replace('<!--bundle-->', () => '<script>' + js.text.replace(/<\/script/gi, '<\\/script') + '</script>')
write('dist/Travessia-VFX.html', page)
console.log(Buffer.byteLength(page), 'bytes')
