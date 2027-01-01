import test from 'node:test'
import assert from 'node:assert/strict'
import {surfaceColonizationAtlas} from '../engine/src/surface-colonization.js'

const solar={directions:[[1,.5,0],[0,1,0],[-1,.5,0]],weights:[.25,.5,.25]}
const canopy=[{x:0,z:0,radius:3,height:5}]
const options={bounds:[-8,-8,8,8],size:16,solar,
 humidity:(x,z)=>.5+.25*Math.sin(x*z),moisture:(x,z,h)=>h*.7}
const fnv=bytes=>{let n=0x811c9dc5;for(const v of bytes)n=Math.imul(n^v,0x01000193);return (n>>>0).toString(16).padStart(8,'0')}
const expected=["1ce2df49","1ce2df49","63870dc5","1ce2df49","0d1e555d","d561e6bd","2da9d9ad","2da9d9ad","facd7f95","2da9d9ad","c8e0accd","807f5bc5","108614dd","108614dd","bfdbfde5","108614dd","3203c725","93fc8f4d","7c8ede9d","7c8ede9d","8bc4d6c5","7c8ede9d","d879aba5","24c3d9cd","710843ad","710843ad","d6e96cc5","710843ad","a681983d","7e16bdf5","e1c631fd","e1c631fd","39ce01e9","e1c631fd","1075e20d","3c93a1a1","3913284d","3913284d","d40bc3c5","3913284d","c1c85285","1235af5d","1e635d69","1e635d69","f5ff1681","1e635d69","a7e5732d","33167e71"]

test('valid admitted solar and historical habitat retain the reference RGBA bytes including absences, explicit zero and finite clamp',()=>{
 let i=0
 for(const size of [16,32,48,64])for(const canopies of [[],canopy])for(const formation of [
  undefined,{sampleAt:()=>undefined},{sampleAt:()=>({moisture:0,shelter:0})},
  {sampleAt:()=>({moisture:null,shelter:undefined})},
  {sampleAt:(x,z)=>({moisture:x*.04+.5,shelter:z*.04+.5})},
  {sampleAt:(x,z)=>({moisture:x>0?1.3:-.2,shelter:1.2})}
 ]){
  const q={...options,size,canopies,formation},atlas=surfaceColonizationAtlas(q)
  assert.equal(fnv(atlas.bytes),expected[i++])
  assert.deepEqual(surfaceColonizationAtlas(q).bytes,atlas.bytes)
 }
 assert.equal(i,48)
})
test('failed formation observation cannot publish a false zero or shade and retry is exact',()=>{
 const q={...options,canopies:canopy},expected=surfaceColonizationAtlas(q)
 for(const key of ['moisture','shelter'])for(const bad of [NaN,Infinity,-Infinity]){
  let failing=true,reads=0
  const formation={sampleAt(x,z){reads++;return failing&&x>0?{[key]:bad}:undefined}}
  assert.throws(()=>surfaceColonizationAtlas({...q,formation}),/Invalid formation habitat sample/)
  assert.ok(reads>0&&reads<256)
  assert.deepEqual(expected.bytes,surfaceColonizationAtlas(q).bytes)
  failing=false;reads=0
  assert.deepEqual(surfaceColonizationAtlas({...q,formation}).bytes,expected.bytes)
  assert.equal(reads,256)
 }
})
test('bad complete or incomplete solar tuples reject before any habitat reads; valid retry unchanged',()=>{
 let reads=0
 const q={...options,canopies:canopy,humidity:(x,z)=>{reads++;return options.humidity(x,z)}}
 const expected=surfaceColonizationAtlas(q)
 for(const invalid of [
  {directions:solar.directions},{...solar,weights:[.25,NaN,.25]},
  {...solar,weights:[.25,Infinity,.25]},{...solar,weights:[.25,,.25]},
  {...solar,weights:[.25,.5]},
  {...solar,directions:solar.directions.slice(0,2)},
  {...solar,directions:[[1,.5,0],[0,Infinity,0],[-1,.5,0]]},
  {...solar,directions:[[1,.5,0],[0,1],[-1,.5,0]]},
  {...solar,directions:[[1,.5,0],,[ -1,.5,0]]}
 ]){
  reads=0
  assert.throws(()=>surfaceColonizationAtlas({...q,solar:invalid}),/Invalid colonization (solar sample|habitat)/)
  assert.equal(reads,0)
  assert.deepEqual(surfaceColonizationAtlas(q).bytes,expected.bytes)
  assert.equal(reads,256)
 }
})
