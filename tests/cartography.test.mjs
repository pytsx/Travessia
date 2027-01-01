import test from 'node:test'
import assert from 'node:assert/strict'
import { mapProjection,mapMarkers,mapLayerCache } from '../engine/src/cartography.js'
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`)
test('north-up shares exact historical raster, physical bounds and zoom; converts stable rebase coordinates',()=>{
  const p=mapProjection({width:560,height:560,scale:5})
  for(let i=0;i<560;i++){assert.equal(p.sampleX(i),i/5-56);assert.equal(p.sampleZ(i),i/5-56)}
  assert.deepEqual(p.project(-56,-56),{x:0,z:0})
  assert.deepEqual(p.project(56,56),{x:560,z:560})
  assert.equal(p.contains(560,560),true)
  assert.equal(p.contains(561,560),false)
  const before=p.project(2,7)
  p.view({x:0,z:-160,originZ:160})
  assert.deepEqual(p.global(2,-153),{x:2,z:7})
  assert.deepEqual(p.local(2,7),{x:2,z:-153})
  assert.deepEqual(p.project(2,-153),before)
  p.view({scale:10})
  assert.deepEqual(p.project(2,-153),{x:300,z:350})
  assert.deepEqual(p.unproject(300,350),{x:2,z:-153})
  assert.throws(()=>p.view({scale:0}))
})
test('player-up radar uses native yaw and inverse; clipping remains circular, without global teleport',()=>{
  const p=mapProjection({width:320,height:320,playerUp:true,radius:153})
  const out={}
  for(const yaw of [-Math.PI,-1.3,0,1.3,Math.PI]){
    p.view({x:13,z:-29,yaw})
    const point={x:21,z:-19},screen=p.project(point.x,point.z,out)
    assert.equal(screen,out)
    const expected={x:160+8*Math.cos(-yaw)-10*Math.sin(-yaw),z:160+8*Math.sin(-yaw)+10*Math.cos(-yaw)}
    close(out.x,expected.x);close(out.z,expected.z)
    const actual=p.unproject(out.x,out.z)
    close(actual.x,point.x);close(actual.z,point.z)
  }
  assert.equal(p.contains(313,160),true);assert.equal(p.contains(314,160),false)
  assert.equal(p.contains(314,160,1),true)
  assert.throws(()=>p.sampleX(1))
})
test('marker emission is ordered, bounded, scalar and visibility stays host-owned',()=>{
  const markers=Object.freeze([Object.freeze({id:'hidden',x:1,z:2,seen:false}),Object.freeze({id:'one',x:3,z:4,yaw:.2,seen:true}),Object.freeze({id:'two',x:7,z:8,seen:true})])
  const got=[]
  assert.equal(mapMarkers(markers,'objective',(...args)=>got.push(args),{visible:p=>p.seen,budget:1}),1)
  assert.deepEqual(got,[['objective','one',3,4,.2]])
  assert.equal(mapMarkers(markers,'objective',()=>assert.fail(),{budget:0}),0)
  assert.throws(()=>mapMarkers(markers,'objective',()=>{},{budget:-1}))
})
test('static layer cache invalidates by immutable source identity and does not resample hidden map',()=>{
  const cache=mapLayerCache(),field={},next={}
  let misses=0;const make=()=>({samples:++misses})
  const a=cache.get(field,make)
  assert.equal(cache.get(field,make),a)
  assert.equal(cache.get(next,make).samples,2)
  cache.invalidate(field)
  assert.equal(cache.get(field,make).samples,3)
})

test('explicit committed revision changes one static layer; failed preparation preserves prior revision',()=>{
  const cache=mapLayerCache(),field={},other={}
  let misses=0;const make=()=>({build:++misses})
  const a=cache.get(field,make,0),b=cache.get(other,make)
  assert.equal(cache.get(field,make,0),a)
  assert.throws(()=>cache.get(field,()=>{throw Error('raster failure')},1),/raster failure/)
  assert.equal(cache.get(field,make,0),a)
  const next=cache.get(field,make,1)
  assert.notEqual(next,a);assert.equal(cache.get(field,make,1),next)
  assert.equal(cache.get(other,make),b);assert.equal(misses,3)
  cache.invalidate(field);assert.notEqual(cache.get(field,make,1),next)
})
