import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {bindAdventure} from '../../../tools/adventure-node.mjs'
import {adventureCodec} from '../../../studio/workspace/adventure-document.js'
import {checkpointJSON,fixedStep} from '@travessia/engine'

// Actual published content binding, not a substitute Game or weather sampler.
// The only authored changes are legal Studio weather choices for two regions.
const source=JSON.parse(readFileSync(new URL('../projects/Divina-Comedia.json',import.meta.url),'utf8'))
const authored=structuredClone(source);authored.regions[0].weather='rain';authored.regions[1].weather='fog'
const project=adventureCodec(source).load(authored),dir=mkdtempSync(join(tmpdir(),'divina-authored-weather-')),file=join(dir,'project.json')
writeFileSync(file,JSON.stringify(project));bindAdventure(file);rmSync(dir,{recursive:true,force:true})
const {production}=await import('../src/adventure-content.js')
const {Game}=await import('../src/jogo.js'),{fresh}=await import('../src/memoria.js')
const make=(name='Authored weather',free=false)=>new Game({...fresh(name,free),origin:'fire'})
const dispose=g=>{g?.disposeForestVisit();g?.disposeMotion()}
function advance(game,local,absolute=game.weatherEpoch+local){game.time=local;game.climate.update(local,0,43,absolute);game.materialState?.step()}
function saveStorm(name,atZero=false){
 const g=make(name);g.mode='play';assert.equal(g.climate.state.mode,'rain')
 if(!atZero)advance(g,3)
 assert.equal(g.climate.next(),'storm') // actual KeyG dispatch calls this method
 if(!atZero)advance(g,6)
 g.save();return g
}

test('actual authored rain project retains the saved manually selected storm, native phase and regional material observations after reopen',()=>{
 const live=saveStorm('Author selected rain then G');let restored,control
 try{
  assert.equal(production.regions[0].weather,'rain');const saved=structuredClone(live.data),before=live.climate.checkpoint(),material=live.materialState.checkpoint()
  assert.equal(saved.weatherFieldCheckpoint.value.base.mode,'storm');assert.equal(saved.weatherFieldTime,6)
  restored=new Game(saved);restored.mode='play';assert.equal(restored.climate.state.mode,'storm')
  assert.equal(checkpointJSON(restored.climate.checkpoint()),checkpointJSON(before));assert.deepEqual(restored.materialState.checkpoint(),material)
  // Auto has always retained a valid checkpoint. An otherwise identical
  // production re-open provides the existing native roundoff/control path.
  const region=production.regions[0],authoredMode=region.weather;region.weather='auto'
  try{control=new Game(structuredClone(live.data));control.mode='play'}finally{region.weather=authoredMode}
  let windRoundoff=0
  for(let i=1;i<=180;i++){
   const t=i*fixedStep,absolute=6+t
   advance(live,absolute,absolute);advance(restored,t,absolute);advance(control,t,absolute)
   assert.deepEqual(restored.climate.checkpoint(),control.climate.checkpoint())
   const {windTravelX:x,windTravelZ:z,...phase}=restored.climate.checkpoint(),{windTravelX:cx,windTravelZ:cz,...livePhase}=live.climate.checkpoint()
   assert.deepEqual(phase,livePhase);windRoundoff=Math.max(windRoundoff,Math.abs(x-cx),Math.abs(z-cz))
   for(const [x,z] of [[0,43],[5,5],[-5,-45]])assert.deepEqual(restored.climate.sampleAt(x,z),live.climate.sampleAt(x,z))
   assert.deepEqual(restored.materialState.checkpoint(),live.materialState.checkpoint());assert.deepEqual(restored.materialState.checkpoint(),control.materialState.checkpoint())
  }
  assert.equal(restored.climate.state.rain,1);assert.equal(restored.climate.state.storm,1)
  restored.save();assert.deepEqual(restored.data.weatherFieldCheckpoint.value,control.climate.checkpoint())
  console.log('Native authored weather resume',JSON.stringify({ticks:180,windIntegralRoundoff:windRoundoff,controlExact:true,materialExact:true}))
 }finally{dispose(control);dispose(restored);dispose(live)}
})

