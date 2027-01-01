import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {waterSurface} from '../engine/src/water.js'
import {atmosphereDome} from '../engine/src/graphics.js'

function fixture({follow=false,frozen=false}={}){
 const scene=new T.Scene(),clouds=new T.Data3DTexture(),ripples=new T.Texture()
 const sky=atmosphereDome(scene,{clouds,starDir:[0,1,0]})
 const geometry=new T.PlaneGeometry(4,4).rotateX(-Math.PI/2)
 geometry.setAttribute('depth',new T.Float32BufferAttribute([1,1,1,1],1))
 const surface=waterSurface(scene,{geometry,sky:sky.uniforms,ripples,plane:null,follow,frozen})
 const u=surface.mesh.material.uniforms
 const snapshot=()=>({clock:u.clock.value,count:u.count.value,bounds:u.pulseBounds.value.toArray(),
   offset:u.offsetXZ.value.toArray(),wake:u.wake.value.toArray(),motion:u.motion.value.toArray(),
   impulses:u.impulses.value.map(v=>v.toArray()),density:u.density.value})
 return {surface,u,snapshot,dispose(){surface.dispose();sky.dispose();clouds.dispose();ripples.dispose()}}
}
const wake={x:1,z:2,strength:.5,dx:1,dz:0}
test('native wake/contact admission rejects malformed Float32 observations before any uniform or pulse history changes; retry is identical',()=>{
 const a=fixture({follow:true}),b=fixture({follow:true})
 try{
  for(const f of [a,b])f.surface.update(0,wake)
  const before=a.snapshot()
  const sparse=[{x:1,z:1,strength:.5},,{x:2,z:2,strength:.4}]
  const afterValidThenThrow=function*(){yield {x:3,z:3,strength:.4};throw Error('producer failed')}
  const invalid=[
   [NaN,wake],[Infinity,wake],[1e40,wake],
   [.2,{...wake,x:Infinity}],[.2,{...wake,z:1e40}],[.2,{...wake,x:undefined}],
   [.2,{...wake,strength:NaN}],[.2,{...wake,dx:Infinity}],[.2,{...wake,dz:1e40}],
   [.2,wake,[{x:5,z:6,strength:.3},{x:NaN,z:3,strength:.8}]],
   [.2,wake,[{x:1e40,z:0,strength:.8}]],
   [.2,wake,[{x:0,z:Infinity,strength:.8}]],
   [.2,wake,[{x:0,z:0,strength:Infinity}]],
   [.2,wake,sparse],[.2,wake,null],[.2,wake,afterValidThenThrow()]
  ]
  for(const args of invalid){assert.throws(()=>a.surface.update(...args));assert.deepEqual(a.snapshot(),before)}
  const retry=[.2,wake,[{x:5,z:6,strength:.3},{x:-3,z:2,strength:.8}]]
  a.surface.update(...retry);b.surface.update(...retry);assert.deepEqual(a.snapshot(),b.snapshot())
  for(const f of [a,b])f.surface.update(.4,{...wake,x:-4})
  assert.deepEqual(a.snapshot(),b.snapshot())
  assert.ok(a.snapshot().bounds.every(Number.isFinite))
  assert.ok(a.snapshot().impulses.flat().every(Number.isFinite))
 }finally{a.dispose();b.dispose()}
})
test('bounded FIFO, optional fields, non-emission frames, rewind and ice retain their existing native semantics',()=>{
 const a=fixture(),frozen=fixture({frozen:true})
 try{
  a.surface.update(0,{})
  assert.equal(a.u.count.value,0)
  assert.deepEqual(a.u.wake.value.toArray(),[0,0,0])
  // These ports are unused between emissions: do not consume a producer
  // prematurely or change the presentation clock cadence.
  a.surface.update(.05,null,null)
  assert.equal(a.u.clock.value,.05)
  const contacts=Array.from({length:25},(_,i)=>({x:i,z:-i,strength:i+1}))
  a.surface.update(.2,{x:33,z:44,strength:.4},new Set(contacts))
  assert.equal(a.u.count.value,16)
  assert.deepEqual(a.u.impulses.value.slice(0,15).map(v=>v.toArray()),contacts.slice(-15).map(c=>[c.x,c.z,0,1.5]))
  assert.deepEqual(a.u.impulses.value[15].toArray(),[33,44,0,.4])
  a.surface.update(.25,null,[{x:NaN,z:Infinity,strength:1}])
  assert.equal(a.u.count.value,16)
  a.surface.update(2)
  assert.equal(a.u.count.value,0)
  a.surface.update(.1,null,[{strength:0},{},{x:2,z:3,strength:.6}])
  assert.equal(a.u.count.value,1)
  assert.deepEqual(a.u.impulses.value[0].toArray(),[2,3,0,.6])
  frozen.surface.update(2,{strength:.5},[null,{x:NaN,z:0,strength:1}])
  assert.equal(frozen.u.clock.value,0);assert.equal(frozen.u.count.value,0)
  assert.deepEqual(frozen.u.wake.value.toArray(),[0,0,0])
  frozen.surface.update(1,null,null)
  assert.equal(frozen.u.count.value,0)
 }finally{a.dispose();frozen.dispose()}
})
