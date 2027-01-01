import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {prepareCampaignLink} from '../games/divina-comedia/src/campaign-bridge-state.js'
import {campaignMaterialState} from '../games/divina-comedia/src/campaign-material-state.js'
const data=()=>({...fresh('Material atomic'),origin:'fire',seeds:{0:41,1:42}})
const dispose=(...games)=>{for(const g of games){g?.disposeMotion();g?.disposeForestVisit()}}
const pack=(id,tick)=>({version:1,sourceId:'fixture',eventId:id,tick,positionM:[3,2,41],direction:[0,1,0],shape:'sphere',radiusM:.5,durationTicks:0,mode:'thermal',heatJ:600})
function setClock(g,tick){g.time=tick/60;g.climate.update(g.time,g.p.x,g.p.z,g.time)}
function heat(g,region,id){
 const r=g.materialState.thermal.receive(region.receiverId,pack(id,g.materialState.thermal.tick))
 assert.equal(r.status,'committed')
}
function checkpoint(g){return g.materialState.checkpoint()}
function durable(g,t){return campaignMaterialState({...g.data,weatherFieldTime:t/60,regionalMaterialState:checkpoint(g)})}
test('real Divina moisture and thermal quarter commit together on bad wind, bad moisture, and thrown source; save/reopen and retry preserve heat ledger',()=>{
 const a=new Game(data()),b=new Game(data());let reopened
 try{
  for(const g of [a,b]){setClock(g,14);g.materialState.step();heat(g,g.materialRegion,'base')}
  assert.deepEqual(checkpoint(a),checkpoint(b))
  const original=a.climate.sampleAt,crate=a.crate,atCrate=(x,z)=>x===crate.x&&z===crate.z
  const faults=[
   (x,z,row)=>{if(atCrate(x,z))row.wind=NaN;return row},
   (x,z,row)=>{if(!atCrate(x,z))row.humidity=NaN;return row},
   (x,z,row)=>{if(atCrate(x,z))throw Error('thermal callback fault');return row},
   (x,z,row)=>{if(!atCrate(x,z))throw Error('moisture callback fault');return row},
  ]
  for(const [i,fault] of faults.entries()){
   const tick=15*(i+1),before=checkpoint(a),rev=a.materialState.moisture.revision
   setClock(a,tick);setClock(b,tick)
   a.climate.sampleAt=(x,z,out,field)=>fault(x,z,original(x,z,out,field))
   assert.throws(()=>a.materialState.step())
   assert.deepEqual(checkpoint(a),before)
   assert.equal(a.materialState.moisture.revision,rev)
   assert.ok(durable(a,tick))
   if(i===0){
    a.save();reopened=new Game(structuredClone(a.data))
    assert.ok(reopened.materialRegion)
    assert.deepEqual(checkpoint(reopened),before)
   }
   a.climate.sampleAt=original
   const actual=a.materialState.step(),expected=b.materialState.step()
   assert.deepEqual(actual,expected);assert.deepEqual(checkpoint(a),checkpoint(b))
   assert.equal(a.materialState.moisture.tick,tick);assert.equal(a.materialState.thermal.tick,tick)
  }
  assert(a.materialState.thermal.sample(a.materialRegion.receiverId).heatJ<600)
  assert.equal(a.materialState.thermal.stats.receipts,1)
  assert.ok(durable(a,60))
 }finally{dispose(a,b,reopened)}
})
test('real adjacent chapter second receiver failure cannot partially write either store; same local weather samples once and valid absent/clockless-output behavior preserved',()=>{
 const a=new Game(data()),b=new Game(data());let na,nb
 const activate=(g,next)=>{setClock(g,14);next.climate.update(0,next.p.x,next.p.z,14/60);g.materialState.activate([g.materialRegion,next.materialRegion]);g.materialState.step();heat(g,g.materialRegion,'source');heat(g,next.materialRegion,'destination')}
 const tick=(g,next,n)=>{setClock(g,n);next.climate.update((n-14)/60,next.p.x,next.p.z,n/60)}
 try{
  na=prepareCampaignLink(a).next;nb=prepareCampaignLink(b).next
  activate(a,na);activate(b,nb)
  const old=na.climate.sampleAt,crate=na.crate,isCrate=(x,z)=>x===crate.x&&z===crate.z
  const before=checkpoint(a)
  tick(a,na,15);tick(b,nb,15)
  let calls=0
  na.climate.sampleAt=(x,z,out,field)=>{const row=old(x,z,out,field);if(isCrate(x,z)){calls++;row.wind=3}return row}
  assert.throws(()=>a.materialState.step(),/normalized rain\/wind/)
  assert.equal(calls,1);assert.deepEqual(checkpoint(a),before);assert.ok(durable(a,15))
  // Both historical receivers keep their original thermal ownership. An
  // authorized sample callback may return undefined after writing 'out'.
  const control=nb.climate.sampleAt
  na.climate.sampleAt=(x,z,out,field)=>{const row=old(x,z,out,field);if(isCrate(x,z)){calls++;return undefined}return row}
  assert.deepEqual(a.materialState.step(),b.materialState.step());assert.equal(calls,2);assert.deepEqual(checkpoint(a),checkpoint(b))
  // Explicit null denotes absent local weather, so both ports use the
  // existing basic cooling scale rather than invent/multiply humidity.
  tick(a,na,30);tick(b,nb,30)
  na.climate.sampleAt=(x,z,out,field)=>isCrate(x,z)?null:old(x,z,out,field)
  nb.climate.sampleAt=(x,z,out,field)=>isCrate(x,z)?null:control(x,z,out,field)
  assert.deepEqual(a.materialState.step(),b.materialState.step())
  assert.deepEqual(checkpoint(a),checkpoint(b))
  assert.equal(a.materialState.thermal.sample(na.materialRegion.receiverId).coolingScale,1)
 }finally{dispose(a,b,na,nb)}
})
