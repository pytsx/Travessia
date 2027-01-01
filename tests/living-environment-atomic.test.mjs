import test from 'node:test'
import assert from 'node:assert/strict'
import {terrainGrid} from '../engine/src/terrain.js'
import {territory,livingEnvironment} from '../engine/src/living-environment.js'
import {genesisRecipe} from '../engine/src/world-genesis.js'
import {blank,makeWorld,validate} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
const make=(recipe,snapshot=null)=>livingEnvironment({recipe,extent:32,field:terrainGrid(32,128,()=>0),snapshot})
const stroke=(kind,points,radius)=>({kind,points,radius,strength:1,softness:.4,erase:false})
const recipe={...territory(42),strokes:[stroke('forest',[[0,0]],21),stroke('river',[[-29,-6],[2,-8],[22,-4]],2.5)]}
const valid=(x,z,out)=>Object.assign(out,{rain:.78+.1*Math.sin(x*.1),humidity:.8+.08*Math.cos(z*.2),temperature:.45})
const wait=(e,n,weather=valid)=>{for(let t=0;t<n;t++)e.step(weather)}
test('a partially rejected real ecological parcel preserves field, water, occupants and exact checkpoint; retry preserves order',()=>{
 for(const fault of ['nan','throw','infinity','reentry']){
  const expected=make(recipe),e=make(recipe)
  wait(e,119);wait(expected,119)
  const before=e.checkpoint(),rev=e.revision,lift=e.river.lift,points=structuredClone(e.points)
  let cells=0,attempted=[],seen=[]
  assert.throws(()=>e.step((x,z,out)=>{
   attempted.push([x,z]);const value=valid(x,z,out)
   if(++cells===33){
    if(fault==='throw')throw Error('Climate unavailable')
    if(fault==='reentry')e.step(valid)
    if(fault==='infinity')value.temperature=Infinity
    else value.rain=NaN
   }
   return value
  }),/Invalid living weather sample|Climate unavailable|Living environment update reentry/)
  assert.equal(cells,33)
  assert.deepEqual(e.checkpoint(),before)
  assert.equal(e.revision,rev);assert.equal(e.river.lift,lift);assert.deepEqual(e.points,points)
  const reopened=make(recipe,before)
  assert.deepEqual(reopened.checkpoint(),before);assert.equal(reopened.river.lift,lift)
  assert.equal(expected.step(valid),true)
  assert.equal(e.step((x,z,out)=>{seen.push([x,z]);return valid(x,z,out)}),true)
  assert.equal(seen.length,e.budget.cellsPerSlot);assert.deepEqual(seen.slice(0,33),attempted)
  assert.equal(reopened.step(valid),true)
  assert.deepEqual(e.checkpoint(),expected.checkpoint())
  assert.deepEqual(reopened.checkpoint(),expected.checkpoint())
  assert.equal(e.river.lift,expected.river.lift)
  wait(e,2500);wait(expected,2500);wait(reopened,2500)
  assert.deepEqual(e.checkpoint(),expected.checkpoint());assert.deepEqual(reopened.checkpoint(),expected.checkpoint())
 }
})
test('a rejection after cycle rollover does not consume a slot; legacy and historic checkpoints remain reopenable',()=>{
 const d={...recipe,history:[{days:3,regime:'rain'},{days:2,regime:'dry'}]}
 const e=make(d),expected=make(d)
 wait(e,16*120+119);wait(expected,16*120+119)
 const saved=e.checkpoint()
 let count=0
 assert.throws(()=>e.step((x,z,out)=>{if(++count===64)throw Error('Last cell unavailable');return valid(x,z,out)}),/Last cell unavailable/)
 assert.equal(count,64);assert.deepEqual(e.checkpoint(),saved)
 assert.equal(e.step(valid),true);assert.equal(expected.step(valid),true)
 assert.deepEqual(e.checkpoint(),expected.checkpoint())
 assert.deepEqual(make(d,e.checkpoint()).checkpoint(),e.checkpoint())
})
test('Studio actual Gênese host retries failed local weather without changing mature terrain, vegetation or river state',()=>{
 const doc=validate({...blank(),relief:'hills',amplitude:1.85,
   environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},
   ecology:{...territory(42),biome:'humid',genesis:genesisRecipe(),strokes:[
    stroke('forest',[[-21,4],[-16,-20],[14,-18],[21,-6]],13),
    stroke('river',[[-30,-4],[-13,-2],[0,-6],[8,-4],[20,6],[31,8]],3)]}})
 const {field,climate}=makeWorld(doc),e=field.ecology
 const heights=field.heights.slice(),genesis=field.genesis.grid,points=structuredClone(e.points)
 wait(e,119,climate.sampleAt)
 const before=e.checkpoint(),lift=e.river.lift
 let count=0
 assert.throws(()=>e.step((x,z,out)=>{if(++count===33)throw Error('Local climate unavailable');return climate.sampleAt(x,z,out)}),/Local climate unavailable/)
 assert.deepEqual(e.checkpoint(),before);assert.equal(e.river.lift,lift)
 assert.deepEqual(field.heights,heights);assert.equal(field.genesis.grid,genesis);assert.deepEqual(e.points,points)
 const restored=makeWorld(doc,before),again=restored.field.ecology
 assert.equal(e.step(climate.sampleAt),true);assert.equal(again.step(restored.climate.sampleAt),true)
 assert.deepEqual(e.checkpoint(),again.checkpoint())
})
