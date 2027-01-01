import test from 'node:test'
import assert from 'node:assert/strict'
import {Mesh,MeshBasicMaterial,DoubleSide,Raycaster,Vector3} from 'three'
import {voxelGeometry,raycastVoxel} from '@travessia/engine/voxel-world'
import {farm} from '../src/farming.js'
import {verifyFoundation} from '@travessia/engine/floor-plan'

const near=(a,b,e=1e-6)=>assert(Math.abs(a-b)<e,JSON.stringify({a,b,e}))
const id='floor'
function choose(g,x,z,tool,mat,ticket){
 const models=[...g.world.active.values()].filter(t=>!t.lod)
  .map(t=>new Mesh(voxelGeometry(t.mesh),mat))
 try{return g.preview(raycastVoxel(new Raycaster(new Vector3(x,8,z),new Vector3(0,-1,0)),models),tool,ticket,'cell',0)}
 finally{models.forEach(m=>m.geometry.dispose())}
}
async function ready(options,position={x:.75,z:2.25}){
 const g=await farm(undefined,options),w=g.world
 await g.settle()
 for(const i of [0,1,2,4,5])g.gather('0:0:'+i)
 g.craft('axe');g.craft('hoe');g.craft('pick');g.gather('0:0:3','axe');g.craft('board')
 const built=g.previewPlan({kind:'floor',from:position})
 assert.equal(built.reason,null);g.construct(built)
 return g
}
function support(g){
 const p=g.plan().doc.parts.find(p=>p.kind===id&&!p.level),grid=g.plan().doc.grid,a=[]
 for(const i of [0,.5,1])for(const j of [0,.5,1])a.push(g.world.surface((p.x+i)*grid,(p.z+j)*grid)?.y)
 return {p,a,low:Math.min(...a),high:Math.max(...a)}
}
function stable(g){
 const w=g.world
 return {save:w.snapshot(),support:support(g),solid:structuredClone(w.obstacles),terrainCount:w.physics.terrainCount,
  meshes:[...w.active.values()].map(p=>p.mesh),plan:g.plan(),revision:g.structureRevision(),cargo:w.pages.carried()}
}
for(const route of ['presented','legacy'])test('actual adjacent terrain work cannot durably invalidate a native paid floor: '+route,async()=>{
 let effects=0
 const g=await ready({afterTerrainEdit(){const old=effects;w.onRollback(()=>{effects=old});effects++}}),w=g.world,mat=new MeshBasicMaterial({side:DoubleSide});let reopened
 const edit=(x,z,tool)=>{
  if(route==='legacy')return ()=>[g.dig(x,z,tool)]
  const shown=choose(g,x,z,tool,mat);assert(shown.allowed,shown.reason)
  return ()=>g.sculpt(shown,choose(g,x,z,tool,mat))
 }
 try{
  const before=stable(g),lots=[],stores=[]
  let saved
  const save=()=>{saved=w.snapshot();stores.push(saved.matter.revision)}
  near(before.support.low,3.448605537414551)
  for(const [tool,origin] of [['hoe',[3,4,2]],['pick',[3,3,2]]]){
   const accepted=w.atomic(edit(2.25,1.5,tool),save)
   assert.deepEqual(accepted[0].origin,origin);lots.push(...accepted)
   g.syncBuildings()
  }
  assert.deepEqual(stores,[1,2])
  near(support(g).low,3.429013729095459)
  const accepted=stable(g)
  const third=edit(2.25,2.25,'hoe')
  assert.throws(()=>w.atomic(third,save),/O apoio mudou/)
  assert.deepEqual(stores,[1,2],'unsupported edit must never reach durable store')
  assert.equal(effects,2,'registered external terrain-effect rollback survives guard rejection')
  assert.deepEqual(stable(g),accepted)
  for(const [i,p] of [...w.active.values()].entries())assert.strictEqual(p.mesh,accepted.meshes[i])
  assert.strictEqual(g.plan(),accepted.plan)
  assert.throws(edit(2.25,2.25,'hoe'),/O apoio mudou/,'direct host action also owns rollback')
  assert.deepEqual(stable(g),accepted);assert.equal(effects,2)
  g.syncBuildings()
  reopened=await farm(JSON.parse(JSON.stringify(saved)));await reopened.settle()
  assert.deepEqual(reopened.world.snapshot(),accepted.save)
  assert.deepEqual(support(reopened),accepted.support)
  verifyFoundation(reopened.plan().doc,accepted.support.p,{height:(x,z)=>reopened.world.surface(x,z)?.y})
  const y=accepted.support.p.deck,physical=reopened.world.physics.surfaces.sample({x:.75,y:y+.4,z:2.25},1,.5)
  assert(physical);near(physical.point.y,y,.002)
  // Restore exactly the original removed lots through the same native
  // host APIs. Then the formerly invalid neighbor operation is valid
  // alone, proving this is not a proximity ban or a changed edit radius.
  for(const lot of lots.reverse()){
   if(route==='legacy')g.place(2.25,1.5,lot.ticket)
   else{
    const shown=choose(g,2.25,1.5,'place',mat,lot.ticket)
    assert(shown.allowed,shown.reason)
    g.sculpt(shown,choose(g,2.25,1.5,'place',mat,lot.ticket))
   }
   g.syncBuildings()
  }
  assert.equal(w.pages.carried().length,0);assert.equal(w.pages.snapshot().deltas.length,0)
  assert.deepEqual(support(g),before.support)
  const alone=w.atomic(edit(2.25,2.25,'hoe'),save);assert.deepEqual(alone[0].origin,[3,4,3])
  g.syncBuildings()
  assert.equal(w.pages.carried().length,1)
  console.log('GE61_FOUNDATION',JSON.stringify({route,base:before.support.p.base,deck:y,lowBefore:before.support.low,lowAccepted:accepted.support.low,lowAfterRestore:support(g).low,stores,rollback:true,reopen:true}))
 }finally{mat.dispose();reopened?.world.dispose();w.dispose()}
})

