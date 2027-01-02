import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,makeWorld,validate,worldExtent,defaultBasin} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {territory,regionalOrigin,livingEnvironment} from '@travessia/engine/living-environment'

const copy=value=>JSON.parse(JSON.stringify(value))

test('authored native shallow water drives only nearby ecological moisture and moss, with exact cold continuation',()=>{
 const doc=validate({...blank(),seed:42,relief:'flat',
  environment:{...environmentDefaults,mode:'outdoor',surface:'procedural',weather:'clear'},
  water:{...defaultBasin},ecology:territory(42)})
 const wet=makeWorld(copy(doc)),{ecology,...without}=doc
 // Control retains the exact carved and sealed bed. Only the water query
 // port is removed before binding the ordinary native ecology authority.
 const dry=makeWorld(copy(without))
 delete dry.field.shallowWater
 const a=livingEnvironment({field:dry.field,extent:worldExtent(doc),recipe:ecology,
  climatology:regionalOrigin(ecology),protectedSites:[{...(doc.playerSpawn??{x:0,z:7}),radius:1.55}],
  paths:dry.field.spec.paths??[],readOnlyBed:true})
 const b=wet.field.ecology,f=b.map.fields,g=a.map.fields
 assert.deepEqual(wet.field.heights,dry.field.heights)
 assert(Math.abs(wet.water.depth(0,2)-.32)<1e-6)
 const near=[],far=[],dryShore=[],submerged=[]
 for(let i=0;i<f.riparian.length;i++){
  const x=b.map.at(i%32),z=b.map.at(Math.floor(i/32))
  assert.equal(g.riparian[i],0)
  if(f.riparian[i]>0){
   near.push(i)
   ;(wet.water.depth(x,z)>.01?submerged:dryShore).push(i)
  }else far.push(i)
 }
 assert.equal(near.length,48);assert.equal(far.length,976)
 assert(dryShore.length>0&&submerged.length>0)
 function observe(){
  for(const k of ['height','canopy'])assert.deepEqual(f[k],g[k])
  for(const k of ['moisture','moss','cover']){
   for(const i of near)assert(f[k][i]>g[k][i],k+' at '+i)
   for(const i of far)assert.equal(f[k][i],g[k][i],k+' at '+i)
  }
  return Object.fromEntries(['moisture','moss','cover'].map(k=>[k,[
   Math.min(...dryShore.map(i=>f[k][i]-g[k][i])),Math.max(...dryShore.map(i=>f[k][i]-g[k][i]))
  ]]))
 }
 const initial=observe()
 for(let i=1;i<=5760;i++){
  wet.climate.advance(i/60)
  assert.equal(a.step(wet.climate.sampleAt),b.step(wet.climate.sampleAt))
 }
 assert.equal(b.day,3)
 const after=observe(),snapshot=copy(b.checkpoint()),sky=copy(wet.climate.checkpoint())
 const cold=makeWorld(copy(doc),snapshot,{time:96,elapsed:wet.climate.elapsed,sky})
 assert.deepEqual(cold.field.ecology.checkpoint(),b.checkpoint())
 assert.deepEqual(cold.climate.checkpoint(),wet.climate.checkpoint())
 for(let i=5761;i<=7680;i++){
  wet.climate.advance(i/60);cold.climate.advance(i/60)
  assert.equal(b.step(wet.climate.sampleAt),cold.field.ecology.step(cold.climate.sampleAt))
 }
 assert.equal(b.day,4)
 assert.deepEqual(cold.field.ecology.checkpoint(),b.checkpoint())
 assert.deepEqual(cold.field.ecology.points,b.points)
 // The continuous visual wind travel sums may differ by a few Float64
 // ULPs after cold reopen. This proof is exact for the ecological owner
 // and all other climate state, not a visual wind-phase test.
 const {windTravelX:cx,windTravelZ:cz,...coldSky}=cold.climate.checkpoint()
 const {windTravelX:wx,windTravelZ:wz,...liveSky}=wet.climate.checkpoint()
 assert.deepEqual(coldSky,liveSky)
 for(const [a,b] of [[cx,wx],[cz,wz]])assert(Math.abs(a-b)<=8*Number.EPSILON*Math.max(1,Math.abs(b)))
 console.log('Static basin ecology',JSON.stringify({near:near.length,far:far.length,
  dryShore:dryShore.length,submerged:submerged.length,initialDryShoreDelta:initial,afterThreeDaysDryShoreDelta:after,coldReplay:true}))
})
