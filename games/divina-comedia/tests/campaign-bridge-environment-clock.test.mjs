import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from '@travessia/engine/three'
import {Game} from '../src/jogo.js'
import {prepareCampaignLink} from '../src/campaign-bridge-state.js'
import {persistPreparedMaterialRegion} from '../src/campaign-material-state.js'
import {completedCampaignFixture} from './campaign-link-fixtures.mjs'

// Source-bound CPU witness of the exact production bridge climate facade.
// The real browser runner separately proves the active connection lifecycle.
// These native Game owners, their fields and their save path are not mocks.
function nativeBridgeClimate(g,next,link,shift){
 const source=readFileSync(new URL('../src/campaign-bridge.js',import.meta.url),'utf8')
 const start=source.indexOf('  const sourceClimate=g.climate,arrivalClimate=next.climate')
 const end=source.indexOf('  // Object identity namespaces',start)
 assert.ok(start>=0&&end>start,'production bridge climate scope changed; update the exact witness, do not substitute a facade')
 const prepare=new Function('g','next','link','shift','T',
  'let origin=0;\n'+source.slice(start,end)+'\nbridgeStart=g.time-g.arrival;return bridgeClimate;')
 return prepare(g,next,link,shift,T)
}
test('native bridge source weather facade preserves retained material wetness at the Game.save boundary',async()=>{
 const g=new Game({...completedCampaignFixture(0),seeds:{0:1024,1:1025}})
 let next,reopened,destination
 try{
  await g.prepareMotion();g.mode='play';g.climate.set('storm')
  for(let i=0;i<360;i++)g.tick(1/60,{})
  g.climate.set('clear')
  for(let i=0;i<180;i++)g.tick(1/60,{})
  g.save()
  const before=structuredClone(g.data.levels[0].props.materialWet)
  assert.ok(before.wet>.5)
  const original=g.climate,plan=prepareCampaignLink(g);next=plan.next
  const facade=nativeBridgeClimate(g,next,plan.link,plan.layout.shift)
  facade.update(g.time-g.arrival,g.p.x,g.p.z,g.weatherEpoch+g.time)
  const sourceWet=g.environment.wet,destinationWet=next.environment.wet
  assert.notEqual(sourceWet,destinationWet)
  assert.equal(original.fieldTime,next.climate.fieldTime)
  // The native Game saves with the exact facade installed by bridge begin.
  // The prepared destination uses its separate native owner.
  g.climate=facade
  persistPreparedMaterialRegion(g,next)
  g.save()
  const data=structuredClone(g.data),sourceRecord=data.levels[0].props.materialWet,destRecord=data.levels[1].props.materialWet
  assert.deepEqual(sourceRecord,before)
  assert.equal(facade.fieldTime,original.fieldTime)
  assert.equal(sourceRecord.tick,Math.round(original.fieldTime*60))
  assert.equal(destRecord.tick,Math.round(next.climate.fieldTime*60))
  assert.equal(destRecord.chapter,1);assert.equal(destRecord.seed,1025)
  assert.equal(destRecord.wet,destinationWet)
  reopened=new Game(structuredClone(data))
  destination=prepareCampaignLink(reopened).next
  assert.equal(reopened.environment.wet,sourceWet)
  assert.equal(destination.environment.wet,destinationWet)
  assert.notEqual(reopened.environment,destination.environment)
  assert.deepEqual(reopened.data.levels[0].props.materialWet,before)
  console.log('Native bridge facade wetness',JSON.stringify({fieldTime:facade.fieldTime,source:sourceRecord,destination:destRecord}))
 }finally{for(const a of [g,next,reopened,destination]){a?.disposeMotion();a?.disposeForestVisit()}}
})
