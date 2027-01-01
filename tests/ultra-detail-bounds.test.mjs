import test from 'node:test'
import assert from 'node:assert/strict'
import {createSurfaceDetailSelector} from '../engine/src/surface-ultra-detail.js'

test('one distance per sort candidate, exact order/limits and no replacement of nearest oracle',()=>{
 const calls=[],hypot=Math.hypot
 // Crowded authored cell. The oracle can return a surface nearer than the
 // nominal center radius suggests; do not prune based on center after sorting.
 const owners=Array.from({length:64},(_,i)=>{
   const x=((i*17)%63)/10-3,z=((i*29)%61)/10-3,id=String(i).padStart(2,'0')
   return {id,x,z,radius:.4,nearest(_p,limit){const distance=i===59?.05:1.25;calls.push([id,limit]);return distance<=limit?distance:null}}
 })
 const observer={x:0,y:1,z:0},eligible=o=>Number(o.id)%7!==0
 // Compute expected order independently before instrumenting the selector.
 const enabled=owners.filter(eligible),sorted=enabled.filter(o=>hypot(o.x,o.z)<=o.radius+4)
 .sort((a,b)=>hypot(a.x,a.z)-hypot(b.x,b.z)||a.id.localeCompare(b.id))
 const expected=[];let best=4
 for(const o of sorted){expected.push([o.id,best]);best=Math.min(best,o.id==='59'?.05:1.25)}
 assert(sorted.some(o=>o.id==='59'))
 const selector=createSurfaceDetailSelector(owners),count={center:0}
 let receipt
 try{
   Math.hypot=(...v)=>{if(v.length===2)count.center++;return hypot(...v)}
   receipt=selector.update(observer,.18,eligible)
 }finally{Math.hypot=hypot}
 assert.deepEqual(calls,expected)
 // Filter first, then one immutable sort key per admitted owner. The sort
 // comparator must not recompute any center distances.
 assert.equal(count.center,enabled.length+sorted.length)
 assert.equal(receipt.id,'59');assert.equal(receipt.distance,.05)
 assert.equal(receipt.weight,1)
})

test('equal centers and distances keep deterministic owner, eligibility, incumbent and fade',()=>{
 const owner=(id,x)=>({id,x,z:0,radius:.5,nearest:p=>Math.max(0,Math.abs(p.x-x)-.5)})
 const s=createSurfaceDetailSelector([owner('z',0),owner('a',0),owner('y',3)])
 const at=(x,dt=.18,eligible)=>s.update({x,y:1,z:0},dt,eligible)
 assert.equal(at(.5).id,'a')
 assert.equal(at(1.55).id,'a')
 let r=at(2.1,.03);assert.equal(r.id,'a');assert.equal(r.pending,'y');assert(r.weight<1)
 for(let i=0;i<24;i++)r=at(2.1,1/60)
 assert.equal(r.id,'y');assert.equal(r.weight,1)
 for(let i=0;i<24;i++)r=at(2.1,1/60,()=>false)
 assert.equal(r.id,null);assert.equal(r.weight,0)
})
