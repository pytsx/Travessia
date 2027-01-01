import test from 'node:test'
import assert from 'node:assert/strict'
import {finishSteps,checkpointJSON,checkpointChecksum} from '@travessia/engine'
import {regionalGenesis} from '@travessia/engine/world-genesis'
import {landscape,water} from '../games/veredas/src/land.js'
import {veredasGenesis} from '../games/veredas/src/genesis.js'
import {performance} from 'node:perf_hooks'
const seed=4172,key='regional-v1',width=96
const hashes=frame=>Object.fromEntries(Object.entries(frame.grid).map(([channel,data])=>[channel,checkpointChecksum(new Uint8Array(data.buffer,data.byteOffset,data.byteLength))]))
const sampleResourceWorld=land=>({resources:[[0,0],[-1,-1],[1,0],[7,0],[8,0]].map(([x,z])=>land.entities(x,z)),terrain:[[0,0],[2.25,3.75],[-.75,-6],[47.25,0],[48,0],[48.75,0]].map(([x,z])=>[land.heightAt(x,z),land.materialAt(x,z),land.history.sampleAt(x,z)])})
test('real Veredas Gênese active terrain and resource owner survives background warm of six other native regions within the actual six-tile quota',()=>{
 const land=landscape(seed,key,true),history=land.history,initial=finishSteps(history.prepareAt(0,0,{resume:true})),before=sampleResourceWorld(land),original=hashes(initial)
 const activeSample=history.sampleAt(0,0),warmStart=performance.now()
 // Native host uses warm(observer.x,observer.z,27); repeated sampling of
 // an active tile is actual height/resource authority, not a synthetic cache.
 for(let i=2;i<=7;i++)for(let j=0;j<600;j++){
  history.warm(width*i,0,27)
  assert.deepEqual(history.sampleAt(0,0),activeSample)
  assert(history.resident<=6)
 }
 const start=performance.now(),current=finishSteps(history.prepareAt(0,0,{resume:true})),reopenMs=performance.now()-start
 assert.equal(history.resident,6);assert.equal(current,initial,'active frame must not be evicted/rebuilt while still sampled')
 assert.deepEqual(hashes(current),original)
 assert.deepEqual(sampleResourceWorld(land),before)
 const cold=landscape(seed,key,true);assert.equal(checkpointJSON(sampleResourceWorld(cold)),checkpointJSON(before))
 const bytes=Object.values(current.grid).reduce((n,a)=>n+a.byteLength,0)
 console.log('actual Veredas native cache',JSON.stringify({resident:history.resident,channels:Object.keys(current.grid).length,bytes,reopenMs,warmMs:start-warmStart,sameFrame:true}))
})

test('true eviction releases last reference and first new sample reconstructs exactly once; same tile hot samples and repeated prepare do not generate',()=>{
 const land=landscape(seed,key,false),actual=land.climatology
 let reads=0
 const history=regionalGenesis({seed,climate:actual,heightAt:(x,z)=>{reads++;return land.heightAt(x,z)},recipe:veredasGenesis,cells:64,step:1.5,
  protectedAt:(x,z)=>Math.hypot(x-3,z-3)<7,waterAt:(x,z)=>land.margin(x,z)<1&&land.heightAt(x,z)<water?1:0},{capacity:2})
 const original=finishSteps(history.prepareAt(0,0,{resume:true})),a=history.sampleAt(0,0),base=reads,hash=hashes(original)
 for(let i=0;i<2000;i++)history.sampleAt((i%19)*.75,(i%17)*.75)
 assert.equal(reads,base,'hot sampling does not rebuild');assert.equal(finishSteps(history.prepareAt(0,0,{resume:true})),original);assert.equal(reads,base)
 finishSteps(history.prepareAt(width,0,{resume:true}));finishSteps(history.prepareAt(2*width,0,{resume:true}));assert.equal(history.resident,2)
 const before=reads,start=performance.now(),reconstructed=history.sampleAt(0,0),elapsed=performance.now()-start
 assert(reads>before,'evicted last must rebuild via the bounded cache, never use a detached old frame')
 const after=reads,current=finishSteps(history.prepareAt(0,0,{resume:true}));assert.equal(reads,after,'new sample and explicit prepare share one native frame');assert.notEqual(current,original)
 assert.equal(history.resident,2);assert.deepEqual(reconstructed,a);assert.deepEqual(hashes(current),hash)
 console.log('native true eviction',JSON.stringify({reads:after-before,rebuildMs:elapsed,channels:Object.keys(hash).length}))
})
