import test from 'node:test'
import assert from 'node:assert/strict'
import {thermalMaterialProfile,createThermalMaterialState} from '@travessia/engine/thermal-material-state'
import {fixedStep} from '../engine/src/core.js'
const near=(a,b,eps=1e-7)=>assert.ok(Math.abs(a-b)<=eps,JSON.stringify({a,b,eps}))
const recipe={version:1,heatCapacityJPerK:100,coolingHalfLifeSeconds:1,maxRiseK:10,rainCooling:2,windCooling:1}
const heat=(eventId,tick,heatJ=400)=>({version:1,sourceId:'torch',eventId,tick,positionM:[1,2,3],direction:[0,1,0],shape:'sphere',radiusM:.5,durationTicks:0,mode:'thermal',heatJ})
const impact=(eventId,tick,energyJ=400)=>{const {heatJ,...s}=heat(eventId,tick);return {...s,mode:'impact',energyJ}}
function balanced(r){
 near(r.inputJ,r.retainedJ+r.rejectedJ)
 near(r.storedBeforeJ+r.inputJ,r.storedAfterJ+r.dissipatedJ+r.rejectedJ)
 assert.ok(r.retainedJ>=0&&r.rejectedJ>=0&&r.dissipatedJ>=0)
}
test('thermal mass/specific heat or authored J/K only; bounded, strict, no Kelvin assumptions',()=>{
 const p=thermalMaterialProfile(recipe),{heatCapacityJPerK,...other}=recipe
 assert.deepEqual(p,thermalMaterialProfile({...other,massKg:2,specificHeatJPerKgK:50}))
 assert.ok(Object.isFrozen(p))
 for(const invalid of [null,{},[],{...recipe,version:2},{...recipe,heatCapacityJPerK:0},{...recipe,maxRiseK:Infinity},
   {...recipe,heatCapacityJPerK:1e9,maxRiseK:2000},{...recipe,coolingHalfLifeSeconds:0},{...recipe,rainCooling:null},
   {...recipe,windCooling:4},{...recipe,massKg:5},{...other,massKg:0,specificHeatJPerKgK:50},{...recipe,ambientK:.5},
 ])assert.throws(()=>thermalMaterialProfile(invalid))
 const noWeather=thermalMaterialProfile({version:1,heatCapacityJPerK:100,coolingHalfLifeSeconds:1,maxRiseK:10})
 assert.equal(noWeather.rainCooling,0);assert.equal(noWeather.windCooling,0)
})
test('explicit thermal contact only, exact contact-clock cooling, cap and packet conservation',()=>{
 const s=createThermalMaterialState();s.register('rock',recipe);s.register('wood',recipe)
 assert.equal(s.advance(1).status,'not-due')
 const before=s.checkpoint()
 const nope=s.receive('rock',impact('impact',1));assert.equal(nope.reason,'not-thermal');balanced(nope)
 assert.equal(s.receive('absent',heat('unsupported',1)).reason,'unsupported')
 assert.equal(s.receive('rock',heat('future',2)).reason,'wrong-tick')
 assert.deepEqual(s.checkpoint(),before)
 const a=s.receive('rock',heat('a',1));assert.equal(a.status,'committed');balanced(a)
 assert.equal(a.retainedJ,400);near(s.sample('rock').temperatureRiseK,4)
 const duplicate=s.receive('wood',heat('a',1));assert.equal(duplicate.reason,'duplicate');balanced(duplicate);assert.equal(s.sample('wood').heatJ,0)
 s.advance(2)
 const b=s.receive('rock',heat('b',2,800));assert.equal(b.status,'committed');balanced(b)
 near(b.dissipatedJ,400*(1-Math.exp(-Math.LN2*fixedStep)));near(b.storedAfterJ,1000);near(s.sample('rock').temperatureRiseK,10)
 assert.ok(b.rejectedJ>190)
 const saved=s.checkpoint(),full=s.receive('rock',heat('saturated',2,100));assert.equal(full.reason,'capacity');balanced(full);assert.deepEqual(s.checkpoint(),saved)
})
test('climate rain/wind affects only authored future cooling rate, preserves heat and observer independence',()=>{
 const s=createThermalMaterialState(),t=createThermalMaterialState()
 for(const x of [s,t]){x.register('rock',recipe);x.advance(1);x.receive('rock',heat('first',1,800))}
 const calls=[]
 const wet={tick:15,sampleAtReceiver(id,out){calls.push(id);return Object.assign(out,{rain:1,wind:2.54,temperature:.01})}}
 const dry={tick:30,sampleAtReceiver(id,out){return Object.assign(out,{rain:0,wind:0,temperature:1})}}
 const a=s.advance(15,wet),b=t.advance(15,wet)
 assert.deepEqual(a,b);assert.equal(s.sample('rock').coolingScale,4);assert.equal(calls.length,2)
 near(a.dissipatedJ,800*(1-Math.exp(-Math.LN2*14*fixedStep)))
 const checkpoint=s.checkpoint()
 for(let i=0;i<1000;i++){s.sample('rock');s.sample('absent')}
 assert.deepEqual(s.checkpoint(),checkpoint)
 assert.equal(s.advance(15,wet).status,'duplicate');assert.equal(calls.length,2)
 assert.equal(s.advance(14,wet).status,'stale');assert.deepEqual(s.checkpoint(),checkpoint)
 // Previous wet rate controls the elapsed interval, then clear rate begins.
 const prev=s.sample('rock').heatJ,c=s.advance(30,dry),d=t.advance(30,dry)
 near(s.sample('rock').heatJ,prev*Math.exp(-Math.LN2*.25*4));near(c.dissipatedJ,prev-s.sample('rock').heatJ)
 assert.deepEqual(c,d);assert.equal(s.sample('rock').coolingScale,1)
 const old=s.sample('rock').heatJ;s.advance(45,undefined);near(s.sample('rock').heatJ,old*Math.exp(-Math.LN2*.25))
 assert.ok(s.sample('rock').heatJ<800,'weather is not a heat source')
})
test('strict checkpoint restore, replay after reopen, deterministic recipient and resource quotas',()=>{
 const s=createThermalMaterialState({receiverLimit:2,receiptLimit:2});s.register('wood',recipe);s.register('rock',recipe)
 assert.throws(()=>s.register('third',recipe),/quota/)
 s.advance(1);s.receive('wood',heat('a',1,120))
 s.advance(15,{tick:15,sampleAtReceiver:()=>({rain:.7,wind:.4})})
 const original=s.checkpoint()
 const invalid=[{...original,tick:-1},{...original,extra:true},{...original,seen:['torch/a','torch/a']},{...original,seen:['bad']},
  {...original,receivers:[...original.receivers,original.receivers[0]]},
  {...original,receivers:[{...original.receivers[0],heatJ:20000}]},
  {...original,receivers:[{...original.receivers[0],coolingScale:8}]},
  {...original,receivers:[{...original.receivers[0],updatedTick:16}]},
  {...original,receivers:[{...original.receivers[0],profile:{...original.receivers[0].profile,ambientK:.4}}]}]
 for(const bad of invalid){assert.throws(()=>s.restore(bad));assert.deepEqual(s.checkpoint(),original)}
 let access=false;const getter={...original};Object.defineProperty(getter,'receivers',{enumerable:true,get(){access=true;return original.receivers}})
 assert.throws(()=>s.restore(getter));assert.equal(access,false);assert.equal(s.restore(undefined),false);assert.deepEqual(s.checkpoint(),original)
 const c=createThermalMaterialState({receiverLimit:2,receiptLimit:2,checkpoint:JSON.parse(JSON.stringify(original))})
 assert.deepEqual(c.checkpoint(),original)
 assert.equal(c.register('wood',recipe).heatJ,s.sample('wood').heatJ)
 assert.throws(()=>c.register('wood',{...recipe,heatCapacityJPerK:101}),/profile changed/)
 for(const store of [s,c]){
  store.advance(16)
  assert.equal(store.receive('rock',heat('a',16)).reason,'duplicate')
  const r=store.receive('rock',heat('b',16,120));assert.equal(r.status,'committed');balanced(r)
  assert.equal(store.receive('wood',heat('c',16,120)).reason,'quota')
 }
 assert.deepEqual(s.checkpoint(),c.checkpoint())
})
test('thermal climate failure is atomic across all receivers, absent weather port is neutral',()=>{
 const a=createThermalMaterialState(),b=createThermalMaterialState()
 for(const s of [a,b]){s.register('one',recipe);s.register('two',recipe);s.advance(1);s.receive('one',heat('a',1));s.receive('two',heat('b',1))}
 const snapshot=a.checkpoint()
 let n=0;assert.throws(()=>a.advance(15,{tick:15,sampleAtReceiver(){if(++n===2)return {rain:NaN,wind:1};return {rain:1,wind:1}}}))
 assert.deepEqual(a.checkpoint(),snapshot)
 a.advance(15);b.advance(15,{tick:15,sampleAtReceiver:()=>({rain:0,wind:0})})
 assert.deepEqual(a.checkpoint(),b.checkpoint())
 assert.notEqual(a.sample('one').temperatureRiseK,0)
 assert.equal(a.sample('absent'),undefined)
})
test('deterministic mixed large/small thermal packets retain bounded conserved energy without replay drift',()=>{
 const p={version:1,heatCapacityJPerK:500000,coolingHalfLifeSeconds:7,maxRiseK:1000,rainCooling:1.5,windCooling:2}
 const s=createThermalMaterialState({receiptLimit:256});s.register('target',p)
 let seed=501,inputTotal=0,retainedTotal=0,rejectedTotal=0,dissipatedTotal=0,committed=0
 const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)
 for(let tick=1;tick<=240;tick++){
  const before=s.sample('target').heatJ
  const advance=s.advance(tick,{tick,sampleAtReceiver:()=>({rain:rng(),wind:rng()*2.54})})
  dissipatedTotal+=advance.dissipatedJ
  near(before-s.sample('target').heatJ,advance.dissipatedJ,1e-6)
  const packet=heat('p'+tick,tick,tick%11===0?rng()*1e-7:rng()*1e8)
  const r=s.receive('target',packet),tol=Math.max(1,r.storedBeforeJ,r.inputJ,r.storedAfterJ)*8*Number.EPSILON
  near(r.inputJ,r.retainedJ+r.rejectedJ,tol)
  near(r.storedBeforeJ+r.inputJ,r.storedAfterJ+r.dissipatedJ+r.rejectedJ,tol)
  inputTotal+=r.inputJ;retainedTotal+=r.retainedJ;rejectedTotal+=r.rejectedJ;dissipatedTotal+=r.dissipatedJ
  if(r.status==='committed'){
   committed++;const snap=s.checkpoint()
   assert.equal(s.receive('target',packet).reason,'duplicate');assert.deepEqual(s.checkpoint(),snap)
  }
  assert.ok(s.sample('target').heatJ>=0&&s.sample('target').heatJ<=5e8)
  assert.ok(s.sample('target').temperatureRiseK<=1000)
 }
 near(inputTotal,retainedTotal+rejectedTotal,inputTotal*8e-15)
 near(retainedTotal,s.sample('target').heatJ+dissipatedTotal,retainedTotal*8e-15)
 assert.ok(committed>30)
 const end=s.checkpoint()
 for(const bad of [{...heat('nan',240),heatJ:NaN},{...heat('mixed',240),energyJ:1},{...heat('invalid',240),durationTicks:-1}])assert.throws(()=>s.receive('target',bad))
 assert.deepEqual(s.checkpoint(),end)
})
test('dormant thermal receiver without weather authority cools under authored neutral rate',()=>{
 const a=createThermalMaterialState(),b=createThermalMaterialState()
 for(const s of [a,b]){s.register('target',recipe);s.advance(1);s.receive('target',heat('a',1))}
 a.advance(15,{tick:15,sampleAtReceiver:()=>null});b.advance(15)
 assert.deepEqual(a.checkpoint(),b.checkpoint())
})
test('duration is unsupported by instant thermal receiver and has no state mutation',()=>{
 const s=createThermalMaterialState();s.register('target',recipe);s.advance(1)
 const before=s.checkpoint()
 assert.equal(s.receive('target',{...heat('a',1),durationTicks:5}).reason,'unsupported-duration')
 assert.deepEqual(s.checkpoint(),before)
})
