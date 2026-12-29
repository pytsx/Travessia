import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { generateWorld, finishSteps } from '@travessia/engine'
import { relief } from '../games/divina-comedia/src/relevo.js' // oracle only, never Studio runtime
import { gameSpec } from '../games/divina-comedia/game.js'
import { terrainProfileBounds,terrainProfileField,terrainProfileSpec,terrainProfileSteps,validateTerrainProfile } from '../studio/terrain-profile.js'
const selva=JSON.parse(readFileSync(new URL('./fixtures/selva-terrain-profile-v1.json',import.meta.url),'utf8'))
const hills={version:1,size:[64,64],margin:0,resolution:128,seed:99172,biome:'neutral-hills',weather:'clear',hour:9,relief:[{amplitude:3.2,frequency:.075},{amplitude:1.1,frequency:.2,x:3,z:-1}],paths:[{from:[-14,16],to:[9,-12],width:2.5}]}
const hash=field=>createHash('sha256').update(Buffer.from(field.heights.buffer,field.heights.byteOffset,field.heights.byteLength)).digest('hex')
function parity(a,b){assert.equal(a.heights.length,b.heights.length);assert.deepEqual(a.heights,b.heights);assert.equal(a.step,b.step);assert.deepEqual(a.bounds,b.bounds);assert.equal(hash(a),hash(b))}
test('Selva first-region exact authored field (real game oracle): full grid, interpolation, river bank and walking support',()=>{
 const original={...gameSpec.world,...gameSpec.variants[0],seed:234890}
 const spec=terrainProfileSpec(selva)
 for(const k of ['size','margin','resolution','seed','biome','weather','hour','water'])assert.deepEqual(spec[k],original[k],k)
 for(const k of Object.keys(original.valley))assert.deepEqual(spec.valley[k],original.valley[k],k)
 const old=relief(0,234890),next=terrainProfileField(selva),yields=terrainProfileSteps(selva),asyncEquivalent=finishSteps(yields)
 parity(old,next);parity(next,asyncEquivalent)
 assert.deepEqual(terrainProfileBounds(selva),{playable:56,extent:72,width:144,resolution:192,step:.75,vertices:37249})
 assert.equal(old.crossing,16);assert.equal(next.crossing,old.crossing)
 // Exact interpolation at a non-grid sample on both sides and in water,
 // including the native bridge/stair surface distinct from bed geometry.
 let samples=0,wet=0,bridge=0,distinct=0
 for(let ix=0;ix<=28;ix++)for(let iz=0;iz<=28;iz++){
  const x=-71.88+ix*5.127,z=-71.6+iz*5.109
  for(const k of ['bed','height','bank','depth','cameraHeight','pace','bridge'])assert.equal(next[k](x,z),old[k](x,z),`${k}/${x}/${z}`)
  if(old.depth(x,z)>0)wet++;if(old.bridge(x,z))bridge++;if(old.height(x,z)!==old.bed(x,z))distinct++;samples++
 }
 for(let x=-10;x<=10;x+=.625)for(let z=old.crossing-10;z<=old.crossing+10;z+=.625){
  for(const k of ['river','radius','surface','path','deck','bed','height','depth','bridge','pace']){
   const args=k==='deck'||k==='path'?[z]:[x,z];assert.equal(next[k](...args),old[k](...args),`${k}/${x}/${z}`)
  }
  const body={x,z,y:0};for(const t of [0,.37,2.4]){assert.equal(next.submerged(body,t),old.submerged(body,t));assert.deepEqual(next.drift(body,t,1/60),old.drift(body,t,1/60));assert.equal(next.swell.at(x,z,t),old.swell.at(x,z,t))}
  if(old.depth(x,z)>0)wet++;if(old.bridge(x,z))bridge++;if(old.height(x,z)!==old.bed(x,z))distinct++;samples++
 }
 assert.ok(wet>0&&bridge>0&&distinct>0);assert.equal(next.bridge(0,16),true);assert.equal(next.height(0,16),next.deck(16));assert.notEqual(next.bed(0,16),next.height(0,16))
 console.log('Selva exact terrain oracle',JSON.stringify({sha256:hash(next),vertices:next.heights.length,samples,wet,bridge,distinct,crossing:next.crossing,bed:next.bed(0,16),walk:next.height(0,16)}))
})
test('independent neutral hills/path field and alternate seed river profile use same public generator, not a Selva constant',()=>{
 const h=terrainProfileField(hills),direct=generateWorld(terrainProfileSpec(hills));parity(h,direct);parity(h,finishSteps(terrainProfileSteps(hills)));assert.deepEqual(h.paths,hills.paths)
 assert.deepEqual(terrainProfileBounds(hills),{playable:32,extent:32,width:64,resolution:128,step:.5,vertices:16641})
 assert.notEqual(h.height(-10,-10),h.height(10,10))
 const changed={...selva,seed:7812,biome:'neutral-valley',weather:'rain',hour:12,valley:{...selva.valley,variant:2,amplitude:6,radius:2.7,grade:.06,ridges:'waves',crossingOffset:11},water:{components:[[.8,.3,1.4,.03]],sharpness:.1,current:[.23,-.06]}}
 const a=terrainProfileField(changed);parity(a,generateWorld(terrainProfileSpec(changed)));assert.notEqual(hash(a),hash(terrainProfileField(selva)));assert.notEqual(a.crossing,16)
 console.log('Neutral native profiles',JSON.stringify({hillsHash:hash(h),valleyHash:hash(a),crossing:a.crossing}))
})
test('bounded typed scene profile roundtrip, legacy absence; rejects unsupported generators, unsafe budgets, extra commands and false valley routes',()=>{
 assert.equal(validateTerrainProfile(undefined),undefined);assert.deepEqual(validateTerrainProfile(JSON.parse(JSON.stringify(selva))),selva)
 const copy=validateTerrainProfile(selva);copy.valley.radius=7;assert.equal(selva.valley.radius,3.45)
 for(const bad of [{...selva,version:2},{...selva,generator:'custom'},{...selva,sample:'function(){}'},{...selva,size:[112,128]},{...selva,size:[1000,1000]},{...selva,margin:100},{...selva,resolution:2048},{...hills,size:[16,16],resolution:512},{...hills,seed:-1},{...hills,paths:[{from:[0,0],to:[40,0],width:1}]},{...hills,paths:[{from:[1,1],to:[1,1],width:2}]},{...hills,relief:[{amplitude:0,frequency:0}]},{...selva,relief:[]},{...selva,water:undefined},{...selva,valley:{...selva.valley,crossingOffset:55}},{...selva,valley:{...selva.valley,start:17}},{...selva,valley:{...selva.valley,amplitude:1e6}},{...selva,water:{...selva.water,current:[2,2]}},{...selva,water:{...selva.water,components:[[1,0,2,.9]]}},{...selva,water:{...selva.water,level:5}},{...hills,water:selva.water}])assert.throws(()=>validateTerrainProfile(bad),RangeError)
})

test('optional ridge roundness preserves old v1 profiles and authors bounded native shape',()=>{
 const {ridgeRoundness,rockRelief,earthRelief,reliefPatchSize,...valley}=selva.valley
 const legacy={...selva,valley},zero={...legacy,valley:{...valley,ridgeRoundness:0}}
 assert.deepEqual(validateTerrainProfile(legacy),legacy)
 parity(terrainProfileField(legacy),terrainProfileField(zero))
 assert.equal(hash(terrainProfileField(legacy)),'4e66c4e617305f8e99635b3c6392641cdff2c9bfb0ada4cac1831ab4bcd43199')
 assert.notEqual(hash(terrainProfileField(selva)),hash(terrainProfileField(legacy)))
 for(const n of [-.01,.251,NaN,null,'0.12'])assert.throws(()=>validateTerrainProfile({...legacy,valley:{...valley,ridgeRoundness:n}}),RangeError)
})
