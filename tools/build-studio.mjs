import { readFileSync, writeFileSync } from 'node:fs'
import { humanCredits } from '@travessia/engine/credits'
import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'
import { gameSpec } from '../games/divina-comedia/game.js'
import { layout, regions } from '../games/divina-comedia/src/mundo.js'
import { schema } from '../games/divina-comedia/schema.js'
import { previewSpeech } from '../games/divina-comedia/tools/preview-speech.mjs'
import { actorMeshes } from './optimize-actors.mjs'
import { workspaceHtml } from '../studio/workspace/bundle.mjs'
const testing = process.argv.includes('--test')
const prefix = 'dist/' + (testing ? 'test-' : '')
const { outputFiles, metafile } = await build({
  entryPoints: ['studio/entry.js'],
  bundle: true,
  define: { __TEST__: JSON.stringify(testing) },
  minify: true,
  write: false,
  metafile: true,
  loader: { '.gz': 'binary', '.webp': 'dataurl' },
  plugins: [actorMeshes],
  target: 'es2022',
})
for (const file of Object.keys(metafile.inputs)) {
  if (
    !['studio/', 'engine/src/', 'engine/assets/'].some((dir) => file.startsWith(dir)) &&
    !file.startsWith('node_modules/three/') &&
    !file.startsWith('node_modules/@dimforge/rapier3d-compat/') &&
    !/^node_modules\/@recast-navigation\/(core|generators|wasm)\/dist\//.test(file) &&
    !/^node_modules\/\.pnpm\/three@[^/]+\/node_modules\/three\//.test(file) &&
    ![
      'engine/examples/hand-sequence.json',
      'games/titanic/game.js',
      'games/titanic/schema.js',
      'games/divina-comedia/schema.js',
      'games/divina-comedia/campaign.js',
    ].includes(file)
  )
    throw Error('Dependência privada do Studio ' + file)
}
const payload = (game, path) =>
  '<script type="application/octet-stream" id="' +
  game +
  '">' +
  gzipSync(readFileSync(prefix + path + '.html')).toString('base64') +
  '</script>'
const chapters = regions.map((region, index) => {
  const seed = gameSpec.world.seed + index
  const { items, star } = layout(index, seed)
  return {
    ...schema.initial(),
    title: region.name,
    terrain: { seed, weather: 'auto' },
    mission: { first: 'f1', ordered: Number(!!region.ordered) },
    entities: [
      ...items.map(({ x, z }, i) => ({ id: 'f' + (i + 1), kind: 'item', x, z, size: 1 })),
      { id: 'luz', kind: 'star', x: star.x, z: star.z, size: 1 },
    ],
  }
})
const chapterData = JSON.stringify(chapters).replaceAll('<', '\\u003c')
const licenses = [
  'node_modules/three/LICENSE',
  'engine/licenses/Meshoptimizer.txt',
  'engine/licenses/Vegetation-PolyHaven.txt',
  'engine/licenses/Rapier.txt',
  'engine/licenses/RecastNavigation.txt',
  'engine/licenses/PolyHaven-Terrain.txt',
].map(path => readFileSync(path, 'utf8')).join('\n\n')
const licenseNotice = '<script type="text/plain" id="studio-dependency-licenses">' +
  (licenses + '\n\n' + humanCredits).replace(/<\/script/gi, '<\\/script') + '</script>'
const speech = JSON.stringify(previewSpeech(readFileSync(prefix+'index.html','utf8'))).replaceAll('<','\\u003c')
const html =
  readFileSync('studio/index.html', 'utf8')
    .split('</body>')[0]
    .replace('/* LAB STYLES */', () => readFileSync('studio/lab.css', 'utf8'))
    .replace('/* FACE STYLES */', () => readFileSync('studio/facial.css', 'utf8'))
    .replace('<!-- FACE -->', () => readFileSync('studio/facial.html', 'utf8') +
      '<script id="studio-speech" type="application/json">'+speech+'</script>')
    .replace('<!-- LAB -->', () => readFileSync('studio/lab.html', 'utf8')) +
  '<script id="chapter-templates" type="application/json">' +
  chapterData +
  '</script>' +
  payload('divina-comedia', 'index') +
  payload('titanic', 'titanic') +
  licenseNotice +
  '<script id="studio-runtime">' +
  outputFiles[0].text.replace(/<\/script/gi, '<\\/script') +
  '</script></body></html>'
// Only the approved workspace is shipped as the normal editor. The native
// fixture is retained exclusively for existing instrumented engine/host tests.
const editor=await workspaceHtml(html)
writeFileSync(prefix+'studio.html',testing?html:editor)
if(testing)writeFileSync(prefix+'workspace.html',editor)
console.log(prefix+'studio.html',((testing?html:editor).length/1048576).toFixed(2),'MiB')
if(testing)console.log(prefix+'workspace.html',(editor.length/1048576).toFixed(2),'MiB (editor UI)')
