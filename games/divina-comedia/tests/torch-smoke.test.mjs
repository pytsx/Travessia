import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {torchSmokePresenter,torchSmokeRequested} from '../src/torch-smoke.js'
import {createVfxFlames} from '@travessia/engine/vfx'
test('optional torch smoke uses real visible anchor, continuous bounded shared pool and retires resources',()=>{
 assert(torchSmokeRequested(''));assert(torchSmokeRequested('?torchSmoke=0'));assert(torchSmokeRequested('?hotAir=1'));assert(torchSmokeRequested('',true));assert(!torchSmokeRequested('?torchSmoke=0',true));assert.equal(torchSmokePresenter(new T.Scene(),[],1),null)
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(65,16/9,.05,300),fires=[]
 for(let i=0;i<8;i++){const halo=new T.Group();halo.position.set(i*.25,1,-5-i);scene.add(halo);fires.push({halo,x:i*.25,y:.86,z:-5-i,combustionY:.60})}
 assert.equal(torchSmokePresenter(scene,fires,0),null)
 const p=torchSmokePresenter(scene,fires,1),root=p.root,mesh=root.children.find(m=>m.name==='VFX · Organic smoke'),geometry=mesh.geometry,atlas=mesh.material.uniforms.atlas.value
 const flames=createVfxFlames(scene,fires,0xff6f1c),matrix=new T.Matrix4()
 flames.mesh.getMatrixAt(0,matrix);assert(Math.abs(matrix.elements[13]-fires[0].combustionY)<1e-6)
 assert.equal(root.userData.excludeReflection,true);assert(root.renderOrder<flames.mesh.renderOrder);flames.dispose()
 for(let i=0;i<15;i++)p.update(1/60,cam,1)
 const pos=geometry.attributes.centerRadius
 const tint=geometry.attributes.tint
 assert(geometry.instanceCount>0)
 for(let i=0;i<geometry.instanceCount;i++){
  assert(pos.getY(i)>=.55&&pos.getY(i)<1.1,'fresh smoke starts at fuel not upper halo')
  assert(tint.getW(i)>.10,'new smoke already visible around fuel edge')
  const source=fires.reduce((a,b)=>Math.hypot(pos.getX(i)-b.x,pos.getZ(i)-b.z)<Math.hypot(pos.getX(i)-a.x,pos.getZ(i)-a.z)?b:a)
  const radius=Math.hypot(pos.getX(i)-source.x,pos.getZ(i)-source.z)
  assert(radius>.08&&radius<.32,'fuel rim emission, not central high halo')
 }
 for(let i=0;i<2050;i++){
  p.update(1/60,cam,i>900?2:1)
  assert(p.stats.sources<=3&&p.stats.particles<=90&&p.stats.effects<=6&&p.stats.drawCalls<=1)
 }
 assert.equal(p.stats.sources,3);assert(p.stats.drawCalls===1&&p.stats.particles>10)
 assert.equal(mesh.geometry,geometry);assert.equal(mesh.material.uniforms.atlas.value,atlas)
 assert.equal(p.stats.droppedEffects,0);assert.equal(p.stats.droppedParticles,0)
 p.update(1/60,cam,1,false);assert.equal(p.stats.particles,0);assert.equal(p.stats.sources,0);assert.equal(mesh.visible,false)
 for(const f of fires)f.halo.visible=false
 p.update(1/60,cam,1,true);assert.equal(p.stats.sources,0)
 p.dispose();assert(!scene.children.includes(root))
})
test('actual smoke particle centers follow opposite local wind directions, same renderer and fixed vertical buoyancy',()=>{
 function sample(sign){
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(65,16/9,.05,300),halo=new T.Group()
  halo.position.set(0,1,-5);scene.add(halo)
  const p=torchSmokePresenter(scene,[{halo,x:0,y:.86,z:-5,combustionY:.6}],1)
  try{
   for(let frame=0;frame<180;frame++)p.update(1/60,cam,()=>({windX:sign*2.54,windZ:0}))
   const mesh=p.root.children.find(m=>m.name==='VFX · Organic smoke'),attr=mesh.geometry.attributes.centerRadius
   let sum=0,count=0
   for(let i=0;i<mesh.geometry.instanceCount;i++)if(attr.getY(i)>1.35){sum+=attr.getX(i);count++}
   assert.ok(count>5);assert.equal(p.stats.drawCalls,1);return sum/count
  }finally{p.dispose()}
 }
 const left=sample(-1),right=sample(1)
 assert.ok(left<-.05&&right>.05,JSON.stringify({left,right}))
 console.log('Actual mean upper smoke x, opposite local winds', {left,right})
})

