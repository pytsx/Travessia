import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createVoxelField,createVoxelScene,voxelRecipe} from '../engine/src/voxel-world.js'
import {prototypePhysicalMaterials as profiles} from '../engine/src/physical-materials.js'
import {prepareCharacters,characterWorld} from '../engine/src/character-controller.js'
import {rigidWorld,createTerrainPortGroup} from '../engine/src/rigid-bodies.js'
const base={version:1,seed:14527,chunks:[3,1,3],cellSize:1,ground:5.5,relief:0,cave:null,
 materials:['river-sand','dry-loam','fractured-scree'],mechanics:{version:1,profiles}}
const materialZones=[
 {min:[0,0],max:[8,8],material:'river-sand'},
 {min:[16,0],max:[24,8],material:'dry-loam'},
 {min:[0,16],max:[8,24],material:'fractured-scree'}
]
const recipe={...base,materialZones}
function triangles(m){
 const out=[]
 for(let i=0;i<m.indices.length;i+=3){
   const row=[]
   for(let j=0;j<3;j++){const n=m.indices[i+j];row.push(...m.vertices.subarray(n*3,n*3+3),...m.normals.subarray(n*3,n*3+3),...m.uv.subarray(n*2,n*2+2))}
   out.push(row.join(','))
 }
 return out.sort()
}
test('optional canonical closed material column zones: exact unchanged density and geometric triangles, reject overlap and invalid material/profile',()=>{
 const normalized=voxelRecipe(recipe),reversed=voxelRecipe({...recipe,materialZones:[...materialZones].reverse()})
 assert.deepEqual(normalized,reversed);assert.equal(Object.isFrozen(normalized.materialZones),true)
 const before=createVoxelField(base),after=createVoxelField(recipe)
 assert.notEqual(before.snapshot().recipeKey,after.snapshot().recipeKey)
 for(let z=0;z<=24;z++)for(let y=0;y<=8;y++)for(let x=0;x<=24;x++)assert.equal(before.sample(x,y,z)[0],after.sample(x,y,z)[0])
 for(const k of before.keys)assert.deepEqual(triangles(before.mesh(k)),triangles(after.mesh(k)))
 assert.deepEqual(after.mesh('0,0,0').groups.map(g=>g.materialIndex),[0])
 assert.deepEqual(after.mesh('2,0,0').groups.map(g=>g.materialIndex),[1])
 assert.deepEqual(after.mesh('0,0,2').groups.map(g=>g.materialIndex),[2])
 assert.ok(after.mesh('1,0,0').groups.length>1)
 assert.throws(()=>voxelRecipe({...recipe,materialZones:[...materialZones,{min:[8,8],max:[16,16],material:'dry-loam'}]}),/Overlapping/)
 assert.throws(()=>voxelRecipe({...recipe,materialZones:[{min:[0,0],max:[25,8],material:'river-sand'}]}))
 assert.throws(()=>voxelRecipe({...recipe,materialZones:[{min:[0,0],max:[8,8],material:'weathered-rock'}]}))
 const {mechanics,...legacy}=base
 assert.throws(()=>voxelRecipe({...legacy,materials:['river-sand','dry-loam'],materialZones:[materialZones[0]]}))
 assert.throws(()=>createVoxelField({...recipe,materialZones:materialZones.slice(0,2)},after.snapshot()))
 // Actual explicit occupancy edit delta takes precedence over authored
 // column zone; cannot be repainted for free by a later fill.
 const fill=after.prepare({revision:0,mode:'fill',center:[3,7,3],radius:1,material:2,workBudget:1e9})
 assert.ok(fill.changed>0);fill.commit();assert.equal(after.sample(3,7,3)[1],2)
 const saved=after.snapshot(),restored=createVoxelField(recipe,JSON.parse(JSON.stringify(saved)))
 assert.deepEqual(restored.snapshot(),saved)
 for(const k of restored.keys)assert.deepEqual(restored.mesh(k),after.mesh(k))
})
await prepareCharacters()
const datum={step:1,resolution:24,height:()=>0}
function setup(snapshot=null){
 const scene=new T.Scene(),rigid=rigidWorld(datum,{extent:12,streamedTerrain:true}),kcc=characterWorld(datum,{extent:12,streamedTerrain:true}),ports=createTerrainPortGroup([rigid,kcc]),records=new Map()
 const physics={addTerrain(...args){ports.addTerrain(...args);const [id,v,i,p]=args;records.set(id.split(':')[1],{id,v,i,p})},
   removeTerrain(id){ports.removeTerrain(id);records.delete(id.split(':')[1]);return true}}
 const world=createVoxelScene({recipe,snapshot,scene,physics,homogeneousTerrainMaterials:true,admitEdit:()=>true})
 return {world,rigid,kcc,ports,scene,records,dispose(){try{world.dispose();assert.equal(ports.terrainCount,0);assert.equal(records.size,0)}finally{ports.dispose();rigid.dispose();kcc.dispose()}}}
}
function actual(f){
 const patches=[
   {id:1,key:'0,0,0',material:'river-sand',x:-8,z:-8,minX:-12,maxX:-4,minZ:-12,maxZ:-4},
   {id:2,key:'2,0,0',material:'dry-loam',x:8,z:-8,minX:4,maxX:12,minZ:-12,maxZ:-4},
   {id:3,key:'0,0,2',material:'fractured-scree',x:-8,z:8,minX:-12,maxX:-4,minZ:4,maxZ:12}
 ]
 for(const row of patches){
   const r=f.records.get(row.key),native=f.rigid.terrainMaterial(r.id),expected=profiles[row.material]
   assert.deepEqual(native.profile,expected);assert.equal(native.mode,'mechanical')
   assert.ok(Math.abs(native.friction-expected.friction)<1e-6);assert.ok(Math.abs(native.restitution-expected.restitution)<1e-6)
   f.rigid.add({id:row.id,shape:'box',x:row.x,y:8,z:row.z,halfX:.25,halfZ:.25,height:.5,mass:1,
     friction:.3,restitution:0,dynamic:true})
   row.native={friction:native.friction,restitution:native.restitution}
 }
 const mixed=f.rigid.terrainMaterial(f.records.get('1,0,0').id);assert.equal(mixed.mode,'uniform-fallback');assert.equal(mixed.profile,null)
 assert.equal(f.ports.terrainCount,f.scene.children[0].children.length);assert.equal(f.ports.terrainCount,9)
 for(let i=0;i<120;i++)f.rigid.step()
 for(const row of patches){
   assert.ok(f.rigid.supported(row.id));row.start=f.rigid.pose(row.id)
   assert.ok(f.rigid.impulse(row.id,4,0))
   row.velocity=f.rigid.capture(row.id).linear
   assert.ok(Math.abs(row.velocity.x-4)<1e-6)
 }
 const stayed=(row,p)=>p.x-.25>row.minX&&p.x+.25<row.maxX&&p.z-.25>row.minZ&&p.z+.25<row.maxZ
 for(let i=0;i<180;i++){
   f.rigid.step()
   for(const row of patches)assert.ok(stayed(row,f.rigid.pose(row.id)),'native box left its own homogeneous patch')
 }
 for(const row of patches){
   row.end=f.rigid.pose(row.id);assert.ok(f.rigid.supported(row.id));row.distance=row.end.x-row.start.x
 }
 assert.ok(patches[0].distance>patches[1].distance&&patches[1].distance>patches[2].distance)
 return patches
}
test('single actual volumetric world, homogeneous sand/soil/stone patches with same native impulse produce different sliding',()=>{
 const f=setup();let snapshot,geometry,first
 try{
   snapshot=f.world.snapshot();geometry=f.world.navigationInput()
   first=actual(f);assert.equal(f.world.revision,0)
 }finally{f.dispose()}
 const reopened=setup(JSON.parse(JSON.stringify(snapshot)))
 try{
   assert.deepEqual(reopened.world.snapshot(),snapshot);assert.deepEqual(reopened.world.navigationInput(),geometry)
   const replay=actual(reopened);assert.deepEqual(replay,first)
   console.log('Single native material playground',JSON.stringify({triangles:geometry.indices.length/3,patches:first,stats:reopened.world.stats}))
 }finally{reopened.dispose()}
})
