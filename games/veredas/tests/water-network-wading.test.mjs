import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {wadingPace,terrainGrid,shallowBasin} from '@travessia/engine'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
import {gameSpec} from '../game.js'
import {riverSurfaceAt,riverWetAt} from '../src/land.js'
import {createWaterNetworkPilot} from '../src/conserved-basin-network.js'

const copy=x=>JSON.parse(JSON.stringify(x))
const base=()=>generate(4172,{climatologyKey:'regional-v1'})
const near=(a,b,e=1e-10)=>assert(Math.abs(a-b)<=e,JSON.stringify([a,b]))
// Same arithmetic grouping as the original shallow Basin ease function.
const old=d=>{const x=Math.max(0,Math.min(1,d/.57));const ease=x*x*(3-2*x);return 1-.43*ease}
async function open(save=base(),record=null){
 let n
 const g=await farm(copy(save),{afterTerrainEdit:tx=>n.edited(tx)})
 await g.settle();n=createWaterNetworkPilot(g,record);n.tick()
 return {g,n,w:g.world}
}
async function step(q,dx=0,dz=0,jump=false){
 const {g,n,w}=q
 g.update();if(w.backlog)await g.settle()
 if(!w.step(dx,dz,jump)){await g.settle();assert(w.step(dx,dz,jump))}
 n.tick()
}
async function walk(q,x,z){
 const p=q.w.player
 for(let i=0;i<1800;i++){
  const dx=x-p.x,dz=z-p.z,d=Math.hypot(dx,dz)
  if(d<.025)break
  await step(q,dx/d*Math.min(.035,d),dz/d*Math.min(.035,d))
 }
 assert(Math.hypot(p.x-x,p.z-z)<.07)
 for(let i=0;i<30;i++)await step(q)
}
function account(n){
 const a=n.balance(),sum=a.freeM3+a.retainedM3+a.evaporatedM3+a.drainedM3+a.uptakeM3+a.cargoM3
 near(sum,a.sourceM3);return a
}
async function wetSave(){
 const q=await open()
 try{
  const {w}=q,x=w.land.river(3),p=w.player,y=w.surface(x,3).y
  // Use the actual native river surface and settle the real capsule.
  Object.assign(p,{x,y,z:3,grounded:true,vy:0})
  await q.g.settle();for(let i=0;i<30;i++)await step(q)
  assert(p.grounded&&riverSurfaceAt(w.land,p.x,p.z,q.g.weather().state)-p.y>.6)
  return w.snapshot()
 }finally{q.w.dispose()}
}
test('shared shallow wading factor preserves the exact former formula and actual shallow authority',()=>{
 for(let i=0;i<20001;i++){const d=(i-5000)*.0001;assert.equal(wadingPace(d),old(d))}
 const field=terrainGrid(32,128,()=>0),basin=shallowBasin(field,{x:0,z:2,width:8,depth:.32,current:[.4,0],components:[[.38,.21,1.8,.015],[.54,-.3,1.34,.009]],sharpness:.12})
 let cases=0
 for(let x=-5;x<=5;x+=.25)for(let z=-3;z<=7;z+=.25)for(const y of [0,.1,.25,.6])for(const t of [0,1.25,24]){
  const b={x,z,y,grounded:true},swell=1.23
  assert.equal(basin.pace(b,t,swell),old(basin.submerged(b,t,swell)));cases++
 }
 console.log({dense:20001,actualShallow:cases})
})
test('explicit preview river wading consumes real native feet, old and new dry trajectories remain byte exact',async()=>{
 const wet=await wetSave()
 for(const [label,save] of [['wet',wet],['dry',base()]]){
  const A=await open(save),B=await open(save);let re
  try{
   const start=A.w.player.z,depths=[],rates=[],oldSnapshots=[A.n.snapshot(),B.n.snapshot()]
   for(let i=0;i<60;i++){
    const p=B.w.player,l=riverSurfaceAt(B.w.land,p.x,p.z,B.g.weather().state)
    const d=l===null?0:Math.max(0,l-p.y)
    const nativeBefore=B.n.snapshot(),pose={...p}
    const surface=B.w.surface;let queries=0
    B.w.surface=(...args)=>{queries++;return surface(...args)}
    let pace
    try{pace=B.n.movementPace()}finally{B.w.surface=surface}
    assert(queries<=1);if(label==='dry')assert.equal(queries,0)
    assert.equal(pace,wadingPace(d))
    assert.deepEqual(B.n.snapshot(),nativeBefore);assert.deepEqual(p,pose)
    depths.push(d);rates.push(pace)
    await step(A,0,gameSpec.rules.walk/60);await step(B,0,gameSpec.rules.walk/60*pace)
   }
   const a=A.w.snapshot(),b=B.w.snapshot(),distance=[a.player.z-start,b.player.z-start]
   assert.deepEqual([A.n.snapshot(),B.n.snapshot()],oldSnapshots)
   if(label==='dry'){assert.deepEqual(a,b);assert(rates.every(r=>r===1))}
   else{
    assert(Math.min(...depths)>.6);assert(distance[0]>3.29&&distance[1]>1.87&&distance[1]<1.89)
    assert(B.w.player.grounded);assert.equal(B.n.movementPace({jump:true}),1)
    re=await open(b,B.n.snapshot());assert.deepEqual(re.w.snapshot(),b);assert.equal(re.n.movementPace(),B.n.movementPace())
   }
   console.log({label,distance,depth:[Math.min(...depths),Math.max(...depths)]})
  }finally{A.w.dispose();B.w.dispose();re?.w.dispose()}
 }
})
test('native raised support, airborne, below-ground inadmissible pose and unknown residency do not invent water contact',async()=>{
 const q=await open(await wetSave());const {w,n}=q,p=w.player
 try{
  assert(n.movementPace()<1)
  assert.equal(n.movementPace({jump:true}),1)
  // Query only: below-native-ground adversarial pose is not evidence
  // of a walkable submerged cave. The top terrain ray remains native.
  const original={...p},ground=w.surface(p.x,p.z)
  p.y=ground.y-.2
  assert.equal(n.movementPace(),1)
  Object.assign(p,original)
  p.grounded=false;p.vy=.1
  assert.equal(n.movementPace(),1)
  Object.assign(p,original)
  // A remote river is not loaded: never acquire or guess its occupancy.
  const resident=w.active.size
  Object.assign(p,{x:w.land.river(1000),z:1000,y:2,grounded:true,vy:0})
  assert.equal(w.surface(p.x,p.z),null);assert.equal(n.movementPace(),1);assert.equal(w.active.size,resident)
  Object.assign(p,original)
  const top=3.55;w.sync([{id:'native-wading-deck',shape:'box',x:p.x,z:p.z,halfX:.95,halfZ:1.5,bottom:3.35,top}])
  Object.assign(p,{y:top+.05,grounded:false,vy:0})
  // Native fixture owns this collider; the host's building refresh would
  // replace it with saved buildings. Step the same native world directly.
  for(let i=0;i<30;i++)assert(w.step(0,0))
  assert(p.grounded&&p.y>3.5)
  assert(p.y>riverSurfaceAt(w.land,p.x,p.z,q.g.weather().state))
  assert.equal(n.movementPace(),1)
  console.log({feet:p.y,support:p.support,depth:0})
 }finally{w.dispose()}
})
async function deposit(q){
 const {g,n,w}=q;await walk(q,5.7,3.2)
 const z=w.player.z,c=w.land.river(z),options=[]
 for(let x=c-3.4;x<c+3.4;x+=.1){
  const p=w.surface(x,z);if(!p||!riverWetAt(w.land,x,z,p.y,g.weather().state))continue
  try{g.target(x,z);options.push({x,z,depth:riverSurfaceAt(w.land,x,z,g.weather().state)-p.y})}catch{}
 }
 options.sort((a,b)=>b.depth-a.depth);assert(options[0]?.depth>.1)
 near(w.atomic(()=>n.transfer('collect',options[0].x,z)).amountM3,.001)
 await walk(q,3.75,3.46)
 near(w.atomic(()=>n.transfer('deposit',3.4912500381469727,4.508749961853027)).amountM3,.001)
}
async function ready(two=false){
 const q=await open(),{g,w}=q
 for(let i=0;i<60;i++)await step(q)
 for(const i of [0,1,2])g.gather('0:0:'+i)
 g.craft('hoe')
 for(const [x,z] of (two?[[3,4.5],[3.75,4.5]]:[[3,4.5]])){
  w.edit({center:w.top(x,z).center,mode:'dig',revision:w.pages.revision,workBudget:1e6})
 }
 return q
}
test('resident finite network uses committed water above actual feet, not depth below a narrow pit, and parked state is read only',async()=>{
 const shallow=await ready(),wet=await ready(true);let reopened
 try{
  await deposit(shallow)
  const dryPit=shallow.n.renderBasins()[0].basin,dp=shallow.w.player
  let below=0
  for(let i=0;i<250;i++){
   const dx=3.05-dp.x,dz=4.5-dp.z,d=Math.hypot(dx,dz)
   await step(shallow,d<.025?0:dx/d*Math.min(.035,d),d<.025?0:dz/d*Math.min(.035,d))
   const v=dryPit.sample(dp.x,dp.z)
   if(v?.depth>0){assert(v.surface<dp.y);assert.equal(shallow.n.movementPace(),1);below++}
  }
  assert(below>100);near(account(shallow.n).sourceM3,.001)
  for(let i=0;i<5;i++)await deposit(wet)
  const basin=wet.n.renderBasins()[0].basin,p=wet.w.player
  let immersed=0,minPace=1
  for(let i=0;i<300;i++){
   const dx=3.38-p.x,dz=4.5-p.z,d=Math.hypot(dx,dz)
   await step(wet,d<.025?0:dx/d*Math.min(.035,d),d<.025?0:dz/d*Math.min(.035,d))
   const v=basin.sample(p.x,p.z)
   if(v?.depth>0&&p.grounded&&v.surface>p.y&&p.y>=v.ground-.025){
    const saved=wet.n.snapshot(),surface=wet.w.surface;let queries=0
    wet.w.surface=(...args)=>{queries++;return surface(...args)}
    let rate
    try{rate=wet.n.movementPace()}finally{wet.w.surface=surface}
    assert.equal(queries,0,'committed basin sample needs no additional terrain ray')
    assert.equal(rate,wadingPace(v.surface-p.y));assert.deepEqual(wet.n.snapshot(),saved)
    minPace=Math.min(minPace,rate);immersed++
   }
  }
  assert(immersed>50&&minPace<.999);near(account(wet.n).sourceM3,.005)
  const save=wet.w.snapshot(),water=wet.n.snapshot(),rate=wet.n.movementPace()
  reopened=await open(save,water)
  assert.deepEqual(reopened.w.snapshot(),save)
  assert.deepEqual(reopened.n.snapshot(),water)
  // The saved service cursor prevents a duplicate step on the same tick.
  // Do not infer a surface from the parked record; native next tick reacquires.
  assert.equal(reopened.n.movementPace(),1)
  await step(reopened)
  const rp=reopened.w.player,rv=reopened.n.renderBasins()[0].basin.sample(rp.x,rp.z)
  assert.equal(reopened.n.movementPace(),wadingPace(Math.max(0,rv.surface-rp.y)))
  near(account(reopened.n).sourceM3,.005)
  await walk(wet,18.6,3.4)
  assert(wet.n.paused)
  const parked=wet.n.snapshot(),far={...wet.w.player}
  Object.assign(wet.w.player,save.player)
  assert.equal(wet.n.movementPace(),1);assert.deepEqual(wet.n.snapshot(),parked);assert(wet.n.paused)
  Object.assign(wet.w.player,far)
  console.log({below,immersed,minPace,rate,sourceM3:.005})
 }finally{shallow.w.dispose();wet.w.dispose();reopened?.w.dispose()}
})
test('browser host only scales manual input in explicit experimental network wading option',()=>{
 const src=readFileSync(new URL('../src/main.js',import.meta.url),'utf8')
 assert.match(src,/const wading=waterNetwork&&typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__&&query\.get\('wading'\)==='1'/)
 assert.match(src,/const request=pickup\.movement\(\)[\s\n]*const walkingScale=wading&&!request&&\(dx\|\|dz\)\?scale\*basinPilot\.movementPace\(\{jump:!!held\('Space'\)\}\):scale/)
 assert.match(src,/world\.step\(request\?\.dx\?\?walkingScale\*dx,request\?\.dz\?\?walkingScale\*dz,held\('Space'\)\)/)
})