import {exposedTorchSmokeRecipe,spatialTorchSmokeRecipe} from '../src/torch-smoke.js'
test('exposed torch rate uses the bounded live sourceGain in the same continuous smoke pool',()=>{
 const binding=exposedTorchSmokeRecipe.components[0].bind[0]
 assert.equal(binding.field,'rate');assert.equal(binding.input,'sourceGain')
 assert.deepEqual(binding.curve,[.8,1])
 assert.equal(exposedTorchSmokeRecipe.components[0].rate,spatialTorchSmokeRecipe.components[0].rate)
 assert.equal(exposedTorchSmokeRecipe.components[0].limit,spatialTorchSmokeRecipe.components[0].limit)
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(65,16/9,.05,300),halo=new T.Group()
 scene.add(halo);const f={halo,x:0,y:.86,z:-5,combustionY:.60,weatherExposure:{exposed:true},weatherGain:1}
 const p=torchSmokePresenter(scene,[f],1),mesh=p.root.children.find(m=>m.name==='VFX · Organic smoke'),geometry=mesh.geometry,atlas=mesh.material.uniforms.atlas.value
 const local=()=>({windX:1,windZ:2})
 const sample=gain=>{p.reset();f.weatherGain=gain;for(let i=0;i<180;i++)p.update(1/60,cam,local);assert.equal(p.exposure[0].gain,gain);return p.stats.particles}
 try{
  const neutral=sample(1),wet=sample(.8);assert.ok(wet<neutral&&wet>0,JSON.stringify({wet,neutral}))
  assert.equal(p.stats.drawCalls,1);assert.equal(mesh.geometry,geometry);assert.equal(mesh.material.uniforms.atlas.value,atlas)
  assert.ok(p.stats.particles<=90&&p.stats.effects<=6);assert.equal(p.stats.droppedParticles,0)
 }finally{p.dispose()}
})

test('a renewed local field changes only new births, retires the exact previous plume and returns to scalar fallback',()=>{
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(65,16/9,.05,300),halo=new T.Group()
 scene.add(halo);const f={halo,x:0,y:.86,z:-5,combustionY:.6,weatherExposure:{exposed:true},weatherGain:.8}
 const p=torchSmokePresenter(scene,[f],1),g=p.root.children.find(m=>m.name==='VFX · Organic smoke').geometry
 let missing=true
 const local=()=>missing?undefined:{windX:-2.54,windZ:0}
 const upper=()=>{let sum=0,n=0;const a=g.attributes.centerRadius;for(let i=0;i<g.instanceCount;i++)if(a.getY(i)>1.35){sum+=a.getX(i);n++}return sum/n}
 const snapshot=()=>[...g.attributes.centerRadius.array.slice(0,g.instanceCount*4)]
 const tick=()=>p.update(1/60,cam,local)
 try{
  for(let i=0;i<180;i++)tick()
  assert.equal(p.stats.particles,24);assert.equal(p.exposure[0].gain,1);assert.equal(p.exposure[0].spatial,false)
  const count=p.stats.particles,before=snapshot()
  missing=false;p.update(0,cam,local)
  assert.equal(p.stats.particles,count,'no existing billow is erased')
  assert.deepEqual(snapshot(),before,'existing particles keep exact position and size')
  assert.equal(p.exposure[0].spatial,true);assert.equal(p.exposure[0].gain,.8);assert(p.exposure[0].emitting)
  for(let i=0;i<420;i++)tick()
  assert.equal(p.stats.particles,19);assert.equal(p.stats.effects,1);assert(upper()<-.35)
  const localUpper=upper(),regional=snapshot()
  missing=true;p.update(0,cam,local)
  assert.deepEqual(snapshot(),regional);assert.equal(p.exposure[0].gain,1);assert.equal(p.exposure[0].spatial,false)
  for(let i=0;i<420;i++)tick()
  assert.equal(p.stats.particles,24);assert.equal(p.stats.effects,1);assert(upper()>.1)
  assert.equal(p.stats.droppedEffects,0);assert.equal(p.stats.droppedParticles,0)
  console.log('source reacquire and fallback', {localUpper,scalarUpper:upper(),localCount:19,scalarCount:24})
 }finally{p.dispose()}
})
test('rapid availability changes reuse both existing graph slots, preserve geometry/pool and never replay a stale recipe',()=>{
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(65,16/9,.05,300),halo=new T.Group();scene.add(halo)
 const f={halo,x:0,y:.86,z:-5,combustionY:.6,weatherExposure:{exposed:true},weatherGain:.8}
 const p=torchSmokePresenter(scene,[f],1),mesh=p.root.children.find(m=>m.name==='VFX · Organic smoke'),geometry=mesh.geometry,atlas=mesh.material.uniforms.atlas.value
 let available=false
 const local=()=>available?{windX:1,windZ:-2}:undefined
 try{
  for(let i=0;i<360;i++){
   available=!(i%2)
   p.update(1/60,cam,local)
   assert(p.exposure[0].emitting);assert.equal(p.exposure[0].spatial,available)
   assert.equal(p.exposure[0].gain,available?.8:1)
   assert(p.stats.effects<=2&&p.stats.particles<=30&&p.stats.sources===1&&p.stats.drawCalls<=1)
  }
  assert.equal(p.stats.rngAllocations,2,'no emitter reallocation per frame')
  assert.equal(p.stats.droppedEffects,0);assert.equal(p.stats.droppedParticles,0)
  assert.equal(mesh.geometry,geometry);assert.equal(mesh.material.uniforms.atlas.value,atlas)
  available=true
  for(let i=0;i<360;i++)p.update(1/60,cam,local)
  assert.equal(p.stats.effects,1);assert.equal(p.stats.particles,19)
 }finally{p.dispose()}
})
