import test from 'node:test'
import assert from 'node:assert/strict'
import {terrainGrid,finishSteps,checkpointChecksum} from '@travessia/engine'
import {genesisRecipe,genesisSteps,generateGenesis,regionalGenesis,genesisCheckpoint,formTerrainSteps} from '@travessia/engine/world-genesis'
const seed=234890,recipe={...genesisRecipe(),age:630},heightAt=(x,z)=>.45*x+.25*z+.2*Math.sin(x*.5),protectedAt=(x,z)=>Math.hypot(x,z)<3.6
const options={seed,recipe,heightAt,protectedAt,waterAt:(x,z)=>Math.abs(z-6)<.6?1:0,cells:16,step:1.5,x0:-24,z0:-24}
const data=f=>f.coverLedger.maximumUnknownDepthM
const record=(f)=>genesisCheckpoint(f,'cover-study/1/234890/630')
const raw=f=>new Uint8Array(f.buffer)
test('the optional upper bound observes native erosion then redeposition, without altering any native history byte',()=>{
 const a=[...genesisSteps(options)],b=[...genesisSteps({...options,coverLedger:true})]
 assert.equal(a.length,b.length);assert.equal(Object.hasOwn(a.at(-1),'coverLedger'),false)
 let measuredReduction=0,maxError=0
 for(let t=0;t<a.length;t++){
  const p=a[t],q=b[t],cover=data(q)
  assert.deepEqual([q.stage,q.year,q.age],[p.stage,p.year,p.age]);assert.deepEqual(q.grid,p.grid)
  assert.equal(Object.keys(q.grid).length,Object.keys(a[0].grid).length)
  assert(cover instanceof Float64Array&&cover.every(v=>Number.isFinite(v)&&v>=0));assert.equal(q.coverLedger.version,1)
  if(!t){assert(cover.every(v=>v===0));continue}
  const prev=b[t-1],before=data(prev)
  for(let i=0;i<cover.length;i++){
   const erosion=q.grid.wear[i]-prev.grid.wear[i],deposition=q.grid.sediment[i]-prev.grid.sediment[i]
   // Public wear/settled arrays have cumulative Float32 rounding; this
   // independently reconstructs the recurrence from the native frames.
   const expected=Math.max(0,before[i]-erosion)+deposition
   const bound=8*2**-23*Math.max(q.grid.wear[i],q.grid.sediment[i],Number.MIN_VALUE)
   maxError=Math.max(maxError,Math.abs(cover[i]-expected))
   assert(Math.abs(cover[i]-expected)<=bound)
   assert(cover[i]<=q.grid.sediment[i]+bound)
   if(t===a.length-1&&cover[i]+bound<q.grid.sediment[i])measuredReduction++
  }
 }
 assert(measuredReduction>100)
 assert.deepEqual(b.at(-1).grid,generateGenesis(options).grid)
 assert.deepEqual(data(b.at(-1)),data(generateGenesis({...options,coverLedger:true})))
 const disabled={...options,recipe:{...recipe,erosion:0},coverLedger:true}
 assert(data(generateGenesis(disabled)).every(v=>v===0))
 assert(data(generateGenesis({...disabled,recipe:{...recipe,age:0}})).every(v=>v===0))
 assert.throws(()=>generateGenesis({...options,coverLedger:1}),/cover ledger option/)
 console.log('native cover versus cumulative samples',JSON.stringify({measuredReduction,maxError}))
})
test('independent halo, protected sites and bounded regional eviction preserve exact cover values',()=>{
 const area={...options,coverLedger:true},full=generateGenesis({...area,cells:32})
 for(const di of [0,16])for(const dj of [0,16]){
  const tile=generateGenesis({...area,x0:area.x0+area.step*di,z0:area.z0+area.step*dj})
  for(let j=0;j<=16;j++){
   const k=(j+dj)*33+di
   assert.deepEqual(data(tile).slice(j*17,j*17+17),data(full).slice(k,k+17))
   for(const name of Object.keys(tile.grid))assert.deepEqual(tile.grid[name].slice(j*17,j*17+17),full.grid[name].slice(k,k+17))
  }
 }
 const region=regionalGenesis(area,{capacity:2}),initial=finishSteps(region.prepareAt(0,0,{resume:true})),point=region.sampleUnknownCoverAt(8,-6)
 for(let j=-7;j<=7;j++)for(let i=-7;i<=7;i++)if(protectedAt(i*.5,j*.5))assert.equal(initial.sampleUnknownCoverAt(i*.5,j*.5),0)
 assert.throws(()=>initial.sampleUnknownCoverAt(1e8,0),/Outside known/)
 assert.throws(()=>initial.sampleUnknownCoverAt(NaN,0),/Outside known/)
 region.sampleUnknownCoverAt(50,50);region.sampleUnknownCoverAt(-50,-50)
 assert.equal(region.resident,2);assert.equal(region.sampleUnknownCoverAt(8,-6),point)
 const evicted=finishSteps(region.prepareAt(0,0,{resume:true}));assert.notEqual(evicted,initial);assert.deepEqual(data(evicted),data(initial))
 assert.equal(Object.hasOwn(regionalGenesis(options),'sampleUnknownCoverAt'),false)
})
test('native terrain/checkpoint opt-in, OFF legacy and marked cold history preserve their explicit authority',()=>{
 const make=()=>Object.assign(terrainGrid(16,32,heightAt),{seed}),base={seed,recipe,identity:'cover-study/1/234890/630',protectedAt,waterAt:options.waterAt}
 const off=make(),on=make();finishSteps(formTerrainSteps(off,base));finishSteps(formTerrainSteps(on,{...base,coverLedger:true}))
 assert.deepEqual(off.heights,on.heights);assert.deepEqual(off.genesis.grid,on.genesis.grid)
 const old=record(off.genesis),marked=record(on.genesis)
 assert.deepEqual(Object.keys(old),['identity','age','cells','grid','checks'])
 assert.deepEqual(old.checks,marked.checks);assert.deepEqual(old.grid,marked.grid)
 assert.equal(marked.coverLedger.check,checkpointChecksum(raw(data(on.genesis))))
 const reopen=(checkpoint,enabled)=>{const f=make();finishSteps(formTerrainSteps(f,{...base,checkpoint:structuredClone(checkpoint),coverLedger:enabled}));return f}
 const legacy=reopen(old,false),cold=reopen(marked,true)
 assert.equal(legacy.genesis.restored,true);assert.deepEqual(record(legacy.genesis),old);assert.deepEqual(legacy.heights,off.heights)
 assert.equal(cold.genesis.restored,true);assert.deepEqual(record(cold.genesis),marked);assert.deepEqual(cold.heights,on.heights)
 assert.equal(reopen(old,true).genesis.restored,undefined);assert.equal(reopen(marked,false).genesis.restored,undefined)
 const bad=structuredClone(marked);bad.coverLedger.maximumUnknownDepthM[0]+=1
 const repaired=reopen(bad,true);assert.equal(repaired.genesis.restored,undefined);assert.deepEqual(record(repaired.genesis),marked)
 const malformed=structuredClone(marked);malformed.coverLedger.maximumUnknownDepthM[0]=-1;malformed.coverLedger.check=checkpointChecksum(raw(malformed.coverLedger.maximumUnknownDepthM))
 assert.equal(reopen(malformed,true).genesis.restored,undefined)
 const foreign=structuredClone(marked);foreign.coverLedger.version=2;assert.equal(reopen(foreign,true).genesis.restored,undefined)
 assert.equal(marked.coverLedger.maximumUnknownDepthM[0],data(on.genesis)[0])
 const invalid=make(),before=invalid.heights.slice();assert.throws(()=>finishSteps(formTerrainSteps(invalid,{...base,coverLedger:'yes'})),/cover ledger option/)
 assert.deepEqual(invalid.heights,before);assert.equal(invalid.genesis,undefined)
})
