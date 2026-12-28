import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createVoxelField,createVoxelScene} from '../engine/src/voxel-world.js'
import {createVoxelFarWorkerTask} from '../engine/src/voxel-far-worker-task.js'
import {createBrowserVoxelFarFactory} from '../engine/src/voxel-far-worker-browser.js'
import {reduceVoxelFarMesh} from '../engine/src/voxel-far-lod.js'
import {prepareCharacters,characterWorld} from '../engine/src/character-controller.js'
import {rigidWorld,createTerrainPortGroup} from '../engine/src/rigid-bodies.js'
import {createVoxelEditAdmission} from '../engine/src/voxel-edit-admission.js'
import {fakeEnv} from './helpers/voxel-far-fake-browser.mjs'

import {recipe,src,dst,key,position} from './helpers/voxel-cells-far-fixture.mjs'
const digest=(f,k)=>{const a=k.split(',').map(Number);return reduceVoxelFarMesh(f.mesh(k),{min:f.position(...a.map(x=>x*8)),max:f.position(...a.map(x=>x*8+8)),cellSize:f.recipe.cellSize})}
const request=(revision,mode,center,ticket)=>({revision,mode,center,workBudget:1e6,...(mode==='fill'?{ticket}:{})})
const envelope=(f,id,key,extra={})=>({version:1,ticket:{generation:1,id,revision:f.revision,keyRevision:f.revision,nearEpoch:0,key,recipeKey:f.snapshot().recipeKey},...extra})

test('pure far worker retains canonical cell recipe across successive snapshots without changing legacy terrain geometry',()=>{
 const f=createVoxelField(recipe),worker=createVoxelFarWorkerTask(),first=worker(envelope(f,1,key,{recipe,snapshot:f.snapshot()})).message
 assert.equal(first.error,undefined);assert.deepEqual(first.reduced,digest(f,key))
 f.prepare(request(0,'dig',src)).commit()
 const second=worker(envelope(f,2,key,{snapshot:f.snapshot()})).message
 assert.equal(second.error,undefined);assert.deepEqual(second.reduced,digest(f,key))
 f.prepare(request(1,'fill',dst,1)).commit()
 const third=worker(envelope(f,3,'1,0,1',{snapshot:f.snapshot()})).message
 assert.equal(third.error,undefined);assert.deepEqual(third.reduced,digest(f,'1,0,1'))
})

test('mounted far worker receives cell contract instead of underlying terrain recipe',()=>{
 const scene=new T.Scene(),fake=fakeEnv(),world=createVoxelScene({recipe,scene,physics:{addTerrain(){throw Error('far must not add native')},removeTerrain(){}},admitEdit:()=>true,farVisual:true,farWorkerFactory:createBrowserVoxelFarFactory('cell-far test',fake.env)})
 try{world.presentFar(0,position);assert.equal(fake.jobs.length,1);assert.deepEqual(fake.jobs[0].message.recipe,recipe);fake.flush();world.presentFar(1,position);assert.equal(world.stats.farVisual.workerStatus,'ready');assert.equal(world.stats.farVisual.cached,1)}finally{world.dispose()}
})

