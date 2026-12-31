import test from 'node:test'
import assert from 'node:assert/strict'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
import * as T from 'three'
import {voxelGeometry,raycastVoxel} from '@travessia/engine/voxel-world'
import {groundToolAuthority} from '../src/ground-tool-action.js'
import {createBasinPilot} from '../src/conserved-basin-pilot.js'
const slot=()=>generate(4172,{climatologyKey:'regional-v1'})
test('pilot uses actual native paid-shaped terrain, explicit charge, atomic rollback and exact save',async()=>{
 let pilot,reopened
 const g=await farm(slot(),{afterTerrainEdit:tx=>pilot.edited(tx)})
 const w=g.world
 try{
  await g.settle();pilot=createBasinPilot(w);pilot.tick()
  const dry=pilot.receipt();assert.equal(pilot.snapshot(),null)
  assert.equal(dry.water.poured,0);assert.deepEqual(dry.water.receipts,[])
  assert(dry.water.volumes.length>0&&dry.water.volumes.every(v=>v===0))
  assert.equal(dry.stats.wet,0);assert.equal(dry.stats.volumeM3,0)
  assert.deepEqual(dry.samples.map(q=>q.depth),[0,0,0])
  assert.throws(()=>pilot.charge(),/escave primeiro/)
  const original=w.top(3,4.5).center
  w.edit({center:original,mode:'dig',revision:0,workBudget:1e6})
  pilot.tick()
  assert.equal(pilot.snapshot(),null);assert.equal(pilot.receipt().water.revision,1)
  assert.deepEqual(pilot.receipt().water.receipts,[]);assert(pilot.receipt().water.volumes.every(v=>v===0))
  assert.throws(()=>pilot.charge(()=>{throw Error('disk')}),/disk/)
  assert.equal(pilot.snapshot(),null)
  pilot.charge()
  assert.throws(()=>pilot.charge(),/carga única/)
  for(let i=0;i<2400;i++){assert(w.step(0,0));pilot.tick()}
  let r=pilot.receipt();assert(r.samples[0].depth>.25);assert.equal(r.samples[1].depth,0)
  const old=pilot.snapshot(),state=w.snapshot(),neighbor=w.top(3.75,4.5).center
  assert.throws(()=>w.atomic(()=>w.edit({center:neighbor,mode:'dig',revision:1,workBudget:1e6}),()=>{throw Error('disk')}),/disk/)
  assert.deepEqual(pilot.snapshot(),old);assert.deepEqual(w.snapshot(),state)
  w.edit({center:neighbor,mode:'dig',revision:1,workBudget:1e6})
  for(let i=0;i<2400;i++){assert(w.step(0,0));pilot.tick()}
  r=pilot.receipt();assert(r.samples[1].depth>.035);assert(Math.abs(r.stats.volumeM3-.04)<1e-10)
  const saved=pilot.snapshot();reopened=await farm(w.snapshot());await reopened.settle()
  const restored=createBasinPilot(reopened.world,saved);restored.tick()
  assert.deepEqual(restored.snapshot().water.volumes,saved.water.volumes)
  assert.throws(()=>restored.charge(),/carga única/)
  assert.equal(reopened.world.data.flask,w.data.flask);assert.deepEqual(reopened.world.data.beds,w.data.beds)
 }finally{w.dispose();reopened?.world.dispose()}
})

// Native anatomical preflight and authoritative paid hoe after the first
// pit is charged. The direct first terrain edit is only CPU setup; the
// second operation is the same paid action used by actual browser input.
test('north adjacent paid hoe connects conserved water without losing native support',async()=>{
 let pilot
 const work=groundToolAuthority(),g=await farm(slot(),{
  afterTerrainEdit:tx=>pilot.edited(tx),
  authorizeToolFor:(tool,selection)=>work.supports(tool,selection)?work.authorizeTool:undefined})
 const w=g.world
 let meshes=[],mat
 try{
  await g.settle();pilot=createBasinPilot(w);pilot.tick()
  const step=(dx=0,dz=0)=>{assert(w.step(dx,dz));pilot.tick()}
  for(let n=0;n<60;n++)step()
  for(const id of [0,1,2,4,5])g.gather('0:0:'+id)
  g.craft('hoe')
  w.edit({center:w.top(3,4.5).center,mode:'dig',revision:0,workBudget:1e6})
  pilot.tick();pilot.charge()
  for(let n=0;n<2400;n++)step()
  assert.equal(pilot.receipt().samples[2].depth,0)
  for(let n=0;n<180;n++){
   const dx=3.764-w.player.x,dz=3.46-w.player.z,d=Math.hypot(dx,dz)
   if(d<.0001)break
   step(dx/d*Math.min(.025,d),dz/d*Math.min(.025,d))
  }
  for(let n=0;n<30;n++)step()
  assert(w.player.grounded)
  mat=new T.MeshBasicMaterial({side:T.DoubleSide})
  meshes=[...w.active.values()].filter(p=>!p.lod).map(p=>new T.Mesh(voxelGeometry(p.mesh),mat))
  const hitAt=(x,z)=>raycastVoxel(new T.Raycaster(new T.Vector3(x,8,z),new T.Vector3(0,-1,0)),meshes)
  for(const [x,z] of [[3.16,3.67],[3.14,3.67],[3.18,3.67],[3.16,3.65],[3.16,3.69]]){
   const s=g.preview(hitAt(x,z),'hoe',null,'cell',0)
   assert(s.allowed&&s.cells[0].home==='4,4,5'&&s.normal[1]>=.65)
   assert(work.preview(g,s,s).ok,JSON.stringify({x,z}))
  }
  const hit=hitAt(3.16,3.67),choose=()=>g.preview(hit,'hoe',null,'cell',0),s=choose()
  assert(work.start(g,s,s,choose,(shown,current)=>w.atomic(()=>g.sculpt(shown,current))))
  for(let n=0;n<108;n++){step();work.advance('hoe')}
  assert(work.record.committed);assert.equal(work.record.cell,'4,4,5')
  assert.equal(work.record.finishTick-work.record.startTick,108)
  assert.equal(work.record.recoveryReason,'full-duration')
  assert.equal(w.pages.revision,2);assert.equal(w.pages.carried().length,2)
  for(let n=0;n<2400;n++)step()
  const b=pilot.receipt(),a=b.samples[0],north=b.samples[2]
  assert(w.player.grounded);assert(a.depth>.035&&north.depth>.035)
  assert(Math.abs(a.surface-north.surface)<.005)
  assert(Math.abs(b.stats.volumeM3-.04)<1e-10)
  assert.deepEqual(b.water.receipts,[['veredas-native-pilot-explicit-40L-v1',.04]])
  console.log('Native paid north wet adjacency',JSON.stringify({player:w.player,first:a.depth,north:north.depth,volumeM3:b.stats.volumeM3,workTicks:work.record.finishTick-work.record.startTick}))
 }finally{meshes.forEach(q=>q.geometry.dispose());mat?.dispose();w.dispose()}
})
