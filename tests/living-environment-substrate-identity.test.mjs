import test from 'node:test'
import assert from 'node:assert/strict'
import {terrainGrid} from '../engine/src/terrain.js'
import {territory,livingEnvironment} from '../engine/src/living-environment.js'

const A='voxel-habitat/1/00000001',B='voxel-habitat/1/00000002'
const d={...territory(42),strokes:[{kind:'forest',points:[[0,0]],radius:21,strength:1,softness:.4,erase:false},{kind:'stone',points:[[0,0]],radius:21,strength:1,softness:.4,erase:false}]}
function field(id,mineral){
 const x=terrainGrid(32,128,()=>0)
 if(id!==undefined)x.substrateIdentity=id
 if(mineral!==undefined)x.surfaceMaterialAt=()=>mineral
 return x
}
const grow=(field,snapshot)=>livingEnvironment({recipe:d,field,extent:32,readOnlyBed:true,snapshot})
const step=e=>{for(let i=0;i<173;i++)e.step(()=>({rain:.4,temperature:.3,humidity:.7}))}
test('versioned equal geometry different substrate rejects foreign checkpoints',()=>{
 const a=grow(field(A,'river-sand')),b=grow(field(B,'fractured-scree'))
 assert.notEqual(a.sample('rock',0,0),b.sample('rock',0,0))
 assert.notEqual(a.checkpoint().identity,b.checkpoint().identity)
 step(a)
 const saved=a.checkpoint(),again=grow(field(A,'river-sand'),saved)
 assert.equal(saved.substrateIdentity,A)
 assert.deepEqual(again.checkpoint(),saved)
 assert.deepEqual(again.points,a.points)
 assert.throws(()=>grow(field(B,'fractured-scree'),saved),/incompatível/)
 assert.throws(()=>grow(field(undefined,'river-sand'),saved),/incompatível/)
 const {substrateIdentity,...stripped}=saved
 assert.throws(()=>grow(field(A,'river-sand'),stripped),/incompatível/)
 step(a);step(again)
 assert.deepEqual(again.checkpoint(),a.checkpoint())
})
test('legacy marker absent retains old geological fallback, carried sites and bytes across resumes',()=>{
 const old=grow(field())
 const rock=old.points.find(o=>o.kind==='boulder')
 assert.ok(rock)
 assert.ok(old.interact(rock,'take'))
 step(old)
 const saved=old.checkpoint()
 assert.equal(Object.hasOwn(saved,'substrateIdentity'),false)
 const a=grow(field(A,'river-sand'),saved),b=grow(field(B,'fractured-scree'),saved)
 assert.deepEqual(a.checkpoint(),saved);assert.deepEqual(b.checkpoint(),saved)
 assert.deepEqual(a.points,old.points);assert.deepEqual(b.points,old.points)
 assert.equal(a.carried,1);assert.equal(b.carried,1)
 assert.deepEqual(a.colliders(0,0,32),old.colliders(0,0,32))
 step(old);step(a);step(b)
 assert.deepEqual(a.checkpoint(),old.checkpoint());assert.deepEqual(b.checkpoint(),old.checkpoint())
 assert.deepEqual(grow(field(B,'fractured-scree'),a.checkpoint()).checkpoint(),old.checkpoint())
 // Existing non-voxel material-aware adapters still use their own mineral.
 const material=grow(field(undefined,'fractured-scree'))
 assert.notEqual(material.sample('rock',25,0),grow(field()).sample('rock',25,0))
 assert.deepEqual(grow(field(undefined,'fractured-scree'),material.checkpoint()).checkpoint(),material.checkpoint())
})
test('malformed and mismatched authority admission reject before field height or material is read',()=>{
 let calls=0
 const source=id=>({substrateIdentity:id,height(){calls++;return 0},surfaceMaterialAt(){calls++;return 'river-sand'}})
 for(const id of [null,0,{},[],true,'','voxel-habitat/2/00000001','voxel-habitat/1/ABCDEF01','voxel-habitat/1/000000001','voxel-habitat/1/00000001\n'])
  assert.throws(()=>grow(source(id)),/Invalid substrate identity/)
 const saved=grow(field(A,'river-sand')).checkpoint()
 for(const marker of [undefined,null,B,'bad',{}])
  assert.throws(()=>grow(source(A),{...saved,substrateIdentity:marker}),/incompatível/)
 assert.throws(()=>grow(source(undefined),saved),/incompatível/)
 assert.equal(calls,0)
})
