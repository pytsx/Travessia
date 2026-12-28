import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createVoxelScene} from '../engine/src/voxel-world.js'
import {prototypePhysicalMaterials as profiles} from '../engine/src/physical-materials.js'
import {prepareCharacters,characterWorld} from '../engine/src/character-controller.js'
import {rigidWorld,createTerrainPortGroup} from '../engine/src/rigid-bodies.js'
await prepareCharacters()
// Deliberately bounded synthetic recipe: upper chunks all sand, lower
// chunks have multiple actual emitted material groups. Not a claim about
// a specific Divina level or arbitrary mixed material contacts.
const recipe={version:1,seed:14527,chunks:[2,2,2],cellSize:1,ground:9.3,relief:0,cave:null,
 materials:['river-sand','dry-loam','fractured-scree'],mechanics:{version:1,profiles}}
const datum={step:1,resolution:16,height:()=>0}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`)
function fixture(enabled){
 const scene=new T.Scene(),rigid=rigidWorld(datum,{extent:8,streamedTerrain:true}),
       kcc=characterWorld(datum,{extent:8,streamedTerrain:true}),native=createTerrainPortGroup([kcc,rigid])
 const active=new Map(),history=[],removed=[]
 let reject=false,allowed=true
 const physics={addTerrain(...args){
   if(reject)throw Error('Injected native stage failure')
   const [id,v,i,p]=args;assert.ok(!active.has(id))
   native.addTerrain(...args);active.set(id,{id,v,i,p,args:args.length});history.push(id)
 },removeTerrain(id){
   assert.ok(active.has(id));assert.equal(native.removeTerrain(id),true);active.delete(id);removed.push(id);return true
 }}
 const world=createVoxelScene({recipe,scene,physics,quality:0,admitEdit:()=>allowed,homogeneousTerrainMaterials:enabled})
 const registrations=()=>Object.fromEntries([...active].map(([id,value])=>[id.split(':')[1],value]))
 const assertAll=()=>{
   const records=registrations(),meshes=scene.children[0].children
   assert.equal(active.size,meshes.length);assert.equal(active.size,native.terrainCount)
   assert.equal(native.terrainCount,rigid.terrainCount);assert.equal(native.terrainCount,kcc.terrainCount)
   for(const mesh of meshes){
     const key=mesh.name.slice('Voxel '.length),r=records[key],groups=mesh.geometry.groups
     assert.ok(r)
     assert.equal(mesh.geometry.attributes.position.array,r.v);assert.equal(mesh.geometry.index.array,r.i)
     const nativeMaterial=rigid.terrainMaterial(r.id)
     assert.ok(nativeMaterial)
     if(enabled&&groups.length===1){
       const expected=profiles[recipe.materials[groups[0].materialIndex]]
       assert.equal(groups[0].count,r.i.length);assert.equal(r.args,4);assert.deepEqual(r.p,expected)
       assert.deepEqual(nativeMaterial.profile,expected);assert.equal(nativeMaterial.mode,'mechanical')
       close(nativeMaterial.friction,expected.friction);close(nativeMaterial.restitution,expected.restitution)
     }else{
       assert.equal(r.args,3);assert.equal(r.p,undefined);assert.equal(nativeMaterial.profile,null)
       assert.equal(nativeMaterial.mode,'uniform-fallback');close(nativeMaterial.friction,.65);close(nativeMaterial.restitution,0)
     }
   }
   return Object.fromEntries(Object.entries(records).map(([key,r])=>[key,rigid.terrainMaterial(r.id).mode]))
 }
 const finish=()=>{try{
   world.dispose();assert.equal(active.size,0);assert.equal(native.terrainCount,0);assert.equal(rigid.terrainCount,0);assert.equal(kcc.terrainCount,0)
   assert.equal(history.length,removed.length);assert.equal(new Set(removed).size,removed.length)
   for(const id of history)assert.equal(rigid.terrainMaterial(id),null)
 }finally{native.dispose();kcc.dispose();rigid.dispose()}}
 return {scene,world,rigid,kcc,native,active,registrations,assertAll,finish,setReject:v=>{reject=v},setAllowed:v=>{allowed=v}}
}
function walk(kcc){const p={x:-4,y:9.4,z:2,r:.36,vx:0,vy:0,vz:0,grounded:false}
 for(let i=0;i<140;i++)kcc.step(p,1/60,{dx:.05,dz:0});return p}
function slide(rigid){
 rigid.add({id:1,shape:'box',x:-4,y:10,z:-3,halfX:.25,halfZ:.25,height:.5,dynamic:true,mass:1,friction:.3,restitution:0})
 for(let i=0;i<120;i++)rigid.step()
 assert.ok(rigid.supported(1));const start=rigid.pose(1)
 assert.ok(rigid.impulse(1,4,0));for(let i=0;i<180;i++)rigid.step()
 const end=rigid.pose(1)
 assert.ok(rigid.supported(1));return {start,end,distance:end.x-start.x}
}
test('explicit homogeneous profile uses actual native collider coefficients; default and mixed single mesh unchanged',()=>{
 const plain=fixture(false);let geometry,baseline,fallbackSlide
 try{
   const tags=plain.assertAll();assert.ok(Object.values(tags).every(v=>v==='uniform-fallback'))
   geometry=plain.world.navigationInput();baseline=walk(plain.kcc);assert.ok(baseline.grounded&&baseline.x>2.5);fallbackSlide=slide(plain.rigid)
 }finally{plain.finish()}
 const f=fixture(true)
 try{
   const tags=f.assertAll();assert.equal(Object.values(tags).filter(v=>v==='mechanical').length,4)
   assert.equal(Object.values(tags).filter(v=>v==='uniform-fallback').length,4)
   assert.deepEqual(f.world.navigationInput(),geometry);assert.deepEqual(walk(f.kcc),baseline)
   const sandSlide=slide(f.rigid);assert.deepEqual(sandSlide.start,fallbackSlide.start);assert.ok(sandSlide.distance>fallbackSlide.distance+.01)
   console.log('Homogeneous native terrain',JSON.stringify({tags,baseline,triangles:geometry.indices.length/3,fallbackSlide,sandSlide}))
 }finally{f.finish()}
 const {mechanics,...legacy}=recipe
 assert.throws(()=>createVoxelScene({recipe:{...legacy,materials:['river-sand','fractured-scree']},
  scene:new T.Scene(),physics:{addTerrain(){},removeTerrain(){}},admitEdit:()=>true,homogeneousTerrainMaterials:true}),/require mechanical profiles/)
})
test('actual local fill reclassifies homogeneous to mixed and dig restores homogeneous, old native IDs cleaned exactly',()=>{
 const f=fixture(true),key='0,1,0'
 const request=(revision,mode,budget=1e9)=>({revision,mode,center:[3,11,3],radius:1,material:2,workBudget:budget})
 try{
   const tags=f.assertAll(),initial=f.registrations(),initialSnapshot=f.world.snapshot(),initialStats=f.world.stats
   assert.equal(tags[key],'mechanical')
   const oldId=initial[key].id,others=Object.fromEntries(Object.entries(initial).filter(([k])=>k!==key).map(([k,r])=>[k,r.id]))
   f.setAllowed(false);const denied=f.world.edit(request(0,'fill'))
   assert.equal(denied.status,'denied');assert.equal(denied.effort.spentJ,0)
   assert.deepEqual(f.world.snapshot(),initialSnapshot);assert.deepEqual(f.world.stats,initialStats);assert.equal(f.registrations()[key].id,oldId)
   f.setAllowed(true);f.setReject(true);assert.throws(()=>f.world.edit(request(0,'fill')),/Injected/)
   assert.deepEqual(f.world.snapshot(),initialSnapshot);assert.equal(f.registrations()[key].id,oldId);f.assertAll()
   f.setReject(false);const fill=f.world.edit(request(0,'fill'))
   assert.equal(fill.status,'committed');assert.deepEqual(fill.dirty,[key]);assert.equal(fill.revision,1)
   assert.equal(f.assertAll()[key],'uniform-fallback');const mixedId=f.registrations()[key].id
   assert.notEqual(mixedId,oldId);assert.equal(f.rigid.terrainMaterial(oldId),null)
   assert.deepEqual(Object.fromEntries(Object.entries(f.registrations()).filter(([k])=>k!==key).map(([k,r])=>[k,r.id])),others)
   assert.equal(f.world.edit(request(1,'dig',0)).status,'denied');assert.equal(f.registrations()[key].id,mixedId)
   const mixedSnapshot=f.world.snapshot()
   assert.equal(f.world.revision,1)
   const dig=f.world.edit(request(1,'dig'));assert.equal(dig.status,'committed');assert.deepEqual(dig.dirty,[key]);assert.equal(dig.revision,2)
   assert.equal(f.assertAll()[key],'mechanical');const restored=f.registrations()[key].id
   assert.notEqual(restored,mixedId);assert.equal(f.rigid.terrainMaterial(mixedId),null)
   assert.equal(f.rigid.terrainMaterial(restored).profile.friction,.48)
   assert.deepEqual(Object.fromEntries(Object.entries(f.registrations()).filter(([k])=>k!==key).map(([k,r])=>[k,r.id])),others)
   assert.notDeepEqual(f.world.snapshot(),mixedSnapshot)
   console.log('Atomic homogeneous→mixed→homogeneous',JSON.stringify({oldId,mixedId,restored,fill,dig,stats:f.world.stats}))
 }finally{f.finish()}
})
