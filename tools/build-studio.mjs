import { readFileSync, writeFileSync, rmSync } from 'node:fs'
import { humanCredits } from '@travessia/engine/credits'
import { gzipSync, gunzipSync } from 'node:zlib'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import { build } from 'esbuild'
import { gameSpec } from '../games/divina-comedia/game.js'
import { layout, regions } from '../games/divina-comedia/src/mundo.js'
import { schema } from '../games/divina-comedia/schema.js'
import { previewSpeech } from '../games/divina-comedia/tools/preview-speech.mjs'
import {adventureAssets} from './adventure-build.mjs'
import { workspaceHtml } from '../studio/workspace/bundle.mjs'
import {publishedGameBundle} from './published-game-bundle.mjs'
const testing = process.argv.includes('--test')
const prefix = 'dist/' + (testing ? 'test-' : '')
execFileSync(process.execPath,['tools/build.mjs','--motor-training-preview',...(testing?['--test']:[]),'divina-comedia'],{stdio:'inherit'})
const { outputFiles, metafile } = await build({
  entryPoints: ['studio/entry.js'],
  bundle: true,
  define: { __TEST__: JSON.stringify(testing), __PUBLISHED_RUNTIME__: "false" },
  minify: true,
  write: false,
  metafile: true,
  loader: { '.gz': 'binary', '.webp': 'dataurl' },
  target: 'es2022',
})
for (const file of Object.keys(metafile.inputs)) {
  if (
    !['studio/', 'engine/src/', 'engine/assets/'].some((dir) => file.startsWith(dir)) &&
    file!=='node_modules/meshoptimizer/meshopt_simplifier.js' &&
    !file.startsWith('node_modules/three/') &&
    !file.startsWith('node_modules/@dimforge/rapier3d-compat/') &&
    !/^node_modules\/@recast-navigation\/(core|generators|wasm)\/dist\//.test(file) &&
    !/^node_modules\/\.pnpm\/three@[^/]+\/node_modules\/three\//.test(file) &&
    ![
      'engine/examples/hand-sequence.json',
      'games/titanic/game.js',
      'games/titanic/schema.js',
      'games/veredas/schema.js',
      'games/veredas/game.js',
      'games/veredas/src/recipes.js',
      'games/divina-comedia/schema.js',
      'games/divina-comedia/campaign.js',
    ].includes(file)
  )
    throw Error('Dependência privada do Studio ' + file)
}
// Compile the same Lab host through a game-only entry. Authoring branches
// are eliminated at build time; the publication copies this data, not editor DOM.
const published=await publishedGameBundle(testing)
const gamePackage=JSON.stringify({style:published.style,runtime:published.runtime}).replaceAll('<','\\u003c')
console.log('Published player runtime',Math.round(published.bytes/1024),'KiB; author UI modules: 0')
const payload = (game, path) =>
  '<script type="application/octet-stream" id="' +
  game +
  '">' +
  gzipSync(readFileSync(prefix + path + '.html')).toString('base64') +
  '</script>'
// The two Divina HTMLs share the huge embedded voice model and other assets.
// Store only the differing interval; reconstruct the exact dedicated artifact.
const releaseHtml=readFileSync(prefix+'index.html','utf8'),motorHtml=readFileSync(prefix+'motor-training.html','utf8')
let commonPrefix=0,commonSuffix=0
while(commonPrefix<Math.min(releaseHtml.length,motorHtml.length)&&releaseHtml.charCodeAt(commonPrefix)===motorHtml.charCodeAt(commonPrefix))commonPrefix++
while(commonSuffix+commonPrefix<Math.min(releaseHtml.length,motorHtml.length)&&releaseHtml.charCodeAt(releaseHtml.length-1-commonSuffix)===motorHtml.charCodeAt(motorHtml.length-1-commonSuffix))commonSuffix++
const delta=motorHtml.slice(commonPrefix,motorHtml.length-commonSuffix)
const tail=commonSuffix?releaseHtml.slice(-commonSuffix):''
if(releaseHtml.slice(0,commonPrefix)+delta+tail!==motorHtml)throw Error('Delta experimental não reproduz HTML')
const motorDeltaMeta={prefix:commonPrefix,suffix:commonSuffix,baseLength:releaseHtml.length,deltaLength:delta.length,resultLength:motorHtml.length,
  sha256:createHash('sha256').update(motorHtml).digest('hex')}
