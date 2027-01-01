import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {Worker as NativeWorker} from 'node:worker_threads'
import * as T from 'three'
import {createBrowserPbrWorkerFactory} from '../engine/src/pbr-worker-browser.js'
import {proceduralTerrainMaterial,proceduralTerrainMaterialSteps} from '../engine/src/terrain-procedural.js'
import {sceneTaskQueue} from '../engine/src/scene-transition.js'
import {regionalTerrainProfile} from '../games/divina-comedia/src/terrain-regional-profiles.js'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {prepareCampaignLink} from '../games/divina-comedia/src/campaign-bridge-state.js'
import {soilSteps} from '../games/divina-comedia/src/paisagem.js'
import {dispose} from '@travessia/engine/graphics'
const signature=maps=>{const h=createHash('sha256');for(const m of maps)h.update(m.image.data);return h.digest('hex')}
function workerPort({blocked=false}={}){
 const resources={created:0,revoked:0,terminated:0},live=new Set()
 class Worker{
  constructor(){if(blocked)throw Error('Worker unavailable');this.handlers=new Map();live.add(this)}
  addEventListener(k,f){this.handlers.set(k,f)}
  removeEventListener(k,f){if(this.handlers.get(k)===f)this.handlers.delete(k)}
  postMessage(){}
  terminate(){if(live.delete(this))resources.terminated++}
  fail(){this.handlers.get('error')?.()}
 }
 const factory=createBrowserPbrWorkerFactory('offline',{Blob,Worker,URL:{createObjectURL(){resources.created++;return 'blob:local'},revokeObjectURL(){resources.revoked++}},performance,setTimeout,clearTimeout})
 return {factory,resources,live,fail(){for(const w of [...live])w.fail()}}
}
const opts={...regionalTerrainProfile(1,234891),quality:0}
function drainQueue(iterator){
 const queue=sceneTaskQueue({budget:3,maxSteps:8});let value
 assert(queue.add('destination',(function*(){value=yield* iterator})()))
 let frames=0;while(queue.pending.length){assert(++frames<5000);queue.step()}
 return {value,metrics:queue.metrics}
}
test('opt-in failed worker keeps exact existing maps while spreading work over the native bridge queue; legacy stays blocking',()=>{
 const reference=proceduralTerrainMaterial(opts)
 const legacy=workerPort({blocked:true}),progressive=workerPort({blocked:true})
 let old,next
 try{
  old=proceduralTerrainMaterialSteps({...opts,workerFactory:legacy.factory}).next()
  assert.equal(old.done,true)
  const prepared=drainQueue(proceduralTerrainMaterialSteps({...opts,workerFactory:progressive.factory,cooperativeFallback:true}))
  next=prepared.value
  assert.ok(prepared.metrics.frames>1&&prepared.metrics.steps>8)
  assert.equal(prepared.metrics.completed,1)
  assert.equal(signature(old.value.maps),signature(reference.maps))
  assert.equal(signature(next.maps),signature(reference.maps))
  for(const port of [legacy,progressive]){
   assert.equal(port.factory.stats.failures,1);assert.equal(port.factory.stats.pending,0)
   assert.equal(port.resources.created,port.resources.revoked);assert.equal(port.live.size,0)
  }
 }finally{old?.value?.release();next?.release();reference.release()}
})
test('mid-request worker failure can cancel cooperative recovery and retry without stale maps or leaked batch',()=>{
 const port=workerPort(),reference=proceduralTerrainMaterial(opts)
 const iterator=proceduralTerrainMaterialSteps({...opts,workerFactory:port.factory,cooperativeFallback:true})
 const queue=sceneTaskQueue({budget:3,maxSteps:8});assert(queue.add('destination',iterator))
 try{
  queue.step();assert.equal(port.live.size,1);assert.equal(port.factory.stats.pending,1)
  port.fail();assert.equal(port.factory.stats.failures,1)
  queue.step();assert.equal(queue.pending.length,1)
  assert(queue.cancel('destination'));assert.equal(queue.pending.length,0)
  assert.equal(queue.metrics.cancelled,1);assert.equal(port.live.size,0);assert.equal(port.factory.stats.pending,0)
  const retry=drainQueue(proceduralTerrainMaterialSteps({...opts,workerFactory:port.factory,cooperativeFallback:true}))
  try{assert.equal(signature(retry.value.maps),signature(reference.maps));assert.ok(retry.metrics.steps>8)}
  finally{retry.value.release()}
  assert.equal(port.factory.stats.started,1);assert.equal(port.resources.created,port.resources.revoked);assert.equal(port.resources.terminated,1)
 }finally{queue.dispose();reference.release()}
})
function destinationSoil(game,factory){
 const scene=new T.Scene(),tile=new T.Texture(),a={tex:{tiles:Array(7).fill(tile)},mesh(s,geo,material){const m=new T.Mesh(geo,material);s.add(m);return m}}
 const phases=new Map(),mark=name=>phases.set(name,(phases.get(name)??0)+1)
 try{
  const job=soilSteps(scene,a,game,{intersectsBox:()=>false},0,null,{mark,upload(){}},factory)
  const {metrics}=drainQueue(job),geometry=scene.children[0].geometry
  const bytes=createHash('sha256');for(const attr of Object.values(geometry.attributes))bytes.update(Buffer.from(attr.array.buffer,attr.array.byteOffset,attr.array.byteLength));bytes.update(Buffer.from(geometry.index.array.buffer,geometry.index.array.byteOffset,geometry.index.array.byteLength))
  const material=scene.children[0].material[0],shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader}
  material.onBeforeCompile(shader,{capabilities:{maxTextures:32}})
  const textures=new Set([material.map,material.normalMap,material.roughnessMap,...Object.values(shader.uniforms).map(x=>x.value)].filter(v=>v?.isDataTexture||v?.isDataArrayTexture))
  return {metrics,phases,geometry:bytes.digest('hex'),textures:signature([...textures]),shader:shader.fragmentShader,program:material.customProgramCacheKey()}
 }finally{dispose(scene,new Set([tile]));tile.dispose()}
}
test('real prepared next chapter soil host opts into fallback only for progressive worker path; native geometry, shader and maps exact',()=>{
 const g=new Game({...fresh('Preparo mineral'),origin:'fire',seeds:{0:234890,1:234891}})
 let next
 try{
  next=prepareCampaignLink(g).next;assert.equal(next.i,1)
  const reference=destinationSoil(next,null),port=workerPort({blocked:true}),progressive=destinationSoil(next,port.factory)
  for(const label of ['pbr-soil','pbr-trail','pbr-rock'])assert.ok(progressive.phases.get(label)>reference.phases.get(label)+1,label)
  assert.equal(progressive.geometry,reference.geometry);assert.equal(progressive.textures,reference.textures)
  assert.equal(progressive.shader,reference.shader);assert.equal(progressive.program,reference.program)
  assert.equal(port.factory.stats.pending,0);assert.equal(port.factory.stats.failures,1)
 }finally{next?.disposeMotion();g.disposeForestVisit();g.disposeMotion()}
})