test('partially resident dirty seam defers only uncertifiable support, permits unrelated edit, and resumes native work',async()=>{
 const g=await ready(undefined,{x:5.25,z:2.25}),w=g.world,mat=new MeshBasicMaterial({side:DoubleSide})
 try{
  const initial=support(g)
  // Real scheduler residency transition, not player teleport or generated
  // fallback. The target stays native while the floor's east edge retires.
  await w.settle({x:-6,z:3});g.syncBuildings()
  assert(w.editable(3.75,1.5));assert(!w.editable(6,1.5))
  const nearFloor=()=>choose(g,3.75,1.5,'hoe',mat)
  const near=nearFloor();assert(near.allowed,near.reason)
  const prior=w.snapshot();let writes=0
  assert.throws(()=>w.atomic(()=>g.sculpt(near,nearFloor()),()=>{writes++}),/Região indisponível para verificar o apoio/)
  assert.equal(writes,0);assert.deepEqual(w.snapshot(),prior)
  // The transaction's broad dirty page is not a blanket construction
  // reservation: this actual distant cut uses the same resident page.
  const distant=()=>choose(g,.75,3.75,'hoe',mat)
  const other=distant();assert(other.allowed,other.reason)
  const [lot]=w.atomic(()=>g.sculpt(other,distant()),()=>{writes++})
  assert.deepEqual(lot.origin,[1,4,5]);assert.equal(writes,1)
  await w.settle();g.syncBuildings()
  assert(w.editable(6,1.5));assert.deepEqual(support(g),initial)
  const restored=nearFloor();assert(restored.allowed,restored.reason)
  const [accepted]=w.atomic(()=>g.sculpt(restored,nearFloor()),()=>{writes++})
  assert.deepEqual(accepted.origin,[5,4,2]);assert.equal(writes,2)
  g.syncBuildings()
  verifyFoundation(g.plan().doc,initial.p,{height:(x,z)=>w.surface(x,z)?.y})
 }finally{mat.dispose();w.dispose()}
})
