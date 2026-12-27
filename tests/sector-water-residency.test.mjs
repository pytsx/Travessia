import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {terrainGrid,shallowBasin,spawnCharacter} from '@travessia/engine'
import {createTerrainResidency,atmosphereDome,volume,waveTexture,shallowWaterSurface} from '@travessia/engine/graphics'
import {characterWorld} from '@travessia/engine/character-controller'
import {studioSpec,movementProfile} from '../studio/world.js'
import {studioMotion} from '../studio/player-motion.js'
const dt=1/60,origin={x:62.3,z:10},components=[[.38,.21,1.8,.015],[.54,-.3,1.34,.009]]
function host(wet){
 const field=terrainGrid(128,512,()=>0),scene=new T.Scene(),material=new T.MeshStandardMaterial()
 const basin=wet?shallowBasin(field,{x:64,z:10,width:8,depth:.32,current:[.15,0],components,sharpness:.12}):null
 if(basin){basin.seal();field.shallowWater=basin}
 const physics=characterWorld(field,{streamedTerrain:true,extent:128,resolution:512,bounds:{x:128,z:128},splitSupport:false})
 const resident=createTerrainResidency({field,scene,material,physics,radius:1,budget:2,frameBudget:3}),body=spawnCharacter(studioSpec,origin),motion=studioMotion(movementProfile('explore'))
 let time=0
 return {field,scene,basin,physics,resident,body,async prepare(at){for(let i=0;i<1000&&!resident.ready(at);i++){resident.update(at);await new Promise(r=>setImmediate(r))};assert.ok(resident.ready(at))},
   async step(input){
     const to={x:body.x+.12,z:body.z}
     for(let i=0;i<1000&&!resident.ready(body,to,body.r);i++){resident.update(body);await new Promise(r=>setImmediate(r))}
     assert.ok(resident.ready(body,to,body.r));resident.update(body);await new Promise(r=>setImmediate(r));time+=dt;motion.step(body,dt,input,field,physics,()=>{},basin?{time,swell:1.23}:undefined)},
   dispose(){resident.dispose();physics.dispose();material.dispose()}}
}
test('bounded native shallow basin crossing 64m sector seam preserves bed geometry, wading, current, reflection and return after residency changes',async()=>{
 const wet=host(true),dry=host(false),clouds=volume(),ripples=waveTexture();let sky,surface
 try{
  await wet.prepare(wet.body);await dry.prepare(dry.body)
  const f=wet.field,b=wet.basin,original=f.heights.slice()
  assert.ok(b.depth(63.9,10)>.3&&b.depth(64.1,10)>.3)
  wet.scene.fog=new T.FogExp2(0xa1bdce,.016)
  sky=atmosphereDome(wet.scene,{clouds,pole:0x386fb4,horizon:0xc2e2ee,glow:0xffefc1,cloudDark:0x61789b,cloudLight:0xfff9ee,starDir:[.4,.8,-.44]})
  surface=shallowWaterSurface(wet.scene,b,{sky:sky.uniforms,ripples})
  const pos=surface.mesh.geometry.attributes.position,depth=surface.mesh.geometry.attributes.depth
  let west=false,east=false
  for(let i=0;i<pos.count;i++){if(pos.getX(i)<64)west=true;if(pos.getX(i)>64)east=true;assert.ok(Math.abs(depth.getX(i)-b.depth(pos.getX(i),pos.getZ(i)))<1e-6)}
  assert.ok(west&&east);assert.equal(surface.mesh.material.uniforms.swell,sky.uniforms.swell);assert.ok(surface.mesh.material.uniforms.mirrorMap.value?.isTexture)
  for(let i=0;i<45;i++){await wet.step({});await dry.step({})}
  assert.ok(wet.body.x>origin.x&&Math.abs(dry.body.x-origin.x)<1e-5,'native water current moves only submerged body')
  const beforeWet=wet.body.x,beforeDry=dry.body.x
  for(let i=0;i<90;i++){await wet.step({x:1});await dry.step({x:1})}
  assert.ok(wet.body.x>64&&dry.body.x>64);assert.ok(dry.body.x-beforeDry>wet.body.x-beforeWet+.12,'native wading is slower than dry crossing')
  assert.ok(Math.abs(wet.body.y)<.04&&wet.body.grounded)
  surface.update(2,null,[{x:wet.body.x,z:wet.body.z,strength:.6}]);assert.equal(surface.mesh.material.uniforms.clock.value,2)
  // Move the host's streaming focus, not a player position. The global
  // authoritative carved basin persists while its terrain resources unload.
  const remote={x:-112,z:-104}
  await wet.prepare(remote);for(let i=0;i<25;i++){wet.resident.update(remote);await new Promise(r=>setImmediate(r))}
  assert.equal(wet.resident.ready(origin),false);assert.ok(wet.resident.stats.released>0)
  await wet.prepare(origin);assert.equal(wet.resident.ready(origin),true);assert.deepEqual(f.heights,original);assert.ok(b.depth(64,10)>.3)
  console.log('real sector water',{wet:wet.body.x-beforeWet,dry:dry.body.x-beforeDry,wetAt:wet.body.x,depth:b.depth(64,10),resident:wet.resident.stats})
 }finally{surface?.dispose();sky?.dispose();ripples.dispose();clouds.dispose();wet.dispose();dry.dispose()}
 assert.equal(wet.scene.children.length,0);assert.equal(wet.resident.stats.physics,0)
})
