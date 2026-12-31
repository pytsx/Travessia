import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {prepareCampaignLink,adoptCampaignLink} from '../src/campaign-bridge-state.js'
import {completedCampaignFixture} from './campaign-link-fixtures.mjs'

const margin={x:-45.6,z:13.968264867522338}
function surface(field,chapter,p,clock,climate){
  if(field.bridge(p.x,p.z))return 'stone'
  if(chapter===3)return 'ice'
  if(field.submerged(p,clock,climate.state.swell)>.02)return 'water'
  return field.surfaceMaterialAt?.(p.x,p.z)??([0,4,5].includes(chapter)?'soil':'stone')
}
function contact(g,env,field,chapter,p){
  // Same native footfall height and the exact environment receiver consumed
  // by Game.tick and its audio/VFX port.
  const at={...p,y:field.height(p.x,p.z)+field.submerged(p,g.time,g.climate.state.swell)}
  const material=env.react({type:'step',at})
  const expected=surface(field,chapter,p,g.time,g.climate)
  assert.equal(material,expected==='soil'&&env.moistureAt(p)>.55?'mud':expected)
  const mark=env.effects.findLast(e=>e.x===at.x&&e.y===at.y&&e.z===at.z&&e.material===material)
  assert.ok(mark);assert.equal(mark.type,material==='water'?'splash':'print')
  return material
}
function adopt(g,prepared,elapsed){
 const next=prepared.next,arrivalClimate=next.climate
 adoptCampaignLink(g,next,prepared.link)
 if(g.materialRegion&&next.materialRegion){
  g.materialRegion=next.materialRegion;g.materialState.activate([g.materialRegion]);g.materialState.visit()
 }
 g.climate={...arrivalClimate,get fieldTime(){return arrivalClimate.fieldTime},update:(t,x,z,worldTime,sampleField,zOffset)=>arrivalClimate.update(t+elapsed,x,z,worldTime,sampleField,zOffset)}
 g.field=prepared.layout.destination;g.obstacles=next.obstacles
}
function dispose(...games){for(const g of games){g?.disposeMotion();g?.disposeForestVisit()}}

test('actual Aqueronte shoreline: staged and adopted environment uses live water/field authority, not the prepared zero clock',()=>{
 const g=new Game(completedCampaignFixture(0));g.mode='play';g.time=180;g.climate.update(180,g.p.x,g.p.z,180)
 const prepared=prepareCampaignLink(g),next=prepared.next,env=next.environment,sourceEnv=g.environment,arrivalClimate=next.climate
 let reopened
 try{
  // Preserve the destination's independent authored climate and the
  // source/destination local fields while the bridge collision proxy is live.
  arrivalClimate.update(40,next.p.x,next.p.z,g.weatherEpoch+g.time)
  g.climate=arrivalClimate
  const field=prepared.layout.destination,source=prepared.layout.source,swell=g.climate.state.swell
  const oldDepth=field.submerged(margin,next.time,swell),liveDepth=field.submerged(margin,g.time,swell)
  assert.ok(oldDepth<.02&&liveDepth>.02,{oldDepth,liveDepth})
  assert.equal(env.sampleSurface(margin),'stone','prepared world really uses its own zero clock before live binding')
  const oldSnapshot=env.snapshot(),oldTime=env.time
  // Same rebind executed by the real bridge adapter at begin(), before
  // collision/render rebases. Regional coordinates are NOT ribbon coords.
  next.bindEnvironmentSurface(field,g)
  g.field=prepared.layout.fieldAt(0)
  assert.equal(contact(g,env,field,1,margin),'water')
  const dry={x:margin.x,z:field.river(margin.x)+15},deep={x:margin.x,z:field.river(margin.x)}
  assert.ok(field.submerged(deep,g.time,swell)>.02)
  assert.ok(field.submerged(dry,g.time,swell)<.02)
  assert.notEqual(contact(g,env,field,1,dry),'water')
  assert.equal(contact(g,env,field,1,deep),'water')
  // Source still uses its own local terrain, not the destination field.
  contact(g,sourceEnv,source,0,{x:0,z:30})
  const marks=env.effects,oldCount=marks.length
  adopt(g,prepared,40);g.climate.update(0,g.p.x,g.p.z,g.weatherEpoch+g.time)
  assert.equal(g.environment,env);assert.equal(g.environment.effects,marks);assert.equal(env.effects.length,oldCount)
  assert.deepEqual(env.snapshot(),oldSnapshot);assert.equal(env.time,oldTime)
  assert.equal(contact(g,g.environment,g.field,1,margin),'water')
  assert.equal(next.time,0,'prepared Game remains frozen')
  g.save();reopened=new Game(structuredClone(g.data));reopened.mode='play'
  reopened.time=180;reopened.climate.update(180,reopened.p.x,reopened.p.z,reopened.weatherEpoch+reopened.time)
  // A freshly reopened owner uses its own visit time/field, never the
  // retired prepared Game. Rebind at the actual next outgoing mouth.
  const nextLink=prepareCampaignLink(reopened)
  contact(reopened,reopened.environment,nextLink.layout.source,1,margin)
  contact(reopened,reopened.environment,nextLink.layout.source,1,deep)
  contact(reopened,reopened.environment,nextLink.layout.source,1,dry)
  nextLink.next.disposeForestVisit();nextLink.next.disposeMotion()
  console.log('Aqueronte river boundary native field',JSON.stringify({oldDepth,liveDepth,preparedMaterial:'stone',staged:'water',arrived:'water'}))
 }finally{dispose(g,next,reopened)}
})

test('actual Jardim adoption preserves regional prop receiver and moss roster; checkpoint reopen does not reallocate growth state or lose material',()=>{
 const data=completedCampaignFixture(4);data.levels[4].farewell=true
 const g=new Game(data);g.mode='play';g.time=60;g.climate.update(60,g.p.x,g.p.z,60)
 const prepared=prepareCampaignLink(g),next=prepared.next,env=next.environment,moss=next.mossHabitat
 let reopened,reopenedLink
 try{
  assert.ok(moss&&moss.stats.resident>0)
  assert.ok(next.crate)
  assert.equal(env.react({type:'hit',object:next.crate,amount:.25}),true)
  env.update(.5,.25)
  const props=env.snapshot(),elapsed=env.time,roster=moss.roster,factors=Array.from(moss.field.factors)
  next.bindEnvironmentSurface(next.field,g)
  adopt(g,prepared,20)
  g.climate.update(0,g.p.x,g.p.z,g.weatherEpoch+g.time)
  assert.equal(g.environment,env);assert.equal(g.crate,next.crate)
  assert.deepEqual(g.environment.snapshot(),props);assert.equal(g.environment.time,elapsed)
  assert.equal(g.mossHabitat,moss);assert.equal(moss.roster,roster);assert.deepEqual(Array.from(moss.field.factors),factors)
  assert.equal(g.materialRegion.coordinator,g.materialState)
  const x=g.crate.x,z=g.crate.z
  contact(g,g.environment,g.field,g.i,{x,z})
  g.save();const snapshot=structuredClone(g.data)
  reopened=new Game(snapshot);reopenedLink=prepareCampaignLink(reopened);reopened.prepareMossHabitat()
  assert.deepEqual(reopened.environment.snapshot(),props)
  assert.ok(reopened.mossHabitat);assert.equal(reopened.mossHabitat.roster,roster)
  assert.deepEqual(Array.from(reopened.mossHabitat.field.factors),factors)
  contact(reopened,reopened.environment,reopened.field,reopened.i,{x,z})
 }finally{dispose(g,next,reopened,reopenedLink?.next)}
})
