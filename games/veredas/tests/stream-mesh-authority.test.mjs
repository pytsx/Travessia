import test from 'node:test'
import assert from 'node:assert/strict'
import {generate,openWorld} from '../src/world.js'

const cases=[
 {move:{x:6.1,z:3},x:0,z:3,key:'-1,0',climate:null},
 {move:{x:-.1,z:3},x:5.25,z:3,key:'1,0',climate:'regional-v1'},
 {move:{x:3,z:6.1},x:3,z:0,key:'0,-1',climate:'regional-v1'},
 {move:{x:3,z:-.1},x:3,z:5.25,key:'0,1',climate:null},
]
const home={x:3,z:3}
function verifyAuthority(w,key){
 const q=w.active.get(key),expected=w.pages.mesh(q.x,q.z,0)
 assert.equal(q.lod,0);assert.equal(q.meshLod,0)
 assert.deepEqual(q.mesh.indices,expected.indices)
 assert.deepEqual(q.mesh.vertices,expected.vertices)
 assert.equal(w.physics.terrainCount,[...w.active.values()].filter(q=>!q.lod).length)
 assert.equal(w.physics.terrainCount,9)
}
for(const {move,x,z,key,climate} of cases)test('edit and reverse while the near full mesh is retiring '+key,async()=>{
 const w=await openWorld(generate(4172,{climatologyKey:climate}));let reference
 try{
  await w.settle(home)
  const climateBefore=w.land.climatology?.sampleAt(x,z),initial=w.active.get(key)
  const trees=w.entities().filter(q=>q.kind==='tree')
  assert.equal(initial.lod,0)
  w.update(move)
  // Before any cooperative loader microtask, native authority has retired
  // but the old full-resolution mesh is deliberately still displayed.
  const retiring=w.active.get(key);assert.equal(retiring.lod,1);assert.equal(retiring.meshLod,0)
  assert.equal(retiring.mesh,initial.mesh)
  const tx=w.pages.prepare({mode:'dig',center:w.top(x,z).center,revision:0,workBudget:1e6})
  assert(tx.keys.includes(key));w.applyEdit(tx)
  const edited=w.active.get(key);assert.equal(edited.lod,1);assert.equal(edited.meshLod,0)
  assert.deepEqual(edited.mesh.indices,w.pages.mesh(edited.x,edited.z,0).indices)
  // Turn back while the same full-resolution descriptor is retained.
  w.update(home);await w.settle(home);verifyAuthority(w,key)
  assert.deepEqual(w.land.climatology?.sampleAt(x,z),climateBefore)
  assert.deepEqual(w.entities().filter(q=>q.kind==='tree').sort((a,b)=>a.id.localeCompare(b.id)),trees.sort((a,b)=>a.id.localeCompare(b.id)))
  reference=await openWorld(w.snapshot());await reference.settle(home)
  verifyAuthority(reference,key)
  const q=w.active.get(key),other=reference.active.get(key)
  let max=0,count=0,ownerContacts=0
  const ids=p=>new Map([...p.active.values()].filter(r=>!r.lod).map(r=>[r.serial,r.key]))
  const actualIds=ids(w),referenceIds=ids(reference)
  // Compare the actual committed Rapier witness with a full-resolution
  // reconstruction, not a synthetic heightfield or visual interpolation.
  for(let i=1;i<24;i++)for(let j=1;j<24;j++){
   const x=q.x*6+i*.25,z=q.z*6+j*.25
   const cast=p=>p.physics.sweepTerrainContact({x,y:8,z},{x,y:.1,z},.012)
   const a=cast(w),b=cast(reference)
   assert.equal(!!a,!!b)
   if(!a)continue
   assert(actualIds.has(a.body.id));assert(referenceIds.has(b.body.id))
   assert.equal(actualIds.get(a.body.id),referenceIds.get(b.body.id))
   if(a.body.id===q.serial){assert.equal(b.body.id,other.serial);ownerContacts++}
   const error=Math.abs(a.contactPoint.y-b.contactPoint.y);max=Math.max(max,error);count++
   assert(error<1e-5,'Native surface deviates from full-resolution reconstruction: '+error)
  }
  assert(count>=500&&ownerContacts>=400);console.log({key,triangles:q.mesh.indices.length/3,contacts:count,ownerContacts,maxErrorM:max})
 }finally{reference?.dispose();w.dispose()}
})

test('an actually reduced visual cannot be promoted before its full mesh returns',async()=>{
 const w=await openWorld(generate(4172,{climatologyKey:'regional-v1'}));const key='-1,0'
 try{
  await w.settle(home);await w.settle({x:6.1,z:3})
  const far=w.active.get(key);assert.equal(far.lod,1);assert.equal(far.meshLod,1)
  w.edit({mode:'dig',center:w.top(0,3).center,revision:0,workBudget:1e6})
  assert.equal(w.active.get(key).meshLod,1)
  w.update(home);assert.equal(w.active.get(key).lod,1);assert.equal(w.surface(-3,3),null)
  await w.settle(home);verifyAuthority(w,key)
 }finally{w.dispose()}
})
