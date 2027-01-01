import test from 'node:test'
import assert from 'node:assert/strict'
import {terrainGrid} from '../engine/src/terrain.js'
import {territory,livingEnvironment} from '../engine/src/living-environment.js'
import {genesisRecipe} from '../engine/src/world-genesis.js'
const stroke=(kind,points,radius)=>({kind,points,radius,strength:1,softness:.4,erase:false})
const recipe={...territory(234890),biome:'humid',strokes:[stroke('forest',[[0,0]],21),stroke('river',[[-29,-6],[2,-8],[22,-4]],2.5)]}
const grow=(riparianMode,snapshot=null,doc=recipe)=>livingEnvironment({recipe:doc,extent:32,field:terrainGrid(32,128,()=>0),snapshot,...(riparianMode?{riparianMode}:{})})
const live=(x,z,out)=>Object.assign(out,{rain:.35,humidity:.65,temperature:.42})
function near(e,i){
 const {n,width:w,at}=e.map,x=at(i%n),z=at(Math.floor(i/n))
 let gain=0
 for(const [u,v,d] of [[0,0,1],[w,0,.78],[-w,0,.78],[0,w,.78],[0,-w,.78],[2*w,0,.36],[-2*w,0,.36],[0,2*w,.36],[0,-2*w,.36]])
  if(e.river.submerged({x:x+u,z:z+v,y:0},0,1)>.01)gain=Math.max(gain,d)
 return Math.fround(gain)
}
function cycle(e,stage){
 for(let i=0;i<16;i++){
  for(let t=0;t<119;t++)assert.equal(e.step(live),false)
  // Isolate the actual river's admitted stage, not a changed weather input.
  e.river.setStage(stage)
  assert.equal(e.step(live),true)
 }
}
test('real river stage changes local wetness/colonization only where native proximity differs; legacy is unchanged',()=>{
 const lo=grow('stage-v1'),hi=grow('stage-v1'),legacyLo=grow(),legacyHi=grow('legacy')
 assert.deepEqual(lo.points,hi.points);assert.deepEqual(lo.points,legacyLo.points)
 assert.deepEqual(legacyLo.checkpoint(),legacyHi.checkpoint())
 const initial=lo.map.fields.riparian.slice(),N=initial.length
 lo.river.setStage(0);hi.river.setStage(1)
 const changed=Array.from({length:N},(_,i)=>near(lo,i)!==near(hi,i))
 assert(changed.some(Boolean));assert(changed.filter(Boolean).length<N)
 cycle(lo,0);cycle(hi,1);cycle(legacyLo,0);cycle(legacyHi,1)
 assert.deepEqual(legacyLo.checkpoint(),legacyHi.checkpoint())
 assert.deepEqual(lo.map.fields.riparian,initial);assert.deepEqual(hi.map.fields.riparian,initial)
 assert.deepEqual(lo.points,hi.points)
 let wet=0,moss=0,sediment=0
 for(let i=0;i<N;i++){
  const a=lo.map.fields,b=hi.map.fields
  if(changed[i]){
   assert(b.moisture[i]>=a.moisture[i])
   if(b.moisture[i]>a.moisture[i])wet++
   if(b.moss[i]>a.moss[i])moss++
   if(b.sediment[i]>a.sediment[i])sediment++
  }else for(const channel of ['moisture','cover','moss','sediment'])assert.equal(a[channel][i],b[channel][i])
 }
 assert(wet>0&&moss>0&&sediment>0)
 console.log('stage-climate actual cell witness',JSON.stringify({cells:N,changed:changed.filter(Boolean).length,wet,moss,sediment}))
})
test('versioned stage-aware history and re-open are bit exact regardless of day grouping or parcel boundary',()=>{
 for(const doc of [recipe,{...recipe,genesis:genesisRecipe()}]){
  const a=grow('stage-v1',null,doc),b=grow('stage-v1',null,doc)
  a.advanceDays(8,'dry');b.advanceDays(3,'dry');b.advanceDays(5,'dry')
  assert.deepEqual(a.checkpoint(),b.checkpoint());assert.equal(a.river.lift,b.river.lift)
  a.advanceDays(7,'rain');b.advanceDays(2,'rain');b.advanceDays(1,'rain');b.advanceDays(4,'rain')
  assert.deepEqual(a.checkpoint(),b.checkpoint());assert.equal(a.river.lift,b.river.lift)
  for(let i=0;i<413;i++)assert.equal(a.step(live),b.step(live))
  const saved=a.checkpoint(),reopened=grow('stage-v1',saved,doc)
  assert.deepEqual(reopened.checkpoint(),saved);assert.equal(a.river.lift,reopened.river.lift)
  assert.deepEqual(reopened.points,a.points)
  for(let i=0;i<2077;i++)assert.equal(a.step(live),reopened.step(live))
  assert.deepEqual(a.checkpoint(),reopened.checkpoint());assert.equal(a.river.lift,reopened.river.lift)
  assert.throws(()=>grow('legacy',saved,doc),/incompatível/)
  assert.throws(()=>grow('stage-v1',grow('legacy',null,doc).checkpoint(),doc),/incompatível/)
 }
 assert.throws(()=>grow('future-unknown'),/Invalid riparian ecology mode/)
})
test('invalid physical water observation rejects entire stage-aware parcel and retries without losing clock',()=>{
 const e=grow('stage-v1'),expected=grow('stage-v1')
 for(let i=0;i<119;i++){e.step(live);expected.step(live)}
 const checkpoint=e.checkpoint(),lift=e.river.lift,original=e.river.submerged
 let calls=0
 e.river.submerged=(...args)=>++calls===33?NaN:original(...args)
 assert.throws(()=>e.step(live),/Invalid riparian water sample/)
 e.river.submerged=original
 assert.equal(calls,33);assert.deepEqual(e.checkpoint(),checkpoint);assert.equal(e.river.lift,lift)
 assert.equal(e.step(live),true);assert.equal(expected.step(live),true)
 assert.deepEqual(e.checkpoint(),expected.checkpoint());assert.equal(e.river.lift,expected.river.lift)
})