test('opt-in normal native Worker remains asynchronous and reuses one batch, with exact material bytes',async()=>{
 let live=0,terminated=0,created=0,revoked=0
 class Worker{
  constructor(){this.native=new NativeWorker(new URL('./pbr-worker-node-fixture.mjs',import.meta.url),{type:'module',execArgv:[]});this.handlers=new Map();live++}
  addEventListener(k,f){const callback=k==='message'?data=>f({data}):f;this.handlers.set(f,[k,callback]);this.native.on(k,callback)}
  removeEventListener(k,f){const row=this.handlers.get(f);if(row){this.native.off(...row);this.handlers.delete(f)}}
  postMessage(data){this.native.postMessage(data)}
  terminate(){live--;terminated++;this.native.terminate()}
 }
 const factory=createBrowserPbrWorkerFactory('offline',{Blob,Worker,URL:{createObjectURL(){created++;return 'blob:local'},revokeObjectURL(){revoked++}},performance,setTimeout,clearTimeout})
 const reference=proceduralTerrainMaterial(opts),iterator=proceduralTerrainMaterialSteps({...opts,workerFactory:factory,cooperativeFallback:true})
 let result
 try{
  const first=iterator.next();assert(!first.done);assert.equal(factory.stats.pending,1)
  for(let i=0;i<5000;i++){const r=iterator.next();if(r.done){result=r.value;break}await new Promise(resolve=>setTimeout(resolve,2))}
  assert(result,'worker finish');assert.equal(signature(result.maps),signature(reference.maps))
  const s=factory.stats;assert.equal(s.completed,3);assert.equal(s.failures,0);assert.equal(s.pending,0);assert.equal(s.workersCreated,1);assert.equal(s.workersReused,2);assert.equal(s.workersTerminated,1)
  assert.equal(terminated,1);assert.equal(live,0);assert.equal(created,revoked)
 }finally{iterator.return?.();result?.release();reference.release()}
})
