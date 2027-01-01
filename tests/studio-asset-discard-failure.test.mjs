import test from 'node:test'
import assert from 'node:assert/strict'
import {studioAssetAdmission} from '../studio/asset-admission.js'
import {document,makeGLB,triangle} from './fixtures/studio-glb.mjs'
import {loadModel} from '@travessia/engine/assets'
import {dispose} from '@travessia/engine/graphics'

const limit=12*1048576
function bytes(n){
  const doc=document(),pos=new Float32Array(triangle)
  pos[3]+=n
  return new Uint8Array(makeGLB(doc,new Uint8Array(pos.buffer)))
}
async function fixture(faults=[]){
  const assets=new Map(),events=[],attempts=[]
  const batch=(totals={assetId:0,assetBytes:0})=>studioAssetAdmission({
    assets,...totals,limit,loadModel,disposeModel(model){
      attempts.push(model);return dispose(model)
    }
  })
  const original=batch(),existing=await original.admit(bytes(0)),totals=original.commit()
  const staged=batch(totals)
  assert.equal((await staged.admit(bytes(0))).model,existing.model)
  const entries=[]
  for(let i=1;i<=3;i++)entries.push(await staged.admit(bytes(i)))
  for(const [i,entry] of [existing,...entries].entries()){
    entry.model.traverse(node=>node.geometry?.addEventListener('dispose',()=>{
      events.push(i)
      if(faults[i-1])throw faults[i-1]
    }))
  }
  return {assets,events,attempts,existing,totals,entries,staged,batch}
}
function assertRetired(f){
  assert.deepEqual(f.attempts,f.entries.map(e=>e.model))
  assert.deepEqual(f.events,[1,2,3])
  assert.equal(f.assets.size,1)
  assert.equal(f.assets.get(f.existing.id).model,f.existing.model)
  f.staged.discard()
  assert.deepEqual(f.events,[1,2,3])
  assert.throws(()=>f.staged.commit(),/encerrada/)
}

test('real imported GLB rejection retires every new model despite one independent Three disposal failure',async()=>{
  const error=new Error('injected resource disposal event failure'),f=await fixture([error])
  try{
    assert.throws(()=>f.staged.discard(),e=>e===error)
    assertRetired(f)
    await assert.rejects(f.staged.admit(bytes(4)),/encerrada/)
    // A new admission owns new resources and may reuse the retired IDs;
    // the older admitted model remains the exact shared reference.
    const next=f.batch(f.totals),reused=await next.admit(bytes(0)),replacement=await next.admit(bytes(1))
    assert.equal(reused.model,f.existing.model)
    assert.equal(replacement.id,f.entries[0].id)
    assert.notEqual(replacement.model,f.entries[0].model)
    assert.deepEqual(next.commit(),{assetId:2,assetBytes:bytes(0).length+bytes(1).length})
    assert.equal(f.assets.get(replacement.id).model,replacement.model)
  }finally{for(const {model} of f.assets.values())dispose(model)}
})

test('multiple independent GLB retirement exceptions preserve their registration order and never retry partially retired models',async()=>{
  const a=new Error('first event failure'),b=new Error('third event failure'),f=await fixture([a,null,b])
  try{
    assert.throws(()=>f.staged.discard(),e=>e instanceof AggregateError&&e.errors.length===2&&e.errors[0]===a&&e.errors[1]===b)
    assertRetired(f)
  }finally{dispose(f.existing.model)}
})

test('normal staged discard releases exactly new GLBs once and preserves committed registry',async()=>{
  const f=await fixture()
  try{f.staged.discard();assertRetired(f)}finally{dispose(f.existing.model)}
})
