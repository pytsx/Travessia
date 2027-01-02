import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {voxelRecipe} from '../engine/src/voxel-world.js'
import {prepareCharacters} from '../engine/src/character-controller.js'
import {blank,validate,makeWorld,simulate,studioSpec,worldExtent} from '../studio/world.js'
import {mountStudioVoxelPreview} from '../studio/voxel-preview.js'
import {environmentDefaults} from '../studio/environment.js'
import {territory,livingEnvironment} from '../engine/src/living-environment.js'
import {prototypeResistance} from '../engine/src/physical-materials.js'

await prepareCharacters()
const mode='native-substrate-v1',unit=x=>Math.max(0,Math.min(1,x))
const stroke=(kind,x,z,radius)=>({kind,points:[[x,z]],radius,softness:.45,strength:1,erase:false})
const recipe=id=>voxelRecipe({version:1,seed:318726,chunks:[2,2,2],cellSize:1.25,ground:6.5,relief:.6,cave:{y:2.5,z:8,radius:1.5},materials:[id,'dry-loam']})
function fixture(id){
 const doc=validate({...blank(),environment:{...environmentDefaults,mode:'outdoor',surface:'plain'},
  voxelTerrain:{version:1,recipe:structuredClone(recipe(id))},ecology:{...territory(42),strokes:[stroke('forest',0,0,7),stroke('reserve',-5,-5,2)]}})
 const w=makeWorld(doc),sim=simulate(doc,w,new Map()),scene=new T.Scene()
 let mount
 try{
  mount=mountStudioVoxelPreview({scene,document:w.voxel,spec:studioSpec,field:w.field,rigidPort:sim.voxelPort,quality:0})
  const spawn=mount.resolveSpawn(doc.playerSpawn)
  w.field.bindHabitat(mount.habitatInput(),spawn)
  const surface=w.field.cartographicSurface,legacy=w.field.ecology
  const base={recipe:doc.ecology,field:surface,extent:worldExtent(doc),climatology:legacy.climate,readOnlyBed:true,protectedSites:[{x:spawn.x,z:spawn.z,radius:1.55}]}
  return {doc,w,mount,surface,legacy,base,create:(options={})=>livingEnvironment({...base,...options}),dispose(){mount.dispose();sim.dispose()}}
 }catch(error){mount?.dispose();sim.dispose();throw error}
}
function snapshotFields(e){return Object.fromEntries(Object.entries(e.map.fields).map(([k,v])=>[k,v.slice()]))}
function expected(before,i,material){
 const abr=material===null?0:.94*before.slope[i]*(1-before.cover[i])*.052*(1-prototypeResistance[material].cohesion)
 return Math.fround(unit(before.sediment[i]+.94*(1-before.slope[i])*(.014*before.drainage[i]+.009*before.riparian[i])-abr-.001))
}
test('actual Studio native voxel river-sand and scree use their physical named resistance for normalized rain abrasion, not optical classes',()=>{
 const opened=[]
 try{
  for(const id of ['river-sand','fractured-scree']){
   const f=fixture(id);opened.push(f)
   const original=f.mount.navigationInput(),habitat=f.mount.habitatInput(),stats=f.mount.stats
   let reads=0
   const source={...f.surface,surfaceMaterialAt(x,z){reads++;return f.surface.surfaceMaterialAt(x,z)}}
   const native=f.create({field:source,abrasionMode:mode}),legacy=f.legacy,manualLegacy=f.create({abrasionMode:'legacy'})
   const a=snapshotFields(native),b=snapshotFields(legacy)
   assert.deepEqual(a,b,'mode changes only dynamic susceptibility, not the native initial habitat')
   assert.deepEqual(native.points,legacy.points)
   assert.deepEqual(legacy.checkpoint(),manualLegacy.checkpoint())
   assert.equal(reads,native.map.n**2,'capture native material once per admitted parcel cell')
   const protection=[]
   for(let i=0;i<native.map.n**2;i++){
    const x=native.map.at(i%native.map.n),z=native.map.at(Math.floor(i/native.map.n));if(native.protectedAt(x,z))protection.push(i)
   }
   assert.ok(protection.length>0)
   native.advanceDays(1,'rain');legacy.advanceDays(1,'rain');manualLegacy.advanceDays(1,'rain')
   assert.deepEqual(manualLegacy.checkpoint(),legacy.checkpoint())
   let mismatch=0,changed=0,protectedCount=0
   for(let i=0;i<native.map.n**2;i++){
    const x=native.map.at(i%native.map.n),z=native.map.at(Math.floor(i/native.map.n)),actual=f.surface.surfaceMaterialAt(x,z)
    const inferred=b.rock[i]>.65?'fractured-scree':b.sediment[i]>.37?'river-sand':'dry-loam'
    assert.equal(native.map.fields.sediment[i],expected(a,i,actual))
    assert.equal(legacy.map.fields.sediment[i],expected(b,i,inferred))
    if(actual!==inferred)mismatch++
    if(native.map.fields.sediment[i]!==legacy.map.fields.sediment[i])changed++
    if(native.protectedAt(x,z)){protectedCount++;assert.equal(native.map.fields.height[i],a.height[i]);assert(protection.includes(i))}
   }
   assert.ok(mismatch>50&&changed>50)
   assert.equal(protectedCount,protection.length)
   assert.equal(reads,native.map.n**2,'no material callback during live advancement')
   assert.equal(native.navigationObstacleSource().geometryRevision,0)
   assert.deepEqual(native.points,legacy.points)
   assert.deepEqual(native.map.fields.height,a.height)
   assert.deepEqual(f.mount.navigationInput(),original)
   assert.deepEqual(f.mount.habitatInput(),habitat)
   assert.deepEqual(f.mount.stats,stats)
   const saved=native.checkpoint()
   assert.equal(saved.abrasionMode,mode);assert.match(saved.abrasionSource,/^[a-f0-9]{8}$/)
   assert(!Object.hasOwn(legacy.checkpoint(),'abrasionMode'))
   assert.throws(()=>f.create({snapshot:saved}),/incompatível/)
   assert.throws(()=>f.create({snapshot:legacy.checkpoint(),abrasionMode:mode}),/incompatível/)
   const cold=fixture(id);opened.push(cold)
   const reread=cold.create({snapshot:JSON.parse(JSON.stringify(saved)),abrasionMode:mode})
   assert.deepEqual(reread.checkpoint(),saved)
   assert.deepEqual(reread.points,native.points)
   for(const e of [native,reread]){e.advanceDays(2,'dry');for(let i=0;i<173;i++)e.step(()=>({rain:.4,humidity:.7,temperature:.3}))}
   assert.deepEqual(reread.checkpoint(),native.checkpoint())
   assert.equal(reads,native.map.n**2)
   assert.deepEqual(f.mount.navigationInput(),original)
   console.log('native normalized abrasion',JSON.stringify({id,mismatch,changed,protectedCount,physicalVertices:original.positions.length/3,reads,source:saved.abrasionSource}))
  }
  const a=opened[0],b=opened[2],saved=a.create({abrasionMode:mode}).checkpoint()
  assert.throws(()=>b.create({abrasionMode:mode,snapshot:saved}),/incompatível/)
 }finally{for(const f of opened.reverse())f.dispose()}
})
test('opt-in unknown/ambiguous substrate fails admission; fingerprint detects false same-key material and a changed owner cannot advance',()=>{
 const f=fixture('river-sand')
 try{
  const e=f.create({abrasionMode:mode}),saved=e.checkpoint()
  for(const materialAt of [()=>null,()=>undefined,()=> 'unsupported'])
   assert.throws(()=>f.create({field:{...f.surface,surfaceMaterialAt:materialAt},abrasionMode:mode}),/Unknown native abrasion material/)
  assert.throws(()=>f.create({field:{...f.surface,surfaceMaterialAt:()=> 'fractured-scree'},abrasionMode:mode,snapshot:saved}),/incompatível/)
  assert.throws(()=>f.create({field:{...f.surface,hasSurface:()=>false,surfaceMaterialAt:()=> 'river-sand'},abrasionMode:mode}),/Unknown native abrasion material/)
  assert.throws(()=>f.create({field:{...f.surface,hasSurface:()=>false,surfaceMaterialAt:()=>undefined},abrasionMode:mode}),/Unknown native abrasion material/)
  const mutating={...f.surface};mutating.surfaceMaterialAt=(x,z)=>{mutating.revision++;return f.surface.surfaceMaterialAt(x,z)}
  assert.throws(()=>f.create({field:mutating,abrasionMode:mode}),/substrate changed/)
  for(const marker of [{...saved,abrasionMode:'legacy'},{...saved,abrasionSource:'00000000'}]){
   assert.throws(()=>f.create({snapshot:marker,abrasionMode:mode}),/incompatível/)
  }
  assert.throws(()=>f.create({abrasionMode:mode,readOnlyBed:false}),/read-only substrate/)
  assert.throws(()=>f.create({abrasionMode:mode,field:{height:()=>0}}),/known read-only substrate/)
  const owned={...f.surface},native=f.create({field:owned,abrasionMode:mode}),prior=native.checkpoint()
  const old=owned.revision;owned.revision++
  assert.throws(()=>native.step(()=>({rain:1})),/substrate changed/)
  owned.revision=old
  assert.deepEqual(native.checkpoint(),prior)
  // Explicitly known absence is not an unknown material on a real surface.
  // The synthetic contract-only void witness must not receive resistance
  // from an invented soil type, and remains protected from placement.
  const x=e.map.at(8),z=e.map.at(8),i=8*e.map.n+8,absent=(a,b)=>a===x&&b===z
  const voidField={...f.surface,hasSurface:(a,b)=>!absent(a,b)&&f.surface.hasSurface(a,b),
    surfaceMaterialAt:(a,b)=>absent(a,b)?null:f.surface.surfaceMaterialAt(a,b)}
  const absentEnv=f.create({field:voidField,abrasionMode:mode}),before=snapshotFields(absentEnv)
  assert(absentEnv.protectedAt(x,z))
  absentEnv.advanceDays(1,'rain');assert.equal(absentEnv.map.fields.sediment[i],expected(before,i,null))
 }finally{f.dispose()}
})
