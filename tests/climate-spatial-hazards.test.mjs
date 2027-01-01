import test from 'node:test'
import assert from 'node:assert/strict'
import {environmentalHazards} from '../engine/src/environmental-hazards.js'
import {spatialClimate} from '../engine/src/spatial-climate.js'
import {climate} from '../engine/src/climate.js'
const seed=234890,visitSeed=234892
// Vendaval's existing hazard/profile: same threshold, interval, warning and radius.
const recipe={version:1,id:'vendaval-strike',effect:'electrical-contact',threshold:.62,
 interval:[300,540],warningTicks:72,radius:2.1,maxTargets:1,bounds:{minX:-5.5,maxX:5.5,minZ:10,maxZ:42}}
const field=()=>spatialClimate(climate({seed:visitSeed,automaticSeed:seed,automaticSpanScale:3}),
 {seed,originZ:-520,cell:26,frontProfile:'air-mass-v2',sky:true})
const opts={session:'vendaval',seed:visitSeed,impactAt:p=>({...p,y:0}),contacts:()=>[],apply:()=>true}

test('real Vendaval spatial field gates warning and impact at the strike, independent of observer',()=>{
 function run(observer,local){
  const c=field(),h=environmentalHazards(recipe,opts),trace=[]
  let samples=0,below=0
  for(let tick=1;tick<=300*60;tick++){
   c.update(tick/60,...observer)
   const events=h.advance(tick,local?({x,z})=>{samples++;return c.sampleAt(x,z).storm}:c.state.storm)
   for(const e of events){
    trace.push(e)
    if((e.phase==='warning'||e.phase==='impact')&&c.sampleAt(e.point.x,e.point.z).storm<recipe.threshold)below++
   }
  }
  return {trace,samples,below,checkpoint:h.checkpoint()}
 }
 // Negative control uses the original positional coupling unchanged.
 const legacyA=run([-45,-45],false),legacyB=run([45,45],false)
 assert.ok(legacyA.below>0)
 assert.notDeepEqual(legacyA.trace,legacyB.trace)
 const A=run([-45,-45],true),B=run([45,45],true)
 assert.deepEqual(A,B)
 assert.equal(A.below,0)
 assert.ok(A.trace.some(e=>e.phase==='warning'))
 assert.ok(A.trace.some(e=>e.phase==='impact'))
 assert.ok(A.samples>0&&A.samples<500)
 for(const impact of A.trace.filter(e=>e.phase==='impact')){
  const warning=A.trace.find(e=>e.phase==='warning'&&e.event===impact.event)
  assert.equal(impact.tick-warning.tick,recipe.warningTicks)
  assert.deepEqual(impact.point,warning.point)
 }
})

test('uniform and legacy scalar intensity retain exactly the same schedule; local drying cancels impact',()=>{
 const scalar=environmentalHazards(recipe,opts),uniform=environmentalHazards(recipe,opts)
 let samples=0
 for(let i=1;i<=4000;i++)
  assert.deepEqual(scalar.advance(i,1),uniform.advance(i,p=>{assert.ok(Object.isFrozen(p));samples++;return 1}))
 assert.deepEqual(scalar.checkpoint(),uniform.checkpoint())
 assert.ok(samples<100)
 let applied=0,contacts=0,wet=true
 const options={...opts,contacts:()=>{contacts++;return [{id:'player',distance:0,exposed:true}]},apply:()=>{applied++;return true}}
 const h=environmentalHazards(recipe,options)
 let found
 while(!found)found=h.advance(h.tick+1,()=>wet?1:0).find(e=>e.phase==='warning')
 wet=false
 let events=[]
 for(let i=0;i<recipe.warningTicks;i++)events.push(...h.advance(h.tick+1,()=>wet?1:0))
 assert.equal(events.length,1)
 assert.equal(events[0].phase,'cancelled')
 assert.equal(events[0].reason,'intensity')
 assert.equal(events[0].event,found.event)
 assert.equal(events[0].tick,found.impactTick)
 assert.equal(contacts,0);assert.equal(applied,0)
 assert.equal(h.checkpoint().pending,null)
 const r=environmentalHazards(recipe,{...options,checkpoint:h.checkpoint()})
 assert.deepEqual(r.advance(h.tick+1,()=>1),[])
 assert.equal(applied,0)
})

// A separate real field crosses the threshold in the 72-tick warning window:
// actual local weather, not an artificial on/off input.
test('a real moving storm front withdraws a pending strike before impact',()=>{
 const seed=234896,visitSeed=seed+2
 const c=spatialClimate(climate({seed:visitSeed,automaticSeed:seed,automaticSpanScale:3}),
  {seed,originZ:-520,cell:26,frontProfile:'air-mass-v2',sky:true})
 let probes=0
 const h=environmentalHazards(recipe,{...opts,seed:visitSeed,contacts:()=>{probes++;return []}})
 let warning,warningWeather,withdrawn,withdrawnWeather,before
 for(let tick=1;tick<=15517;tick++){
  c.update(tick/60,-45,-45)
  if(tick===15517)before=probes
  for(const e of h.advance(tick,({x,z})=>c.sampleAt(x,z).storm)){
   if(e.event!==37)continue
   if(e.phase==='warning'){warning=e;warningWeather=c.sampleAt(e.point.x,e.point.z).storm}
   if(e.phase==='cancelled'){withdrawn=e;withdrawnWeather=c.sampleAt(e.point.x,e.point.z).storm}
  }
 }
 assert.ok(warningWeather>=recipe.threshold)
 assert.ok(withdrawnWeather<recipe.threshold)
 assert.equal(withdrawn.reason,'intensity')
 assert.equal(withdrawn.tick,warning.impactTick)
 assert.deepEqual(withdrawn.point,warning.point)
 assert.equal(probes,before)
 assert.equal(h.checkpoint().pending,null)
})
