import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createVoxelField,createVoxelScene,voxelRecipe} from '../engine/src/voxel-world.js'
import {compileVoxelHeightfieldSource,bakeVoxelHeightfieldSource} from '../engine/src/voxel-heightfield-source.js'
import {prepareCharacters,characterWorld} from '../engine/src/character-controller.js'
import {rigidWorld,createTerrainPortGroup} from '../engine/src/rigid-bodies.js'
import {createNavigationMesh} from '../engine/src/navigation.js'
import {bakeSelvaVoxelProof} from '../games/divina-comedia/src/selva-voxel-source.js'
const proof=bakeSelvaVoxelProof(),recipe=proof.recipe
const json=x=>JSON.parse(JSON.stringify(x))
function seam(mesh,axis,value){const seen=new Set();for(let i=0;i<mesh.vertices.length;i+=3)if(mesh.vertices[i+axis]===value)seen.add([...mesh.vertices.subarray(i,i+3),...mesh.normals.subarray(i,i+3)].join(','));return [...seen].sort()}
test('real sampled source is canonical base, not edits; protected shell, exact seam, compatibility fails closed',()=>{
 const f=createVoxelField(recipe),s=compileVoxelHeightfieldSource(proof.source),initial=f.snapshot()
 assert.equal(initial.revision,0);assert.deepEqual(initial.deltas,[])
 assert.deepEqual(voxelRecipe(json(recipe)),f.recipe);assert.ok(Object.isFrozen(f.recipe.heightfieldSource.heightsQ))
 for(let z=1;z<24;z++)for(let y=1;y<8;y++)for(let x=1;x<24;x++)assert.deepEqual(f.sample(x,y,z),s.sample(x,y,z))
 assert.deepEqual(f.sample(0,3,12),[-256,0]);assert.deepEqual(f.sample(12,0,12),[-256,0]);assert.deepEqual(f.sample(12,8,12),[-256,0])
 for(let z=0;z<3;z++){const a=seam(f.mesh(`0,0,${z}`),0,-4),b=seam(f.mesh(`1,0,${z}`),0,-4);assert.ok(a.length>0);assert.deepEqual(a,b)}
 for(const bad of [{...recipe,relief:.1},{...recipe,cave:{y:2,z:12,radius:1}},{...recipe,materialZones:[{min:[1,1],max:[2,2],material:'dry-loam'}]},{...recipe,cellSize:.5},{...recipe,chunks:[2,1,3]},{...recipe,heightfieldSource:{...proof.source,paletteSize:3}},{...recipe,heightfieldSource:{...proof.source,heightsQ:proof.source.heightsQ.slice(1)}}])assert.throws(()=>voxelRecipe(bad))
 const changed=json(recipe);changed.heightfieldSource.heightsQ[312]++
 assert.throws(()=>createVoxelField(changed,initial),/snapshot/)
 const reopened=createVoxelField(json(recipe),json(initial));for(const k of f.keys)assert.deepEqual(reopened.mesh(k),f.mesh(k))
})
await prepareCharacters()
const datum={step:1,resolution:24,height:()=>0}
function actor(x,y,z){return {x,y,z,r:.36,vx:0,vy:0,vz:0,grounded:false}}
function walk(kcc){const b=actor(...proof.start);for(let i=0;i<120;i++)kcc.step(b,1/60,{dx:0,dz:.05});return b}
test('actual Selva crop owns matching native triangles, KCC route crosses chunk seam, rigid supports, Recast and edited reload agree',async()=>{
 const scene=new T.Scene(),kcc=characterWorld(datum,{extent:12,streamedTerrain:true,terrainOcclusion:true}),rigid=rigidWorld(datum,{extent:12,streamedTerrain:true,terrainOcclusion:true}),ports=createTerrainPortGroup([kcc,rigid]);let world
 const rows=new Map();const physics={addTerrain(id,v,i,...rest){ports.addTerrain(id,v,i,...rest);rows.set(id,{v,i})},removeTerrain(id){assert.ok(rows.has(id));rows.delete(id);return ports.removeTerrain(id)}}
 const mount=snapshot=>createVoxelScene({recipe,snapshot,scene,physics,admitEdit:()=>true})
 try{
  world=mount(null);assert.equal(world.snapshot().deltas.length,0);assert.equal(ports.terrainCount,9);assert.equal(kcc.terrainCount,rigid.terrainCount)
  for(const mesh of scene.children[0].children)assert.ok([...rows.values()].some(r=>r.v===mesh.geometry.attributes.position.array&&r.i===mesh.geometry.index.array))
  const route=walk(kcc);assert.ok(route.z>5.8&&route.grounded&&route.y>3&&route.y<3.5,JSON.stringify(route))
  rigid.add({id:1,shape:'ball',x:-1,y:6,z:1,r:.3,height:.6,dynamic:true,restitution:0});for(let i=0;i<180;i++)rigid.step()
  const ball=rigid.pose(1);assert.ok(rigid.supported(1)&&ball.y>3.4&&ball.y<3.9,JSON.stringify(ball))
  const original=world.navigationInput(),nav=await createNavigationMesh({...original,cellSize:.2,cellHeight:.1,snapDistance:.8});assert.ok(nav)
  try{const path=nav.path({x:0,y:3.45,z:-3},{x:0,y:3.15,z:5});assert.ok(path?.length>=2,JSON.stringify(path))}finally{nav.dispose()}
  const edit=world.edit({revision:0,mode:'fill',center:[6,4,10],radius:1,material:0,workBudget:1e9});assert.equal(edit.status,'committed');assert.ok(edit.effort.requiredJ>0&&edit.dirty.length<9)
  const saved=world.snapshot(),changed=world.navigationInput();assert.ok(saved.deltas.length>0&&saved.deltas.length<=7);assert.notDeepEqual(original,changed)
  world.dispose();assert.equal(ports.terrainCount,0);assert.equal(rows.size,0)
  world=mount(json(saved));assert.deepEqual(world.snapshot(),saved);assert.deepEqual(world.navigationInput(),changed);assert.deepEqual(walk(kcc),route)
  console.log('Actual sampled Selva native',JSON.stringify({route,ball,triangles:original.indices.length/3,editedTriangles:changed.indices.length/3,edit,stats:world.stats,sourceDelta:saved.deltas.length}))
 }finally{world?.dispose();assert.equal(rows.size,0);ports.dispose();kcc.dispose();rigid.dispose()}
})
test('sampled source uses existing streamed residency, same native route and sparse edit survives retire/reopen',async()=>{
 const scene=new T.Scene(),kcc=characterWorld(datum,{extent:12,streamedTerrain:true}),rigid=rigidWorld(datum,{extent:12,streamedTerrain:true}),ports=createTerrainPortGroup([kcc,rigid]);let world
 const streamed={...recipe,residency:{version:1,mode:'streamed'}}
 const mount=snapshot=>createVoxelScene({recipe:streamed,snapshot,scene,physics:ports,admitEdit:()=>true})
 const pins=['1,0,1','1,0,2'],at={x:0,y:3.45,z:0},b={min:[-.36,3.1,-.36],max:[.36,5.5,6.36]}
 async function load(keys,origin=at){for(let i=0;i<12;i++){const old=world.stats.residency.loads;world.updateResidency(origin,keys);await new Promise(setImmediate);assert.ok(world.stats.residency.loads-old<=2&&world.stats.residency.attached<=12);if(!world.stats.residency.backlog)break}assert.equal(world.stats.residency.ready,keys.length)}
 try{
  world=mount(null);assert.equal(ports.terrainCount,0);assert.equal(world.ready(b),false)
  await load(['1,0,1']);assert.equal(world.ready(b),false)
  await load(pins);assert.equal(world.ready(b),true);const route=walk(kcc);assert.ok(route.z>5.8&&route.grounded)
  // Local fill away from route, but touching the shared gradient halo; pin all requested chunks.
  const edit=world.edit({revision:0,mode:'fill',center:[13,4,12],radius:1,material:0,workBudget:1e9});assert.equal(edit.status,'committed');assert.ok(edit.effort.requiredJ>0)
  const saved=world.snapshot(),mesh=world.navigationInput();assert.equal(saved.deltas.length,6);assert.equal(edit.changed,saved.deltas.length)
  await load(['0,0,0'],{x:-8,y:3,z:-8});assert.equal(world.ready(b),false);assert.equal(ports.terrainCount,1)
  await load(pins);assert.equal(world.ready(b),true);assert.deepEqual(world.snapshot(),saved)
  const returned=world.navigationInput();assert.deepEqual(returned.positions,mesh.positions);assert.deepEqual(returned.indices,mesh.indices)
  world.dispose();assert.equal(ports.terrainCount,0);world=mount(json(saved));await load(pins)
  assert.deepEqual(world.snapshot(),saved);const reopened=world.navigationInput();assert.deepEqual(reopened.positions,mesh.positions);assert.deepEqual(reopened.indices,mesh.indices)
  console.log('Sampled source streamed',JSON.stringify({route,dirty:edit.dirty,active:world.stats.residency.attached,worldChunks:world.stats.residency.worldChunks,delta:saved.deltas.length}))
 }finally{world?.dispose();ports.dispose();kcc.dispose();rigid.dispose()}
})
