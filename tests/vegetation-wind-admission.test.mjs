import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createVegetationWindClock,vegetationPoseSnapshot,applyVegetationWind,defineVegetationWind} from '../engine/src/vegetation.js'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {prepareCampaignLink} from '../games/divina-comedia/src/campaign-bridge-state.js'
import {blank,makeWorld} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {farm} from '../games/veredas/src/farming.js'
import {generate} from '../games/veredas/src/world.js'
const capture=c=>({time:c.time.value,strength:c.strength.value,origin:c.origin.value.toArray(),...(c.field?{bounds:c.field.bounds.value.toArray(),blend:c.field.blend.value,version:c.field.texture.value.version,bytes:c.field.texture.value.image.data.slice()}:{})})
const frame=(field,clock)=>vegetationPoseSnapshot({tick:0,time:clock.time.value,strength:clock.strength.value,origin:clock.origin.value.toArray(),field})
const actualField=(f)=>({size:f.size,bytes:f.windImage,bounds:[f.min,1/(f.cell*f.size),.5/f.size],blend:f.blend,revision:f.revision})
test('native Divina climate/adjacent chapter field shares exact packed wind geometry with CPU pose, rejects invalid fields atomically and retries at unchanged texture identity',()=>{
 const g=new Game({...fresh('Wind'),seeds:{0:234890,1:60135}}),c=createVegetationWindClock({spatial:true})
 let prepared
 const texture=c.field.texture.value,packed=texture.image.data,mat=new T.MeshStandardMaterial()
 const release=applyVegetationWind(mat,defineVegetationWind({amplitude:.1,space:'batch'}),c)
 const shader={vertexShader:'#include <project_vertex>\n#include <worldpos_vertex>',uniforms:{}}
 mat.onBeforeCompile(shader)
 try{
  g.climate.update(2.37,g.p.x,g.p.z,2.37)
  const f=g.climate.field,s=g.climate.state
  c.update(s.windTravel,s.windScale??s.wind);c.updateField(f)
  const before=capture(c)
  assert.equal(shader.uniforms.vegetationWindField.value,texture)
  assert.equal(shader.uniforms.vegetationWindBounds,c.field.bounds)
  assert.equal(shader.uniforms.vegetationWindBlend,c.field.blend)
  const reference=frame(actualField(f),c)
  assert.deepEqual(reference.copyWindImage(),packed)
  const bad=[
   {...f,blend:NaN},{...f,blend:2},{...f,cell:0},{...f,min:NaN},
   {...f,windImage:Array(4096).fill(NaN)},{...f,revision:-1},
   {...f,cell:1e200},{...f,min:1e100},{...f,windImage:new Uint8Array(4095)},
   {...f,size:16},{...f,windImage:undefined},
  ]
  for(const next of bad){
   assert.throws(()=>c.updateField(next))
   assert.deepEqual(capture(c),before);assert.equal(c.field.texture.value,texture);assert.equal(texture.image.data,packed)
   // Same CPU predicate rejects malformed shape before producing a pose.
   assert.throws(()=>frame(actualField(next),c))
   c.updateField(f);assert.deepEqual(capture(c),before)
  }
  c.updateField(null);assert.deepEqual(capture(c),before)
  g.climate.update(2.40,g.p.x,g.p.z,2.40);c.updateField(f);assert.equal(texture.version,before.version)
  g.climate.update(2.51,g.p.x,g.p.z,2.51);c.updateField(f);assert.equal(texture.version,before.version+1)
  prepared=prepareCampaignLink(g)
  const next=prepared.next.climate.field;assert.notEqual(next,f)
  const version=texture.version;c.updateField(next);assert.equal(texture.version,version+1)
  assert.deepEqual(c.field.texture.value.image.data,next.windImage)
  const expected=frame(actualField(next),c),actual=frame({size:32,bytes:packed,bounds:c.field.bounds.value.toArray(),blend:c.field.blend.value,revision:next.revision},c)
  for(let z=-24;z<=24;z+=3)for(let x=-24;x<=24;x+=3)assert.deepEqual(actual.sampleWind(x,z),expected.sampleWind(x,z))
  const now=capture(c),adapter={...next,revision:undefined};c.updateField(adapter)
  const cached=capture(c);assert.equal(cached.version,now.version+1)
  c.updateField(adapter);assert.deepEqual(capture(c),cached)
  assert.deepEqual(frame({...actualField(next),revision:undefined},c).copyWindImage(),packed)
 }finally{release();texture.dispose();mat.dispose();g.disposeMotion();g.disposeForestVisit();prepared?.next.disposeMotion();prepared?.next.disposeForestVisit()}
})
test('Studio and Veredas actual scalar weather clocks retain field absence, carry wind and reject float32 overflow before modifying uniforms',async()=>{
 const studio=makeWorld({...blank(),environment:{...environmentDefaults,mode:'outdoor',weather:'storm'}})
 const veredas=await farm(generate(4172))
 try{
  await veredas.settle()
  for(const host of [
   t=>{studio.climate.advance(t);return [studio.climate.state.windTravel,studio.climate.state.wind]},
   t=>{veredas.world.data.tick=Math.round(t*60);return [t,veredas.weather().state.wind]},
  ]){
   const c=createVegetationWindClock()
   assert.equal(c.field,null)
   for(let i=1;i<=60;i++){
    const [t,strength]=host(i/60);c.update(t,strength)
    assert.equal(c.time.value,t);assert.equal(c.strength.value,strength)
    assert.deepEqual(frame(null,c).origin,[0,0])
   }
   const before=capture(c)
   c.updateField({size:16,windImage:[]});assert.deepEqual(capture(c),before)
   for(const args of [[1e100,1,0,0],[1,1,1e100,0],[1,1,0,1e100],[1,3,0,0],[1,NaN,0,0]]){
    assert.throws(()=>c.update(...args));assert.deepEqual(capture(c),before)
    assert.throws(()=>vegetationPoseSnapshot({tick:0,time:args[0],strength:args[1],origin:args.slice(2)}))
   }
   c.update(61,2.6,-10,12)
   assert.deepEqual(capture(c),{time:61,strength:2.6,origin:[-10,12]})
  }
 }finally{veredas.world.dispose()}
})
