import { build } from 'esbuild'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { humanCredits } from '@travessia/engine/credits'
import { actorMeshes } from '../optimize-actors.mjs'
const {
  outputFiles: [bundle],
  metafile,
} = await build({
  entryPoints: ['tools/actions/view.js'],
  bundle: true,
  minify: true,
  write: false,
  target: 'es2022',
  format: 'iife',
  loader: { '.webp': 'dataurl', '.gz': 'binary' },
  plugins: [actorMeshes],
  metafile: true,
  define: { __TEST__: 'false' },
})
if (Object.keys(metafile.inputs).some((f) => /^(games|studio)\//.test(f))) throw Error('private dependency')
const credits = [
  humanCredits,
  ...['node_modules/three/LICENSE', 'engine/licenses/Meshoptimizer.txt', 'engine/licenses/Rapier.txt'].map(
    (p) => readFileSync(p, 'utf8'),
  ),
].join('\n\n')
const html = readFileSync('tools/actions/shell.html', 'utf8')
  .replace('<!--licenses-->', () => credits.replaceAll('&', '&amp;').replaceAll('<', '&lt;'))
  .replace(
    '<!--bundle-->',
    () => '<script>' + bundle.text.replace(/<\/script/gi, '<\\/script') + '</script>',
  )
mkdirSync('dist', { recursive: true })
writeFileSync('dist/Travessia-Acoes.html', html)
console.log(Buffer.byteLength(html), 'bytes')
