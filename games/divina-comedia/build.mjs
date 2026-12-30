import { humanCredits } from '@travessia/engine/credits'
import { readFileSync as read, readdirSync } from 'node:fs'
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
  const forbidden=[...retained].filter(path=>
    /^games\/divina-comedia\/src\/(research-runtime|dizimo-pilot|voxel-preview|voxel-streamed-preview|selva-voxel-[^/]+|material-playground)\.js$/.test(path)||
    /^engine\/src\/voxel-[^/]+\.js$/.test(path)||path==='voxel-far-embedded:worker')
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
export async function pbrEmbedding(bundle,enabled=true){
  const source=enabled?await bundle('engine/src/pbr.worker.js',{format:'iife',platform:'browser'}):''
  return {name:'pbr-worker',setup(b){
    b.onResolve({filter:/^pbr-worker-local$/},()=>({path:'worker',namespace:'pbr-embedded'}))
    b.onLoad({filter:/.*/,namespace:'pbr-embedded'},()=>({contents:source,loader:'text'}))
  }}
}
export async function configure({ bundle, root }) {
  // Only an explicit test build may replace neural inference. The normal
  // production and ordinary --test artifact retain the exact real model.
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
  const notes = readdirSync(root + '/docs/licencas')
    .map((file) => read(root + '/docs/licencas/' + file, 'utf8'))
    .join('\n\n')

  return {
    notes: [notes, humanCredits, read('engine/licenses/Rapier.txt', 'utf8')].join('\n\n'),
    head: '<script id="neural" type="application/json">' + payload + '</script>',
    loader: { '.gz': 'binary', '.mp3': 'dataurl', '.webp': 'dataurl' },

    plugins: [
      farWorker,pbrWorker,
      {
        name: 'voice',
        setup(b) {
          b.onResolve({ filter: /^voz-local$/ }, () => ({ path: 'worker', namespace: 'embedded' }))
          b.onLoad({ filter: /.*/, namespace: 'embedded' }, () => ({
            contents: synth,
            loader: 'text',
          }))
        },
      },
    ],
  }
}
