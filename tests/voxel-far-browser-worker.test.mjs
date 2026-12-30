import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {runInNewContext} from 'node:vm'
import {voxelFarEmbedding,embedsVoxelFarWorker} from '../games/divina-comedia/build.mjs'
import {boundaries} from '../tools/boundaries.mjs'
import {createVoxelField,createVoxelScene} from '../engine/src/voxel-world.js'
import {reduceVoxelFarMesh} from '../engine/src/voxel-far-lod.js'
import {createBrowserVoxelFarFactory} from '../engine/src/voxel-far-worker-browser.js'
import {bakeVoxelHeightfieldSource} from '../engine/src/voxel-heightfield-source.js'
import {fakeEnv} from './helpers/voxel-far-fake-browser.mjs'
import * as T from 'three'
const chunks=[2,2,2],cellSize=.5,source=bakeVoxelHeightfieldSource({origin:[-4,0,-4],chunks,cellSize,paletteSize:2,deepMaterial:1,heightAt:(x,z)=>3.2+.15*Math.sin(x+z),materialAt:()=>0})
const recipe={version:1,seed:123,chunks,cellSize,ground:4,relief:0,cave:null,materials:['dry-loam','fractured-scree'],heightfieldSource:source,residency:{version:1,mode:'streamed'}}
const field=createVoxelField(recipe),generation=1,key='0,0,0',ticket=(id,revision=0,patch={})=>({generation,id,revision,keyRevision:revision,nearEpoch:0,key,recipeKey:field.snapshot().recipeKey,...patch})
const expected=(f,key)=>{const k=key.split(',').map(Number);return reduceVoxelFarMesh(f.mesh(key),{min:f.position(...k.map(x=>x*8)),max:f.position(...k.map(x=>x*8+8)),cellSize:f.recipe.cellSize})}
test('actual standalone worker IIFE uses production boundary and explicit inline plugin; cached committed snapshot exact',async()=>{
 const result=await build({entryPoints:['engine/src/voxel-far.worker.js'],bundle:true,write:false,format:'iife',platform:'browser',target:'es2021',minify:true,metafile:true,plugins:[boundaries('divina-comedia')]})
 const code=result.outputFiles[0].text;assert.ok(code.length>0&&code.length<500000);assert.deepEqual(Object.values(result.metafile.outputs).flatMap(o=>o.imports),[])
 async function checkEmbedding(enabled){let called=0;const plugin=await voxelFarEmbedding(async(path,opts)=>{called++;assert.equal(path,'engine/src/voxel-far.worker.js');assert.deepEqual(opts,{format:'iife',platform:'browser'});return code},enabled);const embedded=await build({stdin:{contents:`import source from 'voxel-far-worker-local';globalThis.embedded=source;`},bundle:true,write:false,format:'iife',plugins:[plugin]});const ctx={};runInNewContext(embedded.outputFiles[0].text,ctx);assert.equal(ctx.embedded,enabled?code:'');assert.equal(called,Number(enabled))}
 assert.equal(embedsVoxelFarWorker([]),false);assert.equal(embedsVoxelFarWorker(['--research-preview']),true);assert.equal(embedsVoxelFarWorker(['--test']),true);assert.equal(embedsVoxelFarWorker(['--voxel-selva-streamed-far-preview']),true);assert.equal(embedsVoxelFarWorker(['--test','--dizimo-preview']),false)
 for(const flag of ['--dizimo-preview','--voxel-suite','--material-playground','--voxel-preview','--voxel-streamed-preview','--voxel-selva-preview','--voxel-selva-fine-preview','--voxel-selva-natural-preview','--voxel-selva-streamed-natural-preview','--voxel-selva-blend-preview','--voxel-selva-blend-persistence-preview'])assert.equal(embedsVoxelFarWorker([flag]),false)
 await checkEmbedding(false);await checkEmbedding(true)
 let listener,resultMessage;const self={addEventListener(type,fn){assert.equal(type,'message');listener=fn},postMessage(message,transfer){resultMessage=structuredClone(message,{transfer})}};const context={self,console,URLSearchParams,URL,performance,location:{search:''}};try{runInNewContext(code,context)}catch(error){throw Error(error.message)};context.deliver=message=>listener({data:message})
 function send(message){context.json=JSON.stringify(message);runInNewContext('deliver(JSON.parse(json))',context);return resultMessage}
 const first=send({version:1,ticket:ticket(1),recipe,snapshot:field.snapshot()});assert.equal(first.error,undefined);assert.deepEqual(first.reduced,expected(field,key));const second=send({version:1,ticket:ticket(2,0,{key:'1,0,1'})});assert.equal(second.error,undefined);assert.deepEqual(second.reduced,expected(field,'1,0,1'));const f=createVoxelField(recipe);f.prepare({revision:0,mode:'dig',center:[8,6,8],radius:2,material:1}).commit();assert.match(send({version:1,ticket:ticket(3,1)}).error,/snapshot unavailable/);const edited=send({version:1,ticket:ticket(4,1),snapshot:f.snapshot()});assert.equal(edited.error,undefined);assert.deepEqual(edited.reduced,expected(f,key));assert.match(send({version:1,ticket:ticket(5,0)}).error,/Stale/);assert.match(send({version:1,ticket:ticket(6,1,{generation:2})}).error,/Stale/);console.log('Offline IIFE bytes',code.length)
})
test('browser Blob one pending, timeout terminal, late callback ignored; malformed geometry no scene/native insert',()=>{
 assert.equal(createBrowserVoxelFarFactory('',{}),null);const f=fakeEnv(),messages=[],errors=[],port=createBrowserVoxelFarFactory('worker code',f.env)({onMessage:m=>messages.push(m),onError:e=>errors.push(e)});port.send({version:1,ticket:ticket(1),recipe,snapshot:field.snapshot()});assert.throws(()=>port.send({ticket:ticket(2)}),/unavailable/);f.flush();assert.equal(messages.length,1);assert.deepEqual(f.urls,f.revoked);port.send({version:1,ticket:ticket(2)});f.timeout();assert.deepEqual(errors,['worker-timeout']);assert.equal(f.workers[0].terminated,true);f.flush();assert.equal(messages.length,1);port.dispose()
 const broken=fakeEnv(),scene=new T.Scene(),world=createVoxelScene({recipe,scene,physics:{addTerrain(){throw Error('far must not allocate native')},removeTerrain(){}},admitEdit:()=>true,farVisual:true,farWorkerFactory:createBrowserVoxelFarFactory('worker',broken.env)});try{world.presentFar(0,{x:0,y:3,z:0});broken.flush(r=>r.reduced.triangles=999999);world.presentFar(1,{x:0,y:3,z:0});assert.equal(world.stats.farVisual.workerStatus,'failed');assert.equal(world.stats.farVisual.cached,0);assert.equal(world.stats.chunks,0);assert.equal(broken.workers[0].terminated,true);for(let i=2;i<10;i++)world.presentFar(i,{x:0,y:3,z:0});assert.equal(world.stats.farVisual.workerRequests,1)}finally{world.dispose()}
})