test('valid zero-time manual transition and already-selected authored mode retain exact native checkpoint rather than starting a new transition',()=>{
 const zero=saveStorm('Initial G transition',true);let restored,cycle,reopened
 try{
  assert.equal(zero.data.weatherFieldTime,0);assert.equal(zero.climate.checkpoint().base.time,0)
  restored=new Game(structuredClone(zero.data));assert.deepEqual(restored.climate.checkpoint(),zero.climate.checkpoint())
  cycle=make('Authored active mode transition');cycle.mode='play';advance(cycle,3)
  for(const mode of ['storm','fog','clear','auto','rain'])assert.equal(cycle.climate.next(),mode)
  advance(cycle,4.1);cycle.save();assert.equal(cycle.climate.state.mode,'rain')
  reopened=new Game(structuredClone(cycle.data));assert.deepEqual(reopened.climate.checkpoint(),cycle.climate.checkpoint())
 }finally{dispose(reopened);dispose(cycle);dispose(restored);dispose(zero)}
})

test('missing, foreign, malformed or incompatible absolute weather receipts still initialize the authored weather; auto and free unchanged',()=>{
 const live=saveStorm('Weather owner negative cases');const saved=structuredClone(live.data)
 try{
  for(const mutate of [d=>delete d.weatherFieldCheckpoint,d=>d.weatherFieldCheckpoint.chapter=1,d=>d.weatherFieldCheckpoint.seed++,d=>d.weatherFieldCheckpoint.value.windTravelX=null,d=>d.weatherFieldCheckpoint.value.base.source=[.58,.24,null],d=>delete d.weatherFieldTime,d=>d.weatherFieldTime=-1,d=>d.weatherFieldTime=1]){
   const bad=structuredClone(saved);mutate(bad);const g=new Game(bad)
   try{assert.equal(g.climate.state.mode,'rain')}finally{dispose(g)}
  }
  const free=new Game({...structuredClone(saved),free:true})
  try{assert.equal(free.climate.state.spatial,undefined);assert.equal(free.climate.state.mode,'rain')}finally{dispose(free)}
  const region=production.regions[0],prior=region.weather;region.weather='auto'
  let natural,reopened
  try{natural=make('Auto default unchanged');natural.mode='play';assert.equal(natural.climate.state.mode,'auto');advance(natural,3);natural.climate.next();advance(natural,6);natural.save();reopened=new Game(structuredClone(natural.data));assert.deepEqual(reopened.climate.checkpoint(),natural.climate.checkpoint())}
  finally{dispose(reopened);dispose(natural);region.weather=prior}
 }finally{dispose(live)}
})

test('actual authored bridge destination retains its own saved weather instead of reapplying the configured fog',async()=>{
 const {completedCampaignFixture}=await import('./campaign-link-fixtures.mjs')
 const {prepareCampaignLink,readCampaignLink,captureCampaignPlayer,recordCampaignDestinationWeather}=await import('../src/campaign-bridge-state.js')
 const g=new Game(completedCampaignFixture(0));let next,restored,restoredNext
 try{
  g.mode='play';advance(g,30);const plan=prepareCampaignLink(g);next=plan.next
  assert.equal(g.climate.state.mode,'rain');assert.equal(next.climate.state.mode,'fog')
  next.climate.update(0,0,160,30)
  const chosen=g.climate.next();assert.equal(chosen,'storm');next.climate.set(chosen);g.climate.advance();next.climate.advance()
  advance(g,60);next.climate.update(30,0,160,60)
  const source=g.climate.checkpoint(),destination=next.climate.checkpoint(),checkpoint={id:plan.link.id,version:1,seeds:[g.seed,next.seed],checkpoint:'cleared',defeated:plan.link.encounter.map(e=>e.id)}
  g.data.connection=checkpoint;g.connection={active:true,recordCheckpoint(){checkpoint.player=captureCampaignPlayer(g);recordCampaignDestinationWeather(g,next,checkpoint,plan.link)}}
  g.save();assert.deepEqual(readCampaignLink(g.data).destinationWeather.value,destination)
  restored=new Game(structuredClone(g.data));restoredNext=prepareCampaignLink(restored).next
  assert.deepEqual(restored.climate.checkpoint(),source);assert.deepEqual(restoredNext.climate.checkpoint(),destination)
  assert.equal(restoredNext.climate.fieldTime,60);assert.equal(restoredNext.climate.state.mode,'storm')
 }finally{dispose(restoredNext);dispose(restored);dispose(next);dispose(g)}
})