await prepareCharacters()
const meshKey=m=>m.name.split(' ').at(-1),turn=()=>new Promise(setImmediate)
const data=m=>({vertices:m.geometry.attributes.position.array,normals:m.geometry.attributes.normal.array,uv:m.geometry.attributes.uv.array,indices:m.geometry.index.array,groups:m.geometry.groups.map(({start,count,materialIndex})=>({start,count,materialIndex})),triangles:m.geometry.index.count/3})
function mount(snapshot=null){
 const scene=new T.Scene(),datum={height:()=>0,step:.5,resolution:24},options={streamedTerrain:true,terrainOcclusion:true},kcc=characterWorld(datum,options),rigid=rigidWorld(datum,options),ports=createTerrainPortGroup([kcc,rigid]),active=new Map(),fake=fakeEnv();let frame=0,failAt=0,actors=[],disposed=false
 const physics={addTerrain(id,v,i,profile){if(failAt&&!--failAt)throw Error('native stage refused');assert.ok(!active.has(id));ports.addTerrain(id,v,i,profile);active.set(id,{v,i})},removeTerrain(id){assert.ok(active.delete(id));return ports.removeTerrain(id)}}
 const world=createVoxelScene({recipe,snapshot,scene,physics,homogeneousTerrainMaterials:true,admitEdit:createVoxelEditAdmission({actors:()=>actors,rigidWorld:rigid}),farVisual:true,farWorkerFactory:createBrowserVoxelFarFactory('cell-far test',fake.env)})
 const near=()=>scene.getObjectByName('VoxelWorld').children,far=()=>scene.getObjectByName('VoxelFarVisual').children
 function invariant(){assert.equal(active.size,near().length);assert.equal(kcc.terrainCount,active.size);assert.equal(rigid.terrainCount,active.size);assert.equal(ports.terrainCount,active.size);for(const [id,r] of active){const m=near().find(m=>meshKey(m)===id.split(':')[1]);assert.equal(m.geometry.attributes.position.array,r.v);assert.equal(m.geometry.index.array,r.i)}for(const m of far())if(m.visible)assert.ok(!near().some(n=>meshKey(n)===meshKey(m)));const s=world.stats.farVisual;assert.equal(s.duplicateVisible,0);assert.equal(s.staleVisible,0);assert.ok(s.workerInFlight+s.workerPrepared<=1&&s.cacheTriangles<=40000&&s.geometryBytes<=4194304&&world.stats.residency.attached<=12)}
 async function load(pins){for(let i=0;i<30;i++){world.updateResidency(position,pins);await turn();invariant();if(!world.stats.residency.backlog)break}kcc.sync([]);assert.equal(world.stats.residency.attached,pins.length)}
 function present(at=position,flush=true){world.presentFar(frame++,at);invariant();if(flush&&fake.jobs.length){const n=far().length;fake.flush();assert.equal(far().length,n);invariant()}}
 function cover(){for(let i=0;i<50&&world.stats.farVisual.coveredAbsent!==8-world.stats.residency.attached;i++)present();assert.equal(world.stats.farVisual.coveredAbsent,8-world.stats.residency.attached);assert.equal(world.stats.farVisual.workerStatus,'ready');const pure=createVoxelField(recipe,world.snapshot());for(const m of far()){const {stats,...d}=digest(pure,meshKey(m));assert.deepEqual(data(m),d)}}
 function rays([x,y,z],top,bottom,expected,loaded){const a=new T.Vector3(x,y+top,z),b=new T.Vector3(x,y+bottom,z);scene.updateMatrixWorld();const mesh=[...near(),...far()].filter(m=>m.visible),ray=new T.Raycaster(a,new T.Vector3(0,-1,0),0,top-bottom);assert.equal(ray.intersectObjects(mesh,false).length===0,expected,'actual visible ray');assert.equal(kcc.clearSegment(a,b),loaded?expected:true,'actual KCC terrain ray');assert.equal(rigid.clearSegment(a,b),loaded?expected:true,'actual rigid terrain ray')}
 function dispose(){if(disposed)return;disposed=true;world.dispose();assert.equal(active.size,0);assert.equal(ports.terrainCount,0);assert.equal(scene.getObjectByName('VoxelFarVisual'),undefined);ports.dispose();kcc.dispose();rigid.dispose()}
 return {world,fake,near,far,load,present,cover,rays,invariant,dispose,fail(n){failAt=n},actors(a){actors=a}}
}
function inventory(f){const snapshot=f.world.snapshot(),pure=createVoxelField(recipe,snapshot);let solid=0,mass=0;const homes=new Set();for(let z=1;z<pure.dims[2];z++)for(let y=1;y<pure.dims[1];y++)for(let x=1;x<pure.dims[0];x++){const c=pure.cells.read([x,y,z]);if(c.occupied){assert.ok(!homes.has(c.home));homes.add(c.home);solid+=c.volumeM3;mass+=c.massKg}}let carried=0,carriedMass=0;for(const c of pure.cells.carried()){assert.ok(!homes.has(c.home));homes.add(c.home);carried+=c.volumeM3;carriedMass+=c.massKg}return {solid,carried,mass,carriedMass,totalVolume:solid+carried,totalMass:mass+carriedMass,homes:[...homes].sort((a,b)=>a-b)}}
test('canonical matter crosses chunk seam with stale far in-flight, rollback, retire/reopen, no false roof and exact restore',async()=>{
 const f=mount(),world=f.world,initial=inventory(f),all=createVoxelField(recipe).keys,sourcePos=world.position(...src),destPos=world.position(...dst),start=world.snapshot(),original=createVoxelField(recipe,start);let again
 const totals=a=>{assert.deepEqual(a.homes,initial.homes);assert.equal(a.totalVolume,initial.totalVolume);assert.ok(Math.abs(a.totalMass-initial.totalMass)<1e-6)}
 try{
  assert.equal(world.cells.read(src).occupied,true);assert.equal(world.cells.read(dst).occupied,false);assert.notEqual(Math.floor(src[0]/8),Math.floor(dst[0]/8))
  // Hold a real protocol job from the absent pre-edit field. Load true native
  // footprint, refuse one transaction, then commit+retire before delivery.
  f.present(position,false);assert.equal(f.fake.jobs.length,1);const old=f.fake.jobs[0].message.ticket;assert.equal(old.revision,0)
  await f.load(all);const before=world.navigationInput();f.rays(sourcePos,.5,-.05,false,true)
  f.fail(2);assert.throws(()=>world.edit(request(0,'dig',src)),/native stage refused/);assert.deepEqual(world.snapshot(),start);assert.deepEqual(world.navigationInput(),before);assert.equal(world.cells.carried().length,0)
  const take=world.edit(request(0,'dig',src));assert.equal(take.status,'committed');assert.ok(take.dirty.includes(old.key));const cargo=world.cells.lastChange.cargo;assert.equal(cargo.ticket,1);assert.equal(cargo.volumeM3,.125);assert.deepEqual(cargo.from,src);assert.equal(world.cells.read(src).occupied,false);totals(inventory(f));f.rays(sourcePos,.5,-.05,true,true)
  await f.load([]);assert.equal(world.navigationInput().indices.length,0);f.fake.flush();f.present(position,false);assert.equal(world.stats.farVisual.workerStale,1);assert.equal(f.far().length,0);f.cover();f.rays(sourcePos,.5,-.05,true,false);const inTransit=structuredClone(world.snapshot());assert.deepEqual(world.cells.carried(),[cargo]);f.dispose()
  again=mount(inTransit);const w=again.world;assert.deepEqual(w.cells.carried(),[cargo]);totals(inventory(again));again.cover();again.rays(sourcePos,.5,-.05,true,false)
  assert.equal(w.edit(request(1,'fill',dst,1)).reason,'unresident-footprint');assert.deepEqual(w.snapshot(),inTransit)
  await again.load(all);again.rays(sourcePos,.5,-.05,true,true);again.rays(destPos,.45,-.1,true,true)
  again.actors([{x:destPos[0],y:destPos[1],z:destPos[2],r:.3,height:1.6}]);assert.equal(w.edit(request(1,'fill',dst,1)).reason,'occupied-or-host-denied');again.actors([]);assert.deepEqual(w.snapshot(),inTransit)
  again.fail(2);assert.throws(()=>w.edit(request(1,'fill',dst,1)),/native stage refused/);assert.deepEqual(w.snapshot(),inTransit)
  const put=w.edit(request(1,'fill',dst,1));assert.equal(put.status,'committed');assert.equal(w.cells.read(dst).home,cargo.home);assert.equal(w.cells.read(dst).material,cargo.material);assert.equal(w.cells.read(dst).massKg,cargo.massKg);assert.equal(w.cells.carried().length,0);totals(inventory(again));again.rays(destPos,.45,-.1,false,true);again.rays(sourcePos,.5,-.05,true,true)
  assert.throws(()=>w.edit(request(2,'fill',src,1)),/spent/);await again.load([]);again.cover();again.rays(destPos,.45,-.1,false,false);again.rays(sourcePos,.5,-.05,true,false)
  await again.load(all);const second=w.edit(request(2,'dig',dst));assert.equal(second.status,'committed');assert.equal(w.cells.lastChange.cargo.home,cargo.home);assert.equal(w.edit(request(3,'fill',src,3)).status,'committed');totals(inventory(again));assert.deepEqual(w.snapshot().deltas,[]);assert.deepEqual(w.snapshot().carried,[]);again.rays(sourcePos,.5,-.05,false,true);again.rays(destPos,.45,-.1,true,true);const restored=createVoxelField(recipe,w.snapshot());for(const k of all)assert.deepEqual(restored.mesh(k),original.mesh(k))
  await again.load([]);again.cover();again.rays(sourcePos,.5,-.05,false,false);again.rays(destPos,.45,-.1,true,false);console.log('Cell/far actual canonical proof',JSON.stringify({initialVolume:initial.totalVolume,initialMass:initial.totalMass,homes:initial.homes.length,cargo,finalRevision:w.revision,far:w.stats.farVisual}))
 }finally{f.dispose();again?.dispose()}
})
