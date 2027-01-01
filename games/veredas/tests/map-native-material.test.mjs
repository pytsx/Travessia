import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {voxelGeometry} from '@travessia/engine/voxel-world'
import {openWorld,generate} from '../src/world.js'
import {createMiniMapRaster,createMapWaterAuthority,terrainMapTile,paintValleyMap} from '../src/local-map.js'

const x=5,z=4,origin={x:3,z:3},sky={source:{sampleAt:()=>({rain:0})}}
const tile=r=>{const i=(z-r.oz)*r.columns+x-r.ox;return [r.tiles[i],r.nativeTiles[i]]}
function visibleMaterial(w){
 const material=new T.MeshBasicMaterial({side:T.DoubleSide}),meshes=[]
 try{
  for(const p of w.active.values())if(p.lod===0)meshes.push(new T.Mesh(voxelGeometry(p.mesh),w.land.materials.map(()=>material)))
  return new T.Raycaster(new T.Vector3(x,8,z),new T.Vector3(0,-1,0)).intersectObjects(meshes,false)[0]?.face.materialIndex
 }finally{for(const m of meshes)m.geometry.dispose();material.dispose()}
}
test('native edited dry terrain map follows exact group, rollback, residence, save and original lot restore',async()=>{
 const w=await openWorld(generate(4172));let restored
 try{
  await w.settle()
  let physicalCalls=0
  const adapter={land:w.land,active:w.active,pages:w.pages,get changed(){return w.changed},surface(...p){physicalCalls++;return w.surface(...p)}}
  const authority=createMapWaterAuthority(adapter),cache=createMiniMapRaster(),at=()=>cache(w.land,origin.x,origin.z,authority)
  const first=at(),cold=physicalCalls
  assert.equal(authority.token(x,z),'');assert.deepEqual(tile(first),[1,0]);assert.equal(at(),first);assert.equal(physicalCalls,cold)
  const edit=y=>w.edit({mode:'dig',center:[7,y,5],revision:w.pages.revision,workBudget:1e6})
  const before=w.snapshot(),start=performance.now()
  assert.throws(()=>w.atomic(()=>{edit(4);edit(3);assert.equal(visibleMaterial(w),2);assert.deepEqual(tile(at()),[2,1]);throw Error('disk failure')}),/disk failure/)
  assert.deepEqual(w.snapshot(),before);assert.deepEqual(tile(at()),[1,0])
  const a=edit(4);assert.equal(w.top(x,z).material,'fractured-scree')
  assert.equal(visibleMaterial(w),1);assert.deepEqual(tile(at()),[1,1],'rounded cell top is not selected triangle material')
  const b=edit(3);assert.equal(visibleMaterial(w),2)
  const edited=at(),queries=physicalCalls
  assert.deepEqual(tile(edited),[2,1]);assert.equal(at(),edited);assert.equal(physicalCalls,queries)
  assert(edited.samples<first.samples/4,'only changed owner/halo tiles')
  const chart={};paintValleyMap({fillRect(x,y){chart[x+','+y]=this.fillStyle},beginPath(){},arc(){},fill(){},stroke(){}},{land:w.land,sky,player:origin,markers:[],authority})
  assert.equal(chart['256,168'],'#737965')
  const saved=w.snapshot();restored=await openWorld(JSON.parse(JSON.stringify(saved)));await restored.settle()
  assert.equal(terrainMapTile(restored.land,x,z,createMapWaterAuthority(restored)),2);assert.deepEqual(restored.snapshot(),saved)
  await w.settle({x:-90,z:80});assert.deepEqual(tile(at()),[1,0])
  await w.settle(origin);assert.deepEqual(tile(at()),[2,1])
  for(const [y,lot] of [[3,b],[4,a]])w.edit({mode:'fill',center:[7,y,5],ticket:lot.ticket,revision:w.pages.revision,workBudget:1e6})
  assert.deepEqual(w.pages.snapshot().deltas,[]);assert.equal(visibleMaterial(w),1);assert.deepEqual(tile(at()),[1,0]);assert.deepEqual(at().tiles,first.tiles)
  console.log({coldPhysicalCalls:cold,editedTileSamples:edited.samples,initialTileSamples:first.samples,elapsedMs:performance.now()-start})
 }finally{restored?.dispose();w.dispose()}
})

test('edited halo never promotes the downward underside of an open resident edge to surface material',async()=>{
 const w=await openWorld(generate(4172));let restored
 try{
  await w.settle()
  const authority=createMapWaterAuthority(w),raster=createMiniMapRaster(),at=()=>raster(w.land,3,3,authority)
  const before=w.snapshot(),first=at(),edit=()=>w.edit({mode:'dig',center:[14,5,-7],revision:w.pages.revision,workBudget:1e6})
  // Fractional points correspond to the full-size chart; the native
  // surface is missing here after editing, not a lower stone floor.
  const points=[[11.5,-5],[11.5,-4.5]]
  function hits(world,x,z){
   const material=new T.MeshBasicMaterial({side:T.DoubleSide}),objects=[]
   try{
    for(const p of world.active.values())if(p.lod===0)objects.push(new T.Mesh(voxelGeometry(p.mesh),world.land.materials.map(()=>material)))
    return new T.Raycaster(new T.Vector3(x,8,z),new T.Vector3(0,-1,0)).intersectObjects(objects,false).map(h=>({y:h.point.y,ny:h.face.normal.y,material:h.face.materialIndex}))
   }finally{for(const o of objects)o.geometry.dispose();material.dispose()}
  }
  function checkEdited(world,authority){
   for(const [x,z] of points){
    const lower=hits(world,x,z)
    assert.ok(lower.length>0&&lower.every(h=>h.ny<0&&h.material===2&&h.y<.2),JSON.stringify(lower))
    assert.equal(world.surface(x,z),null)
    assert.match(authority.token(x,z),/^m:/)
    assert.equal(authority.sample(x,z),null)
    assert.equal(terrainMapTile(world.land,x,z,authority),world.land.materialAt(x,z))
   }
   const top=hits(world,11,-5)[0]
   assert.ok(top.ny>0&&top.y>3.8&&top.material===1)
   assert.equal(authority.sample(11,-5),top.material)
  }
  assert.throws(()=>w.atomic(()=>{edit();checkEdited(w,authority);throw Error('disk failure')}),/disk failure/)
  assert.deepEqual(w.snapshot(),before);assert.deepEqual(at().tiles,first.tiles)
  const lot=edit();checkEdited(w,authority)
  const saved=w.snapshot();restored=await openWorld(JSON.parse(JSON.stringify(saved)));await restored.settle()
  assert.deepEqual(restored.snapshot(),saved);checkEdited(restored,createMapWaterAuthority(restored))
  await w.settle({x:-90,z:80});for(const [x,z] of points)assert.equal(authority.token(x,z),'')
  await w.settle(origin);checkEdited(w,authority)
  w.edit({mode:'fill',center:[14,5,-7],ticket:lot.ticket,revision:w.pages.revision,workBudget:1e6})
  assert.deepEqual(w.pages.snapshot().deltas,[]);assert.deepEqual(at().tiles,first.tiles)
  for(const [x,z] of points)assert.equal(authority.token(x,z),'')
 }finally{restored?.dispose();w.dispose()}
})
