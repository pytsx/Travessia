import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createVoxelScene,voxelCellRecipe} from '../engine/src/voxel-world.js'
import {characterWorld,prepareCharacters} from '../engine/src/character-controller.js'
import {materialCatalogue} from '../engine/src/material-catalogue.js'
import {surfacePool} from '../engine/src/pbr-surfaces.js'
import {deriveVoxelOpticalMixStudy,createVoxelMaterialTransition} from '../engine/src/pbr-material-transition.js'
import {bakeSelvaVoxelProof} from '../games/divina-comedia/src/selva-voxel-source.js'
await prepareCharacters()
const recipe=bakeSelvaVoxelProof({fine:true,natural:true}).recipe
function mount(blend,snapshot=null){
 const scene=new T.Scene(),pool=surfacePool(),kcc=characterWorld({height:()=>0,step:1,resolution:24},{extent:6,splitSupport:true,streamedTerrain:true,terrainOcclusion:true}),native=new Map();let denied=false,failAt=0,adds=0
 const physics={addTerrain(id,v,i){adds++;if(failAt&&adds===failAt)return false;kcc.addTerrain(id,v,i);native.set(id,{v,i});return true},removeTerrain(id){assert.ok(native.delete(id));return kcc.removeTerrain(id)}}
 const world=createVoxelScene({recipe,snapshot,scene,physics,pool,materialTransition:blend,admitEdit:()=>!denied})
 const meshes=()=>new Map(scene.getObjectByName('VoxelWorld').children.map(m=>[m.name,m]))
 const route=()=>{const p={x:0,y:3.6,z:0,r:.36,vx:0,vy:0,vz:0,grounded:false};for(let i=0;i<65;i++)kcc.step(p,1/60,{dx:0,dz:-.03});return p}
 return {world,scene,pool,kcc,native,meshes,route,deny(v){denied=v},inject(){failAt=adds+2},clear(){failAt=0},dispose(){world.dispose();assert.equal(native.size,0);assert.equal(pool.stats.materials,0);kcc.dispose();pool.dispose()}}
}
function weightsEqual(base,blend){
 assert.deepEqual(base.world.snapshot(),blend.world.snapshot());assert.deepEqual(base.world.navigationInput(),blend.world.navigationInput());assert.deepEqual(base.route(),blend.route());assert.deepEqual(base.pool.stats,blend.pool.stats)
 const left=base.meshes(),right=blend.meshes(),ordered=[...left.keys()].sort(),expected=deriveVoxelOpticalMixStudy(ordered.map(k=>left.get(k)))
 for(let j=0;j<ordered.length;j++){const a=left.get(ordered[j]),b=right.get(ordered[j]);assert.deepEqual(a.geometry.groups,b.geometry.groups);for(const k of ['position','normal','uv'])assert.deepEqual(a.geometry.getAttribute(k).array,b.geometry.getAttribute(k).array);assert.deepEqual(a.geometry.index.array,b.geometry.index.array);assert.deepEqual(b.geometry.getAttribute('voxelOpticalMix').array,expected.arrays[j]);assert.ok([...blend.native.values()].some(r=>r.v===b.geometry.attributes.position.array&&r.i===b.geometry.index.array));assert.ok(!a.geometry.hasAttribute('voxelOpticalMix'))}
 const {opticalTransition,...physical}=blend.world.stats;assert.deepEqual(physical,base.world.stats);assert.equal(opticalTransition.extraAttributeBytes,expected.stats.extraAttributeBytes);assert.equal(opticalTransition.mixedPositions,expected.stats.mixedPositions)
}
test('optional material transition commits all prospective neighbor weights, retains native groups/maps, dig/fill/reload and rollback exactly',()=>{
 let a=mount(false),b=mount(true),reopenA,reopenB,disposed=false,cloneDisposed=0,mapDisposed=0
 try{
  const clone=[...b.meshes().values()][0].material[0],sources=[...a.meshes().values()][0].material,maps=new Set([clone.map,clone.normalMap,clone.roughnessMap]);clone.addEventListener('dispose',()=>cloneDisposed++);for(const t of maps)t.addEventListener('dispose',()=>mapDisposed++)
  weightsEqual(a,b);const initial=b.meshes(),beforeAttrs=new Map([...initial].map(([k,m])=>[k,m.geometry.getAttribute('voxelOpticalMix')])),initialNative=new Map(b.native),snapshot=b.world.snapshot(),stats=b.world.stats
  const req={revision:0,mode:'dig',center:b.world.lattice(0,3,3),radius:2,material:1,workBudget:1e6}
  b.deny(true);assert.equal(b.world.edit(req).status,'denied');b.deny(false);assert.deepEqual(b.world.snapshot(),snapshot);assert.deepEqual(b.world.stats,stats)
  b.inject();assert.throws(()=>b.world.edit(req),/native add refused/);b.clear();assert.deepEqual(b.world.snapshot(),snapshot);assert.deepEqual(b.world.stats,stats);assert.equal(b.world.failed,null);assert.deepEqual(b.native,initialNative);for(const [k,m] of b.meshes()){assert.equal(m,initial.get(k));assert.equal(m.geometry.getAttribute('voxelOpticalMix'),beforeAttrs.get(k))}
  const accepted=a.world.edit(req),acceptedB=b.world.edit(req);assert.equal(accepted.status,'committed');assert.deepEqual(accepted,acceptedB);weightsEqual(a,b)
  const after=b.meshes(),untouched=[...initial.keys()].filter(k=>after.get(k)===initial.get(k));assert.ok(untouched.length>0);for(const k of untouched)assert.equal(after.get(k).geometry.getAttribute('voxelOpticalMix'),beforeAttrs.get(k));assert.ok([...after.values()].every(m=>m.material[0]===clone&&m.material[1]===clone));assert.equal(cloneDisposed,0);assert.equal(mapDisposed,0)
  const statsAfterDig=b.world.stats.opticalTransition,fill={...req,revision:1,mode:'fill',material:0};const result=a.world.edit(fill),resultB=b.world.edit(fill);assert.equal(result.status,'committed');assert.deepEqual(result,resultB);weightsEqual(a,b)
  const saved=b.world.snapshot(),afterFill=b.world.stats.opticalTransition;reopenA=mount(false,JSON.parse(JSON.stringify(saved)));reopenB=mount(true,JSON.parse(JSON.stringify(saved)));weightsEqual(reopenA,reopenB);assert.deepEqual(reopenB.world.snapshot(),saved)
  for(const [k,m]of b.meshes())assert.deepEqual(m.geometry.getAttribute('voxelOpticalMix').array,reopenB.meshes().get(k).geometry.getAttribute('voxelOpticalMix').array)
  console.log('Actual optical transaction',JSON.stringify({dig:accepted,fill:result,statsAfterDig,afterFill,untouched:untouched.length,rollback:'exact',reload:'exact'}))
  a.dispose();b.dispose();disposed=true;assert.equal(cloneDisposed,1);assert.equal(mapDisposed,3)
 }finally{if(!disposed){a.dispose();b.dispose()}reopenA?.dispose();reopenB?.dispose()}
})
test('prospective changed adjacent triangle updates unchanged neighbor weight only at commit and reuses buffer',()=>{
 const pool=surfacePool(),leases=recipe.materials.map(id=>pool.acquire(materialCatalogue[id].recipe,0)),materials=leases.map(l=>l.material)
 const make=(points,category)=>{const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setAttribute('normal',new T.Float32BufferAttribute([0,1,0,0,1,0,0,1,0],3));g.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,0,1],2));g.setIndex([0,1,2]);g.addGroup(0,3,category);return new T.Mesh(g,materials)}
 const a=make([0,0,0,1,0,0,0,0,1],0),b=make([1,0,0,0,0,0,0,0,-1],1),b2=make([1,0,0,0,0,0,0,0,-3],1),owner=createVoxelMaterialTransition(materials)
 try{owner.prepare([a,b]).commit();const attr=a.geometry.getAttribute('voxelOpticalMix');assert.equal(attr.array[0],.5);assert.equal(attr.array[1],.5);assert.equal(attr.array[2],0);const pending=owner.prepare([a,b2]);assert.equal(attr.array[0],.5);assert.ok(!b2.geometry.hasAttribute('voxelOpticalMix'));pending.commit();assert.equal(a.geometry.getAttribute('voxelOpticalMix'),attr);assert.equal(attr.array[0],.75);assert.equal(attr.array[1],.75);assert.equal(attr.array[2],0);assert.equal(owner.stats.changedNeighborBuffers,1);assert.equal(b2.geometry.getAttribute('voxelOpticalMix').array[0],.75);assert.equal(owner.stats.newBuffers,1)}finally{for(const m of [a,b,b2])m.geometry.dispose();owner.dispose();for(const l of leases)l.release();pool.dispose()}
})
test('unsupported streamed/coarse/canonical-cell transition rejected before allocation; legacy absent stats exact',()=>{
 const scene=new T.Scene(),pool=surfacePool(),physics={addTerrain(){throw Error('unexpected native stage')},removeTerrain(){throw Error('unexpected native retire')}}
 for(const bad of [bakeSelvaVoxelProof().recipe,{...recipe,residency:{version:1,mode:'streamed'}},voxelCellRecipe(recipe)])assert.throws(()=>createVoxelScene({recipe:bad,scene,pool,physics,admitEdit:()=>true,materialTransition:true}),/all-active fine/)
 assert.throws(()=>createVoxelScene({recipe:{...recipe,residency:{version:1,mode:'streamed'}},scene,pool,physics,admitEdit:()=>true,materialTransition:true,farVisual:true}),/all-active fine/)
 assert.equal(pool.stats.materials,0);assert.equal(scene.children.length,0);pool.dispose()
})
