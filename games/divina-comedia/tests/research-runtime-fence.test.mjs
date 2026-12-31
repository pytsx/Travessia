import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {assertResearchReleaseFence,voxelFarEmbedding,embedsVoxelFarWorker} from '../build.mjs'
// Graph-only test. Asset bodies and unrelated native libraries are external
// here; the regular build itself independently enforces the same fence on
// the full offline artifact, and the worker IIFE has its own real CPU proof.
test('compiled ordinary entry excludes research factories and both research/test entries keep them',async()=>{
 const entry='games/divina-comedia/src/main.js'
 for(const [mode,testing,preview,flags] of [['release',false,false,[]],['research',false,true,['--research-preview']],['test',true,false,['--test']],['far',false,true,['--voxel-selva-streamed-far-preview']]]){
  let workerBuilds=0
  const far=await voxelFarEmbedding(async()=>{workerBuilds++;return 'self.onmessage=()=>{}'},embedsVoxelFarWorker(flags))
  const {metafile}=await build({entryPoints:[entry],bundle:true,write:false,metafile:true,minify:true,target:'es2021',
   define:{__TEST__:String(testing),__RESEARCH_PREVIEW__:String(preview),__MOTOR_TRAINING_PREVIEW__:'false'},loader:{'.gz':'empty','.webp':'empty','.mp3':'empty','.woff2':'empty'},
   external:['three','three/*','@dimforge/*','@recast-navigation/*','voz-local','pbr-worker-local'],plugins:[far]})
  const retained=new Set(Object.values(metafile.outputs).flatMap(output=>Object.entries(output.inputs)
    .filter(([,value])=>value.bytesInOutput>0).map(([path])=>path)))
  const required=['games/divina-comedia/src/research-runtime.js','games/divina-comedia/src/voxel-preview.js','games/divina-comedia/src/selva-voxel-art.js','games/divina-comedia/src/dizimo-pilot.js','engine/src/voxel-world.js','voxel-far-embedded:worker']
  assert(retained.has('games/divina-comedia/src/campaign-heightfield-visit.js'),mode)
  assert(retained.has('engine/src/heightfield-impact.js'),mode)
  if(mode==='release'){
   assertResearchReleaseFence(metafile);for(const path of required)assert(!retained.has(path),path)
   assert.equal(workerBuilds,0)
  }else{
   assert.throws(()=>assertResearchReleaseFence(metafile),/Pesquisa empacotada/)
   for(const path of required)assert(retained.has(path),path)
   assert.equal(workerBuilds,1)
  }
 }
})

test('dedicated Studio motor game compiles only the admitted motor runtime, not voxel research',async()=>{
 const far=await voxelFarEmbedding(async()=>{throw Error('Unexpected voxel worker')},false)
 const {metafile}=await build({entryPoints:['games/divina-comedia/src/main.js'],bundle:true,write:false,metafile:true,minify:true,target:'es2021',
  define:{__TEST__:'false',__RESEARCH_PREVIEW__:'false',__MOTOR_TRAINING_PREVIEW__:'true'},
  loader:{'.gz':'empty','.webp':'empty','.mp3':'empty','.woff2':'empty'},external:['three','three/*','@dimforge/*','@recast-navigation/*','voz-local','pbr-worker-local'],plugins:[far]})
 const retained=new Set(Object.values(metafile.outputs).flatMap(output=>Object.entries(output.inputs).filter(([,value])=>value.bytesInOutput>0).map(([path])=>path)))
 assert(retained.has('games/divina-comedia/src/motor-training-runtime.js'))
 assert(retained.has('engine/src/articulation/research-v1/dynamics.js'))
 assert(!retained.has('games/divina-comedia/src/research-runtime.js'))
 assert(!retained.has('games/divina-comedia/src/voxel-preview.js'))
 assert.throws(()=>assertResearchReleaseFence(metafile),/Pesquisa empacotada/)
})
