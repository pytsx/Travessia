import { humanCredits } from '@travessia/engine/credits'
import {pbrEmbedding} from '../../tools/pbr-embedding.mjs'
export {pbrEmbedding}
import { readFileSync as read } from 'node:fs'
export const output = 'index.html'
// The release never constructs an offline far worker. Research and tests
// preserve the explicit far visits; other dedicated previews remain empty.
const isolatedPreviewFlags=['--dizimo-preview','--voxel-suite','--material-playground','--voxel-preview','--voxel-streamed-preview','--voxel-selva-preview','--voxel-selva-fine-preview','--voxel-selva-natural-preview','--voxel-selva-streamed-natural-preview','--voxel-selva-blend-preview','--voxel-selva-blend-persistence-preview']
export const embedsVoxelFarWorker=args=>args.includes('--voxel-selva-streamed-far-preview')||
  (args.includes('--research-preview')||args.includes('--test'))&&!isolatedPreviewFlags.some(flag=>args.includes(flag))

// Inspect emitted bytes, not just parsed inputs: esbuild can inspect a
// dependency while proving a branch dead. The compatibility heightfield
// reader is intentionally NOT in this list.
export function assertResearchReleaseFence(metafile){
  const retained=new Set(Object.values(metafile.outputs).flatMap(output=>Object.entries(output.inputs)
    .filter(([,value])=>value.bytesInOutput>0).map(([path])=>path)))
  const motionAssets=new Set(['movimentos.gz','mocap.gz'].map(file=>'engine/assets/'+file))
  const forbidden=[...retained].filter(path=>
    /\.(mp3|webp|woff2|gz|glb|png|jpg)$/.test(path)&&!motionAssets.has(path)||path==='engine/src/stone-contact-mesh.js'||
    /^games\/divina-comedia\/src\/(research-runtime|dizimo-pilot|voxel-preview|voxel-streamed-preview|selva-voxel-[^/]+|material-playground)\.js$/.test(path)||
    /^engine\/src\/voxel-[^/]+\.js$/.test(path)||path==='voxel-far-embedded:worker'||path==='games/divina-comedia/src/motor-training-runtime.js'||path.startsWith('engine/src/articulation/research-v1/'))
  if(forbidden.length)throw Error('Pesquisa empacotada na Divina normal: '+forbidden.join(', '))
  return retained
}
export async function voxelFarEmbedding(bundle,enabled){
  const source=enabled?await bundle('engine/src/voxel-far.worker.js',{format:'iife',platform:'browser'}):''
  return {name:'voxel-far-worker',setup(b){
    b.onResolve({filter:/^voxel-far-worker-local$/},()=>({path:'worker',namespace:'voxel-far-embedded'}))
    b.onLoad({filter:/.*/,namespace:'voxel-far-embedded'},()=>({contents:source,loader:'text'}))
  }}
}
export async function configure({ bundle, root }) {
  const fixture=process.argv.includes('--voice-fixture')
  if(fixture&&!process.argv.includes('--test'))throw Error('Voice fixture requires --test')
  const payload=fixture?JSON.stringify({fixture:'deterministic-voice-v1'}):(await import('./tools/model.mjs')).payload
  const synth = fixture?read(root+'/tests/voice-fixture.worker.js','utf8'):await bundle(root + '/src/voz.worker.js', {
    format: 'iife',
    define: { 'import.meta.url': 'self.location.href' },
    plugins: [
      {
        name: 'inline-ort',
        setup(b) {
          b.onLoad({ filter: /ort-wasm-simd-threaded.mjs$/ }, ({ path }) => ({
            contents: read(path, 'utf8')
              .replaceAll('import.meta.url', JSON.stringify('file:///offline/ort.mjs'))
              .replace(/if .isNode. isPthread = .*/, ''),
          }))
          b.onLoad({ filter: /ort.wasm.bundle.min.mjs$/ }, ({ path }) => ({
            contents: read(path, 'utf8').replace(
              'import(/*webpackIgnore:true*/e)',
              "import('./ort-wasm-simd-threaded.mjs')",
            ),
          }))
        },
      },
    ],
    external: ['module', 'worker_threads', 'fs', 'path', 'crypto', 'url', 'node:*'],
  })
  const pbrWorker=await pbrEmbedding(bundle,!isolatedPreviewFlags.some(flag=>process.argv.includes(flag)))
  const farWorker=await voxelFarEmbedding(bundle,embedsVoxelFarWorker(process.argv))
  return {
    notes: [humanCredits,...['Componentes','eSpeak-NG'].map(name=>read(root+'/docs/licencas/'+name+'.txt','utf8')),read(root+'/docs/licencas/Three.txt','utf8'),read('engine/licenses/Rapier.txt','utf8')].join('\n\n'),
    head: '<script id="neural" type="application/json">' + payload + '</script>' +
      (fixture?'':'<script id="piper" type="application/json">'+JSON.stringify(synth).replaceAll('<','\\u003c')+'</script>'),
    loader: { '.gz': 'binary', '.webp': 'dataurl' },

    plugins: [
      farWorker,pbrWorker,
      {
        name: 'voice',
        setup(b) {
          b.onResolve({ filter: /^voz-local$/ }, () => ({ path: 'worker', namespace: 'embedded' }))
          b.onLoad({ filter: /.*/, namespace: 'embedded' }, () => ({
            contents: fixture?synth:'',
            loader: 'text',
          }))
        },
      },
    ],
  }
}
