import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {Scene,Vector3,PerspectiveCamera} from '@travessia/engine/three'
import {compileVfx,createVfx} from '@travessia/engine/vfx'
import {compileStudioVfx} from '../studio/vfx/capabilities.js'
import {actorSpec,blank,validate} from '../studio/world.js'
import {compileLibrary,saveRecipe,bindRecipe} from '../studio/authoring/library.js'
import {playback} from '../studio/authoring/playback.js'

const names=['stone-impact','metal-contact','water-splash','steam-vent']
const docs=names.map(name=>JSON.parse(readFileSync(new URL('../engine/examples/vfx/'+name+'.json',import.meta.url),'utf8')))
const plans=docs.map(doc=>compileVfx(doc))
const budget={particles:128,effects:8,segments:256,spheres:4,instances:48,near:8,far:32}
const eye=new Vector3(0,2,4),dt=1/60
function geometryDigest(scene){
 const hash=createHash('sha256')
 const write=arr=>hash.update(new Uint8Array(arr.buffer,arr.byteOffset,arr.byteLength))
 scene.traverseVisible(mesh=>{
  if(!mesh.geometry)return
  const attrs=mesh.geometry.attributes
  hash.update(mesh.name)
  if(mesh.isInstancedMesh){
   write(mesh.instanceMatrix.array.subarray(0,mesh.count*16))
   if(attrs.color)write(attrs.color.array.subarray(0,mesh.count*4))
  }else if(attrs.startRadius){
   const data=attrs.startRadius.data
   write(data.array.subarray(0,mesh.geometry.instanceCount*data.stride))
  }
 })
 return hash.digest('hex')
}
const losses=s=>Object.entries(s).filter(([k])=>k.startsWith('dropped')).reduce((sum,[,n])=>sum+n,0)

test('four portable authored recipes compile unchanged through public engine and Studio',()=>{
 for(const [i,doc] of docs.entries()){
  const plan=plans[i]
  assert.equal(doc.id,names[i]);assert.equal(plan.version,2)
  assert.equal(plan.external.length,0);assert.ok(plan.duration>0&&plan.duration<=3)
  assert.ok(plan.components.length>=2&&plan.components.length<=4)
  assert.ok(plan.components.every(c=>c.texture===undefined&&c.surface===undefined))
  assert.deepEqual(compileStudioVfx(JSON.parse(JSON.stringify(doc))),plan)
 }
 assert.ok(plans[0].components.some(c=>c.op==='fragments'))
 assert.ok(plans[1].components.some(c=>c.type==='sparks'))
 assert.equal(plans[2].components.filter(c=>c.type==='wave').length,2)
 assert.ok(plans[3].components.every(c=>c.emits))
})
test('real native factory: deterministic geometry, bounded simultaneous events and complete retirement',()=>{
 const scene=new Scene(),fx=createVfx(scene,budget)
 fx.prepare(plans)
 function run(){
  fx.reset()
  const ids=plans.map((plan,i)=>fx.play(plan,{position:new Vector3((i-1.5)*.9,.02,0),seed:plan.seed}))
  assert.ok(ids.every(Boolean));assert.equal(new Set(ids).size,4)
  const peaks={particles:0,segments:0,instances:0,drawCalls:0}
  const fingerprints=[]
  for(let frame=0;frame<200;frame++){
   fx.update(dt,eye);assert.equal(losses(fx.stats),0)
   for(const key of Object.keys(peaks))peaks[key]=Math.max(peaks[key],fx.stats[key])
   if([6,18,35,65,120].includes(frame))fingerprints.push(geometryDigest(scene))
  }
  assert.ok(peaks.particles>30&&peaks.segments>30&&peaks.instances>0)
  assert.ok(peaks.particles<=128&&peaks.segments<=256&&peaks.instances<=48)
  assert.ok(peaks.drawCalls<=6)
  assert.equal(fx.stats.effects,0);assert.equal(fx.stats.particles,0);assert.ok(ids.every(id=>fx.inspect(id)===null))
  let visible=0;scene.traverseVisible(o=>{if(o.geometry)visible++});assert.equal(visible,0)
  return {peaks,fingerprints}
 }
 try{
  const a=run(),b=run();assert.deepEqual(a,b);assert.ok(new Set(a.fingerprints).size>2)
  console.log('VFX content native peaks',JSON.stringify(a.peaks))
  const id=fx.play(plans[0],{position:new Vector3()})
  fx.update(dt,eye);const before=fx.inspect(id).time,digest=geometryDigest(scene)
  fx.freeze();fx.update(.5,eye);assert.equal(fx.inspect(id).time,before);assert.equal(geometryDigest(scene),digest)
  fx.freeze(false);fx.rebase({x:2,y:0,z:-3});fx.update(0,new Vector3(2,2,1))
  assert.notEqual(geometryDigest(scene),digest);assert.equal(fx.inspect(id).time,before)
  assert.ok(fx.stop(id));assert.equal(fx.stats.effects,0)
  fx.reset();assert.ok(fx.play(plans[1],{position:new Vector3(100,0,0)}))
  for(let i=0;i<40;i++)fx.update(dt,eye)
  assert.equal(fx.stats.drawCalls,0);assert.equal(losses(fx.stats),0)
 }finally{fx.dispose()}
 assert.equal(scene.children.length,0)
})
test('Studio project uses these same JSON documents in save/reopen and actual shared playback',()=>{
 const doc=blank()
 for(const [i,recipe] of docs.entries()){
  saveRecipe(doc,'vfx',recipe.id,recipe)
  bindRecipe(doc,recipe.id,i===3?'floor':'impact','root',false)
 }
 const saved=JSON.parse(JSON.stringify(doc)),restored=validate(saved)
 assert.deepEqual(restored,doc)
 const lib=compileLibrary(restored,actorSpec.actions)
 assert.deepEqual(lib.bindings.map(r=>r.plan),plans)
 const scene=new Scene(),cam=new PerspectiveCamera();cam.position.copy(eye)
 const runtime=playback(lib,{scene,cam,height:()=>0,visuals:new Map(),particles:128})
 const sim={impacts:[]};try{
  runtime.draw(sim,0)
  const accepted={x:0,y:.02,z:0};sim.impacts.push(accepted)
  runtime.draw(sim,dt);assert.equal(runtime.inspect().effects,4)
  for(let i=2;i<30;i++)runtime.draw(sim,i*dt)
  assert.ok(runtime.inspect().particles>0);assert.equal(runtime.inspect().drops,0)
  for(let i=30;i<200;i++)runtime.draw(sim,i*dt)
  assert.equal(runtime.inspect().effects,0)
  assert.equal(runtime.inspect().particles,0)
  assert.deepEqual(validate(saved),doc)
 }finally{runtime.dispose()}
 assert.equal(scene.children.length,0)
})
