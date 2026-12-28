import test from 'node:test'
import assert from 'node:assert/strict'
import {worldStream} from '../engine/src/stream.js'
const turn=()=>new Promise(setImmediate)
const seedFor=(seed,x,y,z)=> (seed^Math.imul(x,73856093)^Math.imul(z,19349663)^Math.imul(y,83492791))>>>0
const keys=w=>[...w.values()].map(row=>row.key).sort()
test('legacy default 2D and explicit dimensions:2 retain original XZ key/order/LOD/seed shape; never read observer Y',async()=>{
  const seed=1912,at={x:0,z:-1,get y(){throw Error('2D cannot read Y')}}
  async function trace(options){
    const rows=[],released=[]
    const w=worldStream({size:8,radius:1,budget:3,seed,...options,loadSector(key,o){
      const row={key,x:o.x,z:o.z,d:o.d,lod:o.lod,seed:o.seed,hasY:Object.hasOwn(o,'y')};rows.push(row);return row
    },unloadSector(key,row){released.push(row)}})
    for(let i=0;i<3;i++){w.update(at);await turn()}
    w.dispose()
    return {rows,released,revision:w.revision}
  }
  const implicit=await trace({}),explicit=await trace({dimensions:2})
  assert.deepEqual(implicit,explicit)
  assert.deepEqual(implicit.rows.map(r=>r.key),['0,-1','-1,-2','-1,-1','-1,0','0,-2','0,0','1,-2','1,-1','1,0'])
  assert.equal(implicit.revision,18)
  for(const r of implicit.rows){
    assert.equal(r.hasY,false);assert.equal(r.seed,(seed^Math.imul(r.x,73856093)^Math.imul(r.z,19349663))>>>0)
    assert.equal(r.lod,r.key==='0,-1'?0:1)
  }
})
test('3D implicit window loads nearest first, respects bounded frame budget, reacts to Y-only movement and preserves state and seed on revisit',async()=>{
  const seed=1912,state=new Map(),loaded=[],retired=[]
  const w=worldStream({dimensions:3,size:8,radius:1,budget:4,seed,state,loadSector(key,o){
    const row={key,x:o.x,y:o.y,z:o.z,d:o.d,lod:o.lod,seed:o.seed,state:o.state};loaded.push(row);return row
  },unloadSector(key,row){retired.push(row)}})
  async function move(at){
    for(let i=0;i<12;i++){
      const prev=loaded.length;w.update(at);await turn()
      assert.ok(loaded.length-prev<=4);assert.equal(loaded.length-retired.length,w.count)
      assert.ok(w.count<=27)
      if(!w.backlog)break
    }
    assert.equal(w.count,27);assert.equal(w.backlog,0);assert.equal(new Set(keys(w)).size,27)
  }
  const origin={x:0,y:8,z:-1};await move(origin)
  const center=[...w.values()].find(r=>r.key==='0,1,-1')
  assert.equal(loaded[0].key,center.key);assert.equal(center.d,0);assert.equal(center.lod,0)
  assert.equal(center.seed,seedFor(seed,0,1,-1))
  assert.notEqual([...w.values()].find(r=>r.key==='0,0,-1').seed,center.seed)
  const expected=[]
  for(let x=-1;x<=1;x++)for(let y=0;y<=2;y++)for(let z=-2;z<=0;z++)expected.push(x+','+y+','+z)
  assert.deepEqual(keys(w),expected.sort())
  state.set(center.key,{editRevision:7})
  const priorRevision=w.revision
  await move({x:0,y:16,z:-1})
  assert.ok(w.revision>priorRevision);assert.ok(!keys(w).includes('0,0,-1'));assert.ok(keys(w).includes('0,3,-1'))
  await move(origin)
  const revisited=[...w.values()].find(r=>r.key===center.key)
  assert.deepEqual(revisited,{...center,state:{editRevision:7}})
  w.dispose();w.dispose();assert.equal(w.count,0);assert.equal(loaded.length,retired.length)
})
test('3D explicit pins use canonical keys, preserve current leases independent of observer and pin order; release only omitted keys',async()=>{
  const loaded=[],retired=[]
  const w=worldStream({dimensions:3,size:8,radius:1,budget:2,lodFor:()=>0,loadSector(key,o){const row={key,seed:o.seed};loaded.push(row);return row},unloadSector(k,row){retired.push(row)}})
  try{
    const at={x:0,y:0,z:0}
    w.update(at,['0,0,0','0,1,0']);await turn()
    assert.deepEqual(keys(w),['0,0,0','0,1,0'])
    w.update(at,['0,1,0','0,0,0']);await turn();assert.equal(loaded.length,2)
    w.update({...at,y:8},['0,0,0','0,1,0','1,1,0']);await turn()
    assert.equal(loaded.length,3);assert.equal(retired.length,0)
    w.update({...at,y:8},['0,1,0','1,1,0']);await turn()
    assert.deepEqual(keys(w),['0,1,0','1,1,0']);assert.deepEqual(retired.map(r=>r.key),['0,0,0'])
    const rev=w.revision
    for(const bad of ['0,0','00,0,0','0,-0,0','0,0,0,0','0,1.5,0','0,0,9007199254740992'])assert.throws(()=>w.update(at,[bad]),/key/)
    assert.throws(()=>w.update(at,['0,0,0','0,0,0']),/keys/)
    assert.throws(()=>w.update({x:0,z:0}),/observer/)
    assert.throws(()=>w.update({...at,y:Infinity}),/observer/)
    assert.throws(()=>w.update(at,Array.from({length:65},(_,i)=>i+',0,0')),/keys/)
    assert.equal(w.revision,rev);assert.deepEqual(keys(w),['0,1,0','1,1,0'])
    for(let i=0;i<16;i++){w.update({...at,y:8});await turn()}
    assert.equal(w.count,27)
  }finally{w.dispose()}
  assert.equal(loaded.length,retired.length)
})
test('3D delayed abort occupies original budget until settled; stale result retired exactly once, no duplicate active lease',async()=>{
  let completeOld,oldSignal,completeNew,newSignal
  const started=[],retired=[]
  const w=worldStream({dimensions:3,size:8,radius:0,budget:1,loadSector(key,o){
    started.push(key)
    if(key==='0,0,0'){oldSignal=o.signal;return new Promise(r=>completeOld=r)}
    newSignal=o.signal;return new Promise(r=>completeNew=r)
  },unloadSector(key,row){retired.push({key,row})}})
  w.update({x:0,y:0,z:0});await turn();assert.deepEqual(started,['0,0,0'])
  w.update({x:0,y:8,z:0});await turn();assert.equal(oldSignal.aborted,true)
  assert.deepEqual(started,['0,0,0']);assert.equal(w.count,0);assert.equal(w.backlog,2)
  completeOld('stale');await turn()
  assert.deepEqual(retired,[{key:'0,0,0',row:'stale'}]);assert.equal(w.count,0)
  w.update({x:0,y:8,z:0});await turn();assert.deepEqual(started,['0,0,0','0,1,0'])
  w.dispose();w.dispose();assert.equal(newSignal.aborted,true)
  completeNew('late-after-dispose');await turn();assert.deepEqual(retired,[{key:'0,0,0',row:'stale'},{key:'0,1,0',row:'late-after-dispose'}])
  assert.equal(w.count,0);assert.equal(w.backlog,0)
})
test('3D LOD replacement retains the old active lease until replacement is ready, validates desired shape before mutation',async()=>{
  let finish,fail=false
  const retired=[],errors=[]
  const w=worldStream({dimensions:3,size:8,radius:1,budget:1,lodFor:(d,r)=>fail?-1:Number(d===r),loadSector(key,o){
    if(o.lod===0)return new Promise(r=>finish=r)
    return {key,lod:o.lod}
  },unloadSector(key,row){retired.push(row)},onError(e){errors.push(e)}})
  try{
    const pins=['0,1,0'];w.update({x:0,y:0,z:0},pins);await turn()
    assert.deepEqual([...w.values()],[{key:'0,1,0',lod:1}])
    const rev=w.revision;fail=true
    assert.throws(()=>w.update({x:0,y:8,z:0},pins),/LOD/);assert.equal(w.revision,rev)
    fail=false;w.update({x:0,y:8,z:0},pins);await turn()
    assert.deepEqual([...w.values()],[{key:'0,1,0',lod:1}]);assert.equal(retired.length,0)
    finish({key:'0,1,0',lod:0});await turn()
    assert.deepEqual([...w.values()],[{key:'0,1,0',lod:0}]);assert.deepEqual(retired,[{key:'0,1,0',lod:1}]);assert.deepEqual(errors,[])
  }finally{w.dispose()}
  assert.equal(retired.length,2)
})
test('3D invalid dimensions/radius/budget deny before allocation, bounded max implicit125 sectors',async()=>{
 const opt={size:1,radius:1,budget:1,loadSector:key=>key}
 for(const d of [1,4,'3'])assert.throws(()=>worldStream({...opt,dimensions:d}))
 assert.throws(()=>worldStream({...opt,dimensions:3,radius:3}))
 assert.throws(()=>worldStream({...opt,dimensions:3,budget:17}))
 const w=worldStream({...opt,dimensions:3,radius:2,budget:16})
 try{
   for(let i=0;i<10;i++){w.update({x:0,y:0,z:0});await turn()}
   assert.equal(w.count,125);assert.equal(w.backlog,0)
 }finally{w.dispose()}
})
test('3D failed load retries only on next host update; no hidden scheduler tick',async()=>{
 let calls=0,errors=0,releases=0
 const w=worldStream({dimensions:3,size:1,radius:0,budget:1,loadSector(key){
   calls++;if(calls===1)throw Error('transient');return {key}
 },onError(){errors++},unloadSector(){releases++}})
 try{
   const at={x:0,y:3,z:0};w.update(at);await turn();await turn()
   assert.equal(calls,1);assert.equal(errors,1);assert.equal(w.count,0);assert.equal(w.backlog,1)
   w.update(at);await turn();assert.equal(calls,2);assert.deepEqual(keys(w),['0,3,0'])
 }finally{w.dispose()}
 assert.equal(releases,1)
})