const motorDeltaBytes=gzipSync(delta)
if(gunzipSync(motorDeltaBytes).toString('utf8')!==delta)throw Error('Delta UTF-8 não reproduz a fonte')
const motorGameAsset='<script type="application/json" id="motor-training-game-meta">'+JSON.stringify(motorDeltaMeta)+'</script>'+
  '<script type="application/octet-stream" id="motor-training-game">'+motorDeltaBytes.toString('base64')+'</script>'
console.log('Motor preview delta',Math.round(motorDeltaBytes.length/1024),'KiB; prefix',commonPrefix,'suffix',commonSuffix)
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
  'games/divina-comedia/docs/licencas/Componentes.txt',
  'games/divina-comedia/docs/licencas/eSpeak-NG.txt',
  'node_modules/three/LICENSE',
  'engine/licenses/Meshoptimizer.txt',
  'engine/licenses/Vegetation-PolyHaven.txt',
  'engine/licenses/Rapier.txt',
  'engine/licenses/RecastNavigation.txt',
  'engine/licenses/PolyHaven-Terrain.txt',
].map(path => readFileSync(path, 'utf8')).join('\n\n')
const licenseNotice = '<script type="text/plain" id="studio-dependency-licenses">' +
  (licenses + '\n\n' + humanCredits).replace(/<\/script/gi, '<\\/script') + '</script>'
const speech = JSON.stringify(previewSpeech()).replaceAll('<','\\u003c')
const worker=await build({entryPoints:['studio/motor/worker.js'],bundle:true,minify:true,write:false,target:'es2022',
  define:{__TEST__:'false'},loader:{'.gz':'binary','.webp':'empty'}})
const policies=['responsive','seed','candidate','late','plateau','recovery','rescue'].map(name=>JSON.parse(readFileSync('docs/articulated/neural/'+name+'.json')))
const motorAssets='<style>'+readFileSync('studio/motor/lab.css','utf8')+'</style>'+
  '<script type="application/octet-stream" id="studio-motor-references">'+readFileSync('engine/assets/mocap.gz').toString('base64')+'</script>'+
  '<script type="application/json" id="studio-motor-rise">'+readFileSync('docs/articulated/neural/rise-train.json','utf8')+'</script>'+
  '<script type="application/json" id="studio-motor-models">'+JSON.stringify(policies).replaceAll('<','\\u003c')+'</script>'
const motorSource='<script type="application/octet-stream" id="studio-motor-worker">'+gzipSync(worker.outputFiles[0].contents).toString('base64')+'</script>'
const html =
  readFileSync('studio/index.html', 'utf8')
    .split('</body>')[0]
    .replace('/* LAB STYLES */', () => readFileSync('studio/lab.css', 'utf8'))
    .replace('<!-- SPEECH -->', () => '<script id="studio-speech" type="application/json">'+speech+'</script>')
    .replace('<!-- LAB -->', () => readFileSync('studio/lab.html', 'utf8')) +
  '<script id="chapter-templates" type="application/json">' +
  chapterData +
  '</script>' +
  payload('divina-comedia', 'index') +
  motorGameAsset +
  payload('titanic', 'titanic') +
  payload('veredas', 'veredas') +
  motorAssets + motorSource + licenseNotice +
  '<script type="application/json" id="studio-game-package">'+gamePackage+'</script>' +
  await adventureAssets({sharedVoice:true}) +
  '<script id="studio-runtime">' +
  outputFiles[0].text.replace(/<\/script/gi, '<\\/script') +
  '</script></body></html>'
// One Studio interface in production and instrumented test builds.
const editor=await workspaceHtml(html)
const target=testing?'dist/test-workspace.html':'dist/studio.html'
writeFileSync(target,editor)
// Remove stale generated output from the retired editor fixture, not source/user documents.
if(testing)rmSync('dist/test-studio.html',{force:true})
console.log(target,(editor.length/1048576).toFixed(2),'MiB')
