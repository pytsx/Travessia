import test from 'node:test'
import assert from 'node:assert/strict'
import {studioAssetAdmission} from '../studio/asset-admission.js'
import {loadModel} from '@travessia/engine/assets'
import {dispose} from '@travessia/engine/graphics'
import {document,makeGLB,triangle} from './fixtures/studio-glb.mjs'

const bytes=n=>{const pos=new Float32Array(triangle);pos[3]+=n
  return new Uint8Array(makeGLB(document(),new Uint8Array(pos.buffer)))}
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}}
const asBuffer=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)
function fixture(){
  const assets=new Map(),decoded=[],attempts=[],events=new Map()
  async function decode(buffer){
    const model=await loadModel(buffer)
    decoded.push(model);events.set(model,0)
    model.traverse(n=>n.geometry?.addEventListener('dispose',()=>events.set(model,events.get(model)+1)))
    return model
  }
  const retire=model=>{attempts.push(model);dispose(model)}
  const limit=bytes(0).length
  const batch=({assetId=0,assetBytes=0}={},loader=decode,disposer=retire)=>studioAssetAdmission({
    assets,assetId,assetBytes,limit,loadModel:loader,disposeModel:disposer})
  const cleanup=()=>{for(const model of decoded)if(!events.get(model))dispose(model)}
  return {assets,decoded,attempts,events,decode,retire,batch,limit,cleanup}
}
const closedError=/encerrada/
const busyError=/andamento/
async function admitted(f){
  const b=f.batch(),existing=await b.admit(bytes(0)),totals=b.commit()
  return {existing,totals}
}
test('discard while actual GLB decode is pending revokes admission, releases late native resources once and keeps committed owner',async()=>{
  const f=fixture(),{existing,totals}=await admitted(f),gate=deferred()
  let pending,b
  try{
    b=f.batch(totals,async buffer=>{await gate.promise;return f.decode(buffer)})
    pending=b.admit(bytes(1))
    b.discard();b.discard()
    const refused=assert.rejects(pending,closedError)
    gate.resolve();await refused
    assert.equal(f.decoded.length,2)
    assert.deepEqual(f.attempts,[f.decoded[1]])
    assert.equal(f.events.get(f.decoded[1]),1);assert.equal(f.events.get(existing.model),0)
    assert.equal(f.assets.size,1);assert.strictEqual(f.assets.get(existing.id).model,existing.model)
    b.discard();assert.deepEqual(f.attempts,[f.decoded[1]])
    assert.throws(()=>b.commit(),closedError)
    const next=f.batch(totals),fresh=await next.admit(bytes(1))
    assert.equal(fresh.id,'glb-2')
    assert.deepEqual(next.commit(),{assetId:2,assetBytes:f.limit*2})
  }finally{gate.resolve();await pending?.catch(()=>{});b?.discard();f.cleanup()}
})
test('late closed native model cleanup fault preserves ordered primary and retirement error, never retries release',async()=>{
  const f=fixture(),gate=deferred(),failure=Error('post-native-disposal fault')
  const b=f.batch({},async buffer=>{await gate.promise;return f.decode(buffer)},model=>{f.retire(model);throw failure})
  const pending=b.admit(bytes(0))
  try{
    b.discard()
    const refusal=assert.rejects(pending,e=>e instanceof AggregateError&&e.errors.length===2&&closedError.test(e.errors[0].message)&&e.errors[1]===failure)
    gate.resolve();await refusal
    assert.deepEqual(f.attempts,[f.decoded[0]])
    assert.equal(f.events.get(f.decoded[0]),1)
    b.discard();assert.equal(f.attempts.length,1);assert.equal(f.assets.size,0)
  }finally{gate.resolve();await pending.catch(()=>{});b.discard();f.cleanup()}
})
test('commit refuses an in-flight GLB but leaves the valid admission able to finish and commit exact bytes',async()=>{
  const f=fixture(),gate=deferred(),b=f.batch({},async buffer=>{await gate.promise;return f.decode(buffer)})
  const pending=b.admit(bytes(1))
  try{
    assert.throws(()=>b.commit(),busyError)
    assert.equal(f.assets.size,0)
    gate.resolve();const entry=await pending
    assert.equal(entry.id,'glb-1')
    assert.deepEqual(b.commit(),{assetId:1,assetBytes:f.limit})
    assert.strictEqual(f.assets.get(entry.id).model,entry.model)
    assert.deepEqual(f.attempts,[])
  }finally{gate.resolve();await pending.catch(()=>{});b.discard();f.cleanup()}
})
test('concurrent distinct GLBs cannot over-admit the real byte quota; serial duplicate and subsequent valid calls preserve IDs',async()=>{
  const f=fixture(),b=f.batch()
  try{
    const all=await Promise.allSettled([0,1,2,3].map(i=>b.admit(bytes(i))))
    assert.equal(all.filter(x=>x.status==='fulfilled').length,1)
    for(const x of all.slice(1)){assert.equal(x.status,'rejected');assert.match(x.reason.message,busyError)}
    assert.equal(f.decoded.length,1);assert.equal(f.assets.size,0)
    const first=all[0].value
    const second=await b.admit(bytes(1)),third=await b.admit(bytes(2))
    assert.deepEqual([first.id,second.id,third.id],['glb-1','glb-2','glb-3'])
    await assert.rejects(b.admit(bytes(3)),/36 MiB/)
    assert.strictEqual((await b.admit(bytes(0),'glb-1')).model,first.model)
    assert.deepEqual(b.commit(),{assetId:3,assetBytes:f.limit*3})
    assert.equal(f.assets.size,3);assert.equal(f.decoded.length,3)
  }finally{b.discard();f.cleanup()}
})
test('invalid bytes and actual decoder rejection release the admission guard for a valid retry without consuming ID or quota',async()=>{
  const f=fixture(),b=f.batch()
  try{
    await assert.rejects(b.admit(new Uint8Array(f.limit+1)),/12 MiB/)
    const malformed=bytes(0);malformed[0]=0
    await assert.rejects(b.admit(malformed))
    const loaded=await b.admit(bytes(0))
    assert.equal(loaded.id,'glb-1');assert.deepEqual(b.commit(),{assetId:1,assetBytes:f.limit})
    assert.equal(f.decoded.length,1);assert.deepEqual(f.attempts,[])
  }finally{b.discard();f.cleanup()}
})
test('shared loader root cannot transfer or retire a previously committed native asset under different bytes',async()=>{
  const f=fixture(),{existing,totals}=await admitted(f)
  const b=f.batch(totals,async()=>existing.model)
  try{
    await assert.rejects(b.admit(bytes(1)),/proprietário/)
    assert.strictEqual((await b.admit(bytes(0))).model,existing.model)
    b.discard()
    assert.deepEqual(f.attempts,[]);assert.equal(f.events.get(existing.model),0)
    assert.equal(f.assets.size,1);assert.strictEqual(f.assets.get(existing.id).model,existing.model)
  }finally{b.discard();f.cleanup()}
})
test('late shared root after discard cannot retire the very same already-retired staged native owner twice',async()=>{
  const f=fixture(),gate=deferred()
  let first,calls=0,pending
  const b=f.batch({},async buffer=>{if(++calls===1)return f.decode(buffer);await gate.promise;return first.model})
  try{
    first=await b.admit(bytes(0))
    pending=b.admit(bytes(1))
    b.discard()
    assert.equal(f.events.get(first.model),1)
    const refusal=assert.rejects(pending,closedError)
    gate.resolve();await refusal
    b.discard();assert.deepEqual(f.attempts,[first.model])
    assert.equal(f.events.get(first.model),1);assert.equal(f.assets.size,0)
  }finally{gate.resolve();await pending?.catch(()=>{});b.discard();f.cleanup()}
})
