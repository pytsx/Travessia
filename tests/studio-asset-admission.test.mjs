import test from 'node:test'
import assert from 'node:assert/strict'
import {studioAssetAdmission} from '../studio/asset-admission.js'
import {loadModel,validateGLB} from '@travessia/engine/assets'
import {triangle,document,makeGLB} from './fixtures/studio-glb.mjs'
import {blank,validate} from '../studio/world.js'
import {history} from '../studio/history.js'
const MiB=1048576
function registry(limit=12*MiB,loader=loadModel){
 const assets=new Map(),disposed=[];let assetId=0,assetBytes=0,loads=0
 const batch=()=>studioAssetAdmission({assets,assetId,assetBytes,limit,
  loadModel:async b=>{loads++;return loader(b)},disposeModel:m=>disposed.push(m)})
 const commit=b=>{({assetId,assetBytes}=b.commit())}
 return {assets,disposed,batch,commit,get bytes(){return assetBytes},get loads(){return loads},get id(){return assetId}}
}
function largeModel(){
 const doc=document(),bin=new Uint8Array(10*MiB)
 bin.set(new Uint8Array(triangle.buffer))
 doc.buffers[0].byteLength=bin.length
 const b=makeGLB(doc,bin)
 validateGLB(b)
 return new Uint8Array(b)
}
test('four real large GLB reopens preserve exact identity, decoder and byte budget',async()=>{
 const r=registry(),bytes=largeModel()
 assert(bytes.length*4>36*MiB&&bytes.length<12*MiB)
 let first
 for(let n=0;n<5;n++){
  const b=r.batch(),asset=await b.admit(bytes.slice(),first?.id)
  r.commit(b);first??=asset
  assert.equal(asset.id,first.id);assert.equal(asset.model,first.model)
  assert.equal(r.assets.size,1);assert.equal(r.bytes,bytes.length);assert.equal(r.loads,1)
 }
 assert.equal(r.id,1);assert.deepEqual(r.disposed,[])
})
test('different equal-length payloads stay distinct; duplicate file aliases reuse new staged asset; rejected batch releases only its own resources',async()=>{
 const r=registry(16,async buffer=>({content:[...new Uint8Array(buffer)]}))
 const a=new Uint8Array([1,2,3,4]),b=new Uint8Array([1,2,9,4])
 let stage=r.batch()
 const first=await stage.admit(a,'glb-1'),alias=await stage.admit(a.slice(),'glb-99')
 const other=await stage.admit(b,'glb-1')
 assert.equal(first.id,alias.id);assert.notEqual(first.id,other.id)
 r.commit(stage);assert.equal(r.loads,2);assert.equal(r.bytes,8)
 const original=[...r.assets]
 stage=r.batch()
 assert.equal((await stage.admit(a,'glb-1')).model,first.model)
 const staged=await stage.admit(new Uint8Array([5,6,7,8]))
 await assert.rejects(stage.admit(new Uint8Array(17)),/12 MiB/)
 stage.discard()
 assert.deepEqual([...r.assets],original);assert.deepEqual(r.disposed,[staged.model])
 assert.equal(r.id,2);assert.equal(r.bytes,8)
 stage=r.batch()
 assert.equal((await stage.admit(new Uint8Array([5,6,7,8]))).id,staged.id)
 r.commit(stage)
 assert.equal(r.id,3);assert.equal(r.bytes,12)
})
test('unique budget remains bounded; exact duplicate allowed at capacity, undo/redo keep old model references',async()=>{
 const r=registry(4,async b=>({bytes:[...new Uint8Array(b)]})),ids=[]
 for(let i=1;i<=3;i++){
  const stage=r.batch(),entry=await stage.admit(new Uint8Array(4).fill(i))
  r.commit(stage);ids.push(entry.id)
 }
 assert.equal(r.bytes,12);assert.equal(r.assets.size,3)
 let stage=r.batch()
 await assert.rejects(stage.admit(new Uint8Array(4).fill(4)),/36 MiB/)
 assert.equal((await stage.admit(new Uint8Array(4).fill(2))).id,ids[1])
 r.commit(stage);assert.equal(r.bytes,12);assert.equal(r.loads,3)
 const d=blank(),h=history(d,{load:validate,validate})
 const model=asset=>({id:1,kind:'glb',asset,x:0,y:0,z:0,yaw:0,scale:1,solid:true})
 h.edit(w=>w.entities=[model(ids[0])]);h.edit(w=>w.entities=[model(ids[2])])
 h.undo();assert.equal(h.document.entities[0].asset,ids[0]);assert(r.assets.has(ids[0]))
 h.redo();assert.equal(h.document.entities[0].asset,ids[2]);assert(r.assets.has(ids[2]))
})
