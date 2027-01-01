import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {worldStream} from '../engine/src/stream.js'
const turn=()=>new Promise(setImmediate)
const keys=w=>[...w.values()].map(v=>v.key).sort()
const state=w=>({keys:keys(w),revision:w.revision,count:w.count,backlog:w.backlog})
const expected=(x,z)=>Array.from({length:9},(_,i)=>(x+Math.floor(i/3)-1)+','+(z+i%3-1)).sort()

function host(){const scene=new T.Scene(),loaded=[],released=[];let serial=0
 const load=(key,o)=>{const value={key,lod:o.lod,seed:o.seed,serial:++serial,mesh:new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial())}
  scene.add(value.mesh);loaded.push(value);return value
 }
 const unload=(key,value)=>{assert.equal(key,value.key);assert(!released.includes(value));assert.equal(value.mesh.parent,scene)
  scene.remove(value.mesh);value.mesh.geometry.dispose();value.mesh.material.dispose();released.push(value)
 }
 return {scene,loaded,released,load,unload}
}
test('2D reject of partially evaluated LOD set preserves resident lease and retry at same observer restores the whole target window',async()=>{
 const at={x:0,z:0},next={x:8,z:0}
 async function scenario(inject){
  let fault=false,calls=0;const h=host(),errors=[]
  const w=worldStream({size:4,radius:1,budget:16,seed:1912,lodFor:(distance,radius)=>{
   if(fault&&++calls===5)return NaN
   return Number(distance===radius)
  },loadSector:h.load,unloadSector:h.unload,onError:e=>errors.push(e)})
  try{
   w.update(at);await turn();assert.deepEqual(keys(w),expected(0,0))
   const before=state(w),original=h.loaded.slice()
   if(inject){
    fault=true;assert.throws(()=>w.update(next),/Invalid sector LOD/);fault=false
    assert.deepEqual(state(w),before,'rejected selection cannot consume signature, queue or revision')
    assert.deepEqual(h.loaded,original);assert.deepEqual(h.released,[])
   }
   w.update(next);await turn()
   assert.deepEqual(keys(w),expected(2,0));assert.equal(w.count,9);assert.equal(w.backlog,0);assert.deepEqual(errors,[])
   const after=state(w),count=h.loaded.length
   w.update(next);await turn();assert.deepEqual(state(w),after);assert.equal(h.loaded.length,count)
   assert.equal(h.scene.children.length,9)
   return {loaded:h.loaded.map(({key,lod,seed})=>[key,lod,seed]),released:h.released.map(({key,lod})=>[key,lod]),state:after}
  }finally{w.dispose();assert.equal(h.scene.children.length,0);assert.equal(h.loaded.length,h.released.length)}
 }
 assert.deepEqual(await scenario(true),await scenario(false),'recovered valid path equals clean host trace')
})
test('2D callback throw preserves pending budget and cancellation; accepted retry aborts and retires stale native result exactly once',async()=>{
 const h=host(),started=[],oldAt={x:0,z:0},next={x:12,z:0};let finish,oldSignal,calls=0,fault=false
 const w=worldStream({size:4,radius:1,budget:1,seed:42,lodFor:(d,r)=>{if(fault&&++calls===4)throw Error('profile unavailable');return Number(d===r)},
  loadSector(key,o){started.push(key);if(key==='0,0'){oldSignal=o.signal;return new Promise(r=>finish=()=>r(h.load(key,o)))}return h.load(key,o)},
  unloadSector:h.unload})
 try{
  w.update(oldAt);await turn();assert.deepEqual(started,['0,0']);assert.equal(w.backlog,9)
  const before=state(w)
  fault=true;assert.throws(()=>w.update(next),/profile unavailable/);fault=false
  assert.deepEqual(state(w),before);assert.equal(oldSignal.aborted,false);assert.deepEqual(started,['0,0'])
  w.update(next);assert.equal(oldSignal.aborted,true)
  finish();await turn()
  assert.deepEqual(h.released.map(v=>v.key),['0,0']);assert.equal(w.count,0)
  for(let i=0;i<9;i++){w.update(next);await turn()}
  assert.equal(w.backlog,0);assert.deepEqual(keys(w),expected(3,0));assert.equal(started[1],'3,0')
  assert.equal(h.scene.children.length,9)
 }finally{w.dispose();assert.equal(h.loaded.length,h.released.length);assert.equal(h.scene.children.length,0)}
})
for(const dimensions of [2,3])test('explicit pins and valid LOD replacement retain order/dedupe/state after malformed LOD '+dimensions+'D',async()=>{
 const h=host(),stateByKey=new Map(),at={x:0,y:0,z:0},pin=i=>dimensions===2?i+',0':i+',0,0'
 let fault=false,n=0,loadCount=0
 const keys0=[pin(0),pin(1)],keys1=[pin(1),pin(2),pin(3)]
 const w=worldStream({dimensions,size:4,radius:1,budget:3,seed:8,state:stateByKey,lodFor:(d,r)=>{
  if(fault&&++n===2)return -1
  return Number(d>=r)
 },loadSector(k,o){loadCount++;const value=h.load(k,o);value.saved=o.state;return value},unloadSector:h.unload})
 try{
  w.update(at,keys0);await turn();assert.deepEqual(keys(w),keys0)
  stateByKey.set(pin(1),'kept')
  const before=state(w)
  const next={...at,x:4};fault=true;assert.throws(()=>w.update(next,keys1),/LOD/);fault=false
  assert.deepEqual(state(w),before);assert.equal(h.released.length,0)
  w.update(next,keys1);await turn();assert.deepEqual(keys(w),keys1)
  const center=[...w.values()].find(v=>v.key===pin(1));assert.equal(center.saved,'kept');assert.equal(center.lod,0)
  assert.deepEqual(h.released.map(v=>v.key),[pin(0),pin(1)])
  const after=state(w),count=loadCount;w.update(next,keys1.slice().reverse());await turn()
  assert.deepEqual(state(w),after);assert.equal(loadCount,count)
  assert.throws(()=>w.update(next,[pin(1),pin(1)]),/keys/);assert.deepEqual(state(w),after)
 }finally{w.dispose();assert.equal(h.loaded.length,h.released.length)}
})
