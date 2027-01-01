import test from 'node:test'
import assert from 'node:assert/strict'
import {loadModel} from '@travessia/engine/assets'
import {spawnCharacter} from '@travessia/engine'
import {characterController} from '@travessia/engine/character-controller'
import {studioAssetAdmission} from '../studio/asset-admission.js'
import {blank,validate,makeWorld,simulate,studioSpec} from '../studio/world.js'
import {document,makeGLB} from './fixtures/studio-glb.mjs'

const dispose=model=>model.traverse(n=>{n.geometry?.dispose();for(const m of Array.isArray(n.material)?n.material:[n.material])m?.dispose()})
function registry(){
 const assets=new Map();let assetId=0,assetBytes=0,loads=0
 const batch=()=>studioAssetAdmission({assets,assetId,assetBytes,limit:1024*1024,loadModel:b=>{loads++;return loadModel(b)},disposeModel:dispose})
 return {assets,batch,commit(b){({assetId,assetBytes}=b.commit())},get loads(){return loads},get bytes(){return assetBytes},close(){for(const {model} of assets.values())dispose(model)}}
}
function glb(halfX){
 const d=document();d.asset.extras={travessia:{collider:{shape:'box',height:1.3,halfX,halfZ:.5}}}
 return new Uint8Array(makeGLB(d))
}
function motion(assets,asset){
 const doc=validate({...blank(),relief:'flat',entities:[{id:1,kind:'glb',asset,x:0,y:0,z:0,scale:1,yaw:0,solid:true}]},assets)
 const w=makeWorld(doc,null,null,{assets}),sim=simulate(doc,w,assets),kcc=characterController(studioSpec,w.field,{splitSupport:false})
 const p=spawnCharacter(studioSpec,{x:1.5,z:-3})
 try{
  const collider=sim.colliders().find(o=>o.id===1)
  for(let i=0;i<150;i++){kcc.sync(sim.colliders());kcc.step(p,1/60,{dx:0,dz:.04});sim.step(1/60)}
  assert.ok(p.grounded)
  return {doc,halfX:collider.halfX,z:p.z}
 }finally{kcc.dispose();sim.dispose()}
}
test('admitted GLB package, exact byte dedup and native Studio collider stay bound when caller buffer changes',async()=>{
 const a=registry(),reopen=registry(),old=glb(.5),other=glb(2.5),caller=old.slice()
 assert.equal(old.length,other.length)
 try{
  let b=a.batch(),first=await b.admit(caller);a.commit(b)
  const before=motion(a.assets,first.id);assert.equal(before.halfX,.5);assert.ok(before.z>2.5)
  caller.set(other)
  assert.equal(first.model.userData.collider.halfX,.5)
  assert.deepEqual(a.assets.get(first.id).bytes,old,'durable bytes still match loaded original')
  // Shape of the existing Studio authored package, with one selected model.
  const serialized=JSON.stringify({...before.doc,models:{[first.id]:Buffer.from(a.assets.get(first.id).bytes).toString('base64')}})
  const {models,...saved}=JSON.parse(serialized)
  b=reopen.batch();const restored=await b.admit(new Uint8Array(Buffer.from(models[first.id],'base64')),first.id);reopen.commit(b)
  const after=motion(reopen.assets,restored.id)
  assert.equal(after.halfX,before.halfX);assert.equal(after.z,before.z)
  assert.deepEqual(saved.entities,before.doc.entities)
  b=a.batch();const alias=await b.admit(old.slice(),'glb-99');a.commit(b)
  assert.equal(alias.id,first.id);assert.equal(alias.model,first.model);assert.equal(a.loads,1)
  b=a.batch();const distinct=await b.admit(caller,first.id);a.commit(b)
  assert.notEqual(distinct.id,first.id);assert.equal(distinct.model.userData.collider.halfX,2.5)
  assert.equal(a.loads,2);assert.equal(a.bytes,old.length+other.length)
  const blocked=motion(a.assets,distinct.id);assert.equal(blocked.halfX,2.5);assert.ok(blocked.z<-.5)
  assert.equal(motion(a.assets,first.id).z,before.z)
  console.log({original:before.z,reopened:after.z,different:blocked.z,colliders:[before.halfX,after.halfX,blocked.halfX]})
 }finally{a.close();reopen.close()}
})
test('typed array subview and Buffer slice keep independent admission custody; malformed admissions leave the registry intact',async()=>{
 const a=registry(),old=glb(.5),other=glb(2.5)
 try{
  const full=Buffer.alloc(old.length+4);Buffer.from(old).copy(full,2);const slice=full.subarray(2,2+old.length)
  let b=a.batch(),first=await b.admit(slice);a.commit(b)
  slice.set(other)
  assert.deepEqual(a.assets.get(first.id).bytes,old)
  assert.equal(first.model.userData.collider.halfX,.5)
  const invalid=new Uint8Array(old.length);b=a.batch()
  await assert.rejects(b.admit(invalid))
  b.discard();assert.equal(a.assets.size,1);assert.equal(a.bytes,old.length)
  b=a.batch();assert.equal((await b.admit(old.slice())).model,first.model);a.commit(b)
  assert.equal(a.assets.size,1);assert.equal(a.bytes,old.length)
 }finally{a.close()}
})
