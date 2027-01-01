import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {voxelGeometry} from '@travessia/engine/voxel-world'
import {openWorld,generate} from '../src/world.js'
import {createMiniMapRaster,createMapWaterAuthority,terrainMapTile,paintValleyMap} from '../src/local-map.js'
import {region,riverSurfaceAt} from '../src/land.js'
const x=5,z=4,home={x:3,z:3},far={x:12.1,z:3},away={x:-90,z:80},key=region(x,z)
const colors=['#e4c693','#95ad69','#737965','#368d99']
function witness(w){
 const m=new T.MeshBasicMaterial({side:T.DoubleSide}),objs=[]
 try{
  for(const p of w.active.values())if(p.lod===0)objs.push(new T.Mesh(voxelGeometry(p.mesh),w.land.materials.map(()=>m)))
  return new T.Raycaster(new T.Vector3(x,8,z),new T.Vector3(0,-1,0)).intersectObjects(objs,false).find(h=>h.face.normal.y>0)
 }finally{for(const o of objs)o.geometry.dispose();m.dispose()}
}
test('dry map never claims outdated visual LOD as native material through retirement, promotion, rollback and reopen',async()=>{
 const w=await openWorld(generate(4172));let reopened
 try{
  await w.settle(home)
  assert.equal(riverSurfaceAt(w.land,x,z),null)
  const authority=createMapWaterAuthority(w),cache=createMiniMapRaster(),at=()=>cache(w.land,home.x,home.z,authority)
  const chart=()=>{const cells={};paintValleyMap({fillRect(i,j){cells[i+','+j]=this.fillStyle},beginPath(){},arc(){},fill(){},stroke(){}},{land:w.land,sky:{source:{sampleAt:()=>({rain:0})}},player:home,markers:[],authority});return cells['256,168']}
  const check=(tile,resident)=>{const q=at(),i=(z-q.oz)*q.columns+x-q.ox;assert.deepEqual([q.tiles[i],q.nativeTiles[i]],[tile,resident]);assert.equal(terrainMapTile(w.land,x,z,authority),tile);assert.equal(chart(),colors[tile]);return q}
  const original=check(1,0),before=w.snapshot()
  const edit=y=>w.edit({mode:'dig',center:[7,y,5],revision:w.pages.revision,workBudget:1e6})
  assert.throws(()=>w.atomic(()=>{edit(4);edit(3);check(2,1);throw Error('disk')}),/disk/)
  assert.deepEqual(w.snapshot(),before);check(1,0)
  const a=edit(4),b=edit(3),hit=witness(w)
  assert.equal(hit.face.materialIndex,2)
  const physical=w.surface(x,z);assert.ok(physical&&Math.hypot(physical.x-x,physical.z-z)<=.0121);assert.ok(Math.abs(hit.face.normal.dot(new T.Vector3(physical.x,physical.y,physical.z).sub(hit.point)))<.001,'12mm sphere contact lies on the very same material triangle plane')
  const edited=check(2,1);assert.equal(at(),edited)
  const saved=w.snapshot(),mesh=w.active.get(key).mesh
  w.update(far)
  const retiring=w.active.get(key);assert.equal(retiring.lod,1);assert.equal(retiring.meshLod,0);assert.equal(retiring.mesh,mesh)
  assert.equal(w.surface(x,z),null);assert.equal(authority.token(x,z),'');check(1,0)
  await w.settle(far)
  const reduced=w.active.get(key);assert.equal(reduced.lod,1);assert.equal(reduced.meshLod,1)
  assert.ok(reduced.mesh.indices.length<mesh.indices.length)
  assert.equal(w.surface(x,z),null);check(1,0)
  w.update(home);assert.equal(w.active.get(key).lod,1);assert.equal(w.surface(x,z),null);check(1,0)
  await w.settle(home);assert.equal(w.active.get(key).lod,0);assert.equal(w.active.get(key).meshLod,0)
  assert.deepEqual(w.active.get(key).mesh.indices,mesh.indices);assert.deepEqual(w.active.get(key).mesh.vertices,mesh.vertices)
  check(2,1);assert.deepEqual(witness(w).point,hit.point);assert.equal(witness(w).face.materialIndex,2)
  await w.settle(away);assert.equal(w.active.has(key),false);assert.equal(w.surface(x,z),null);check(1,0)
  const distant=cache(w.land,away.x,away.z,authority);assert.equal(distant.samples,2400)
  await w.settle(home);check(2,1)
  reopened=await openWorld(JSON.parse(JSON.stringify(saved)));await reopened.settle(home)
  const other=createMapWaterAuthority(reopened)
  assert.deepEqual(reopened.snapshot(),saved);assert.equal(terrainMapTile(reopened.land,x,z,other),2)
  assert.deepEqual(witness(reopened).point,hit.point);assert.equal(witness(reopened).face.materialIndex,2)
  for(const [y,lot] of [[3,b],[4,a]])w.edit({mode:'fill',center:[7,y,5],ticket:lot.ticket,revision:w.pages.revision,workBudget:1e6})
  assert.equal(w.pages.snapshot().deltas.length,0);assert.deepEqual(check(1,0).tiles,original.tiles)
  console.log({key,fullTris:mesh.indices.length/3,reducedTris:reduced.mesh.indices.length/3,physicalY:physical.y,triangleY:hit.point.y,forecast:1,resident:2,extensionSamples:distant.samples})
 }finally{reopened?.dispose();w.dispose()}
})
