import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {terrainGrid} from '@travessia/engine'
import {territory} from '@travessia/engine/living-environment'
import {rigidWorld,rigidStep} from '@travessia/engine/rigid-bodies'
import {blank,defaultBasin,validate,makeWorld,simulate} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {campaignData,campaignVisit,checkCampaign,sceneDoc} from '../studio/campaign.js'
import {validateRigidProperties} from '../studio/rigid-properties.js'
import {history} from '../studio/history.js'
import {voxelPreset} from '../studio/voxel-terrain.js'

const dt=rigidStep,fluid={version:1,dragCoefficient:.8}
const ball=(mass,enabled=true,kind='ball')=>({id:1,kind,x:0,z:2,y:1,scale:.25,yaw:0,solid:true,...(kind==='block'?{dynamic:true}:{}),
 rigidProperties:{version:1,mass,...(enabled?{fluid:{...fluid}}:{})}})
function document(mass,enabled=true,water=true,kind='ball'){
 return {...blank(),...(water?{water:{...defaultBasin},environment:{...environmentDefaults,mode:'outdoor'}}:{}),
  entities:[ball(mass,enabled,kind)]}
}
function open(d,saved){const terrain=makeWorld(validate(d),null,saved),sim=simulate(d,terrain,undefined,saved);return {terrain,sim}}
const tick=(h,time)=>{h.terrain.climate?.advance(time);h.sim.step(dt,h.sim.rigidFluidEnabled?{time,swell:h.terrain.climate?.state.swell??1}:undefined)}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
test('ordinary authored sphere and cuboid consume actual shallow field in the same native world; dry and default remain exact',()=>{
 for(const [kind,light,heavy,volume] of [['ball',4,12,4*Math.PI*.125**3/3],['block',8,20,.25**3]]){
  for(const mass of [light,heavy]){
   const dA=document(mass,false,true,kind),dB=document(mass,true,true,kind),dC=document(mass,false,false,kind),dD=document(mass,true,false,kind)
   const docs=[dA,dB,dC,dD],prior=structuredClone(docs),[a,b,c,d]=docs.map(doc=>open(doc))
   try{
    for(let i=1;i<=240;i++){
     for(const h of [a,b,c,d])tick(h,i*dt)
     assert.deepEqual(c.sim.saveObjects(),d.sim.saveObjects(),'dry declared fluid must not perturb native pose/velocities')
     assert.equal(d.sim.rigidFluidReceipt[0].wetVolume,0)
     assert.equal(d.sim.rigidFluidReceipt[0].dragWork,0)
    }
    assert.deepEqual(docs,prior)
    const A=a.sim.positions()[0],B=b.sim.positions()[0],ground=b.terrain.field.height(B.x,B.z),r=b.sim.rigidFluidReceipt[0]
    assert.equal(a.sim.rigidFluidEnabled,false);assert.deepEqual(a.sim.rigidFluidReceipt,[])
    assert.equal(r.id,1);assert.equal(r.volume,volume);assert(r.dragWork<=0&&r.displacedMass<=1000*volume+1e-10)
    assert(Math.abs(A.y-a.terrain.field.height(A.x,A.z))<.015)
    if(mass===light){assert(B.y>ground+.10&&B.x>.1&&r.wetVolume>0&&r.wetVolume<volume)}
    else{assert(Math.abs(B.y-ground)<.015&&r.wetVolume>volume*.95)}
    console.log('Native solid aqueous',JSON.stringify({kind,mass,A,B,ground,volume,receipt:r}))
   }finally{for(const h of [a,b,c,d])h.sim.dispose()}
  }
 }
})
test('versioned author declaration fails before commit on impossible mass, unsupported host, invalid shape or malformed profile',()=>{
 const d=document(4,true),previous=structuredClone(d),h=history(d,{load:x=>structuredClone(x),validate})
 for(const f of [e=>{e.rigidProperties.mass=.01},e=>{e.rigidProperties.fluid.version=2},e=>{e.rigidProperties.fluid.dragCoefficient=NaN},
  e=>{e.rigidProperties.fluid={...fluid,unknown:1}},e=>{e.rigidProperties.fluid=undefined},e=>{e.solid=false},e=>{e.kind='block';e.dynamic=false}])
   assert.throws(()=>h.edit(q=>f(q.entities[0])))
 assert.deepEqual(h.document,previous)
 const sector={...document(4,true,false),worldSize:256}
 assert.throws(()=>validate(sector),/Flutuação experimental/)
 const painted={...document(4,true,false),environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},
  ecology:{...territory(42),strokes:[{kind:'river',points:[[-29,-6],[2,-8],[22,-4]],radius:6,strength:1,softness:.4,erase:false}]}}
 assert.throws(()=>validate(painted),/Flutuação experimental/)
 const selva=JSON.parse(readFileSync(new URL('./fixtures/selva-terrain-profile-v1.json',import.meta.url),'utf8'))
 const valley={...document(4,true,false),environment:{...environmentDefaults,mode:'outdoor'},terrainProfile:selva}
 assert.throws(()=>validate(valley),/Flutuação experimental/)
 const voxel={...document(4,true,false),environment:{...environmentDefaults,mode:'outdoor'},voxelTerrain:{version:1,recipe:voxelPreset()}}
 assert.throws(()=>validate(voxel),/Prévia volumétrica/)
 assert.equal(validate({...voxel,entities:[]}).entities.length,0)
 assert.equal(validate({...sector,entities:[ball(4,false)]}).entities[0].rigidProperties.mass,4)
 assert.equal(validate({...painted,entities:[ball(4,false)]}).entities[0].rigidProperties.mass,4)
 assert.equal(validateRigidProperties(ball(4)).fluid.dragCoefficient,.8)
})
test('fixed clock admission does not consume native frame or accumulator on missing, duplicate, skipped, invalid or multi-tick clock',()=>{
 const {sim}=open(document(4))
 try{
  const initial=sim.saveObjects()
  for(const [delta,clock] of [[dt,undefined],[dt,{time:0,swell:1}],[dt,{time:2*dt,swell:1}],[dt,{time:dt,swell:NaN}],[dt,{time:dt,swell:-1}],[2*dt,{time:2*dt,swell:1}],[dt/2,{time:dt/2,swell:1}]]){
   assert.throws(()=>sim.step(delta,clock),/relógio físico/);assert.deepEqual(sim.saveObjects(),initial)
  }
  sim.step(dt,{time:dt,swell:1})
  const advanced=sim.saveObjects()
  assert.throws(()=>sim.step(dt,{time:dt,swell:1}),/relógio físico/);assert.deepEqual(sim.saveObjects(),advanced)
  sim.step(dt,{time:2*dt,swell:1.2})
 }finally{sim.dispose()}
})
test('ordinary fluid transaction validates all native samples before writing either body, verifies cleanup and permits same-tick retry',()=>{
 const field=terrainGrid(16,32,()=>0);let invalid=true
 const sample=(x,z,time,swell)=>({surface:2,density:invalid&&x>0?1000.1:1000,velocity:{x:.4,y:0,z:0}})
 const make=()=>rigidWorld(field,{extent:16,rigidFluid:{sample,maxDensity:1000,audit:true}})
 const a=make(),b=make(),body=(id,x)=>({id,shape:'ball',x,y:.25,z:0,r:.125,height:.25,dynamic:true,solid:true,mass:4,fluid})
 try{
  for(const w of [a,b]){
   w.add(body(1,-2));w.add(body(2,2));assert.equal(w.canAttachBody(2),false);assert.throws(()=>w.attachBody({}),/Ordinary fluid host/)
   assert.throws(()=>w.add({...body(3,0),mass:.01}),/Unbounded/);assert.equal(w.size,2)
  }
  const initial=[a.capture(1),a.capture(2)]
  assert.throws(()=>a.step(undefined,{time:dt,swell:1}),/Invalid native fluid sample/)
  assert.deepEqual([a.capture(1),a.capture(2)],initial);assert.deepEqual(a.rigidFluidReceipt,[])
  invalid=false
  for(let i=1;i<=3;i++){
   for(const w of [a,b])w.step(undefined,{time:i*dt,swell:1})
   assert.deepEqual([a.capture(1),a.capture(2)],[b.capture(1),b.capture(2)])
   for(const r of a.rigidFluidReceipt){assert.equal(r.forceResidual,0);assert.equal(r.torqueResidual,0);assert(r.wetVolume>0&&r.dragWork<=0)}
  }
  const after=[a.capture(1),a.capture(2)]
  assert.throws(()=>a.step(undefined,{time:3*dt,swell:1}),/fixed clock/)
  assert.deepEqual([a.capture(1),a.capture(2)],after)
  for(const options of [{streamedTerrain:true},{staticOnly:true},{articulatedFluid:{sample}},{rigidFluid:{sample,maxDensity:0}},{rigidFluid:{sample,maxDensity:2001}}])
   assert.throws(()=>rigidWorld(field,{extent:16,rigidFluid:{sample,maxDensity:1000},...options}),/rigid fluid/)
 }finally{a.dispose();b.dispose()}
})
test('real campaign native object checkpoint reopens exact pose/velocities and preserves fixed wave clock, bounded continuation',()=>{
 const doc=document(4,true);const cmd=type=>authorChapter(doc,{type,id:'fluid-native-save',title:'Jornada',chapter:'Primeira',mission:{when:'reach',title:'Saída',x:0,z:-7,radius:1,reward:'Luz'}})
 cmd('start');cmd('mission')
 const data=campaignData(validate(doc));checkCampaign(data)
 const world=sceneDoc(data.document,data.active).world,cells=new Map(),storage={getItem:k=>cells.get(k),setItem:(k,v)=>cells.set(k,v),removeItem:k=>cells.delete(k)},visit=campaignVisit(data,{storage})
 const a=open(world);let b,time=0,max=0
 try{
  for(let i=0;i<120;i++){time+=dt;tick(a,time)}
  const runtime={time,player:{x:0,y:0,z:7,yaw:0,pitch:0},objects:a.sim.saveObjects(),observers:{},patrol:{},sky:a.terrain.climate.checkpoint()}
  assert.equal(visit.save(runtime),true)
  const reopened=campaignVisit(data,{storage,restore:true});assert.deepEqual(reopened.resume,runtime)
  b=open(reopened.world,reopened.resume)
  assert.deepEqual(b.sim.saveObjects(),runtime.objects)
  for(let i=0;i<120;i++){
   time+=dt;tick(a,time);tick(b,time)
   if(i===0)assert(a.sim.rigidFluidReceipt[0].wetVolume>0,'restore begins at real submerged collider')
   assert.deepEqual(b.sim.rigidFluidReceipt,a.sim.rigidFluidReceipt,'actual fluid sample and impulse after restore')
   assert.deepEqual(b.sim.saveObjects(),a.sim.saveObjects(),'fixture exact resumed native pose and velocities')
   max=Math.max(max,distance(a.sim.positions()[0],b.sim.positions()[0]))
  }
  assert.equal(max,0,'this native fixture remains exact, not a promise of general solver-history serialization')
  console.log('Native campaign solid fluid reopen',JSON.stringify({initialExact:true,maxM:max,a:a.sim.positions()[0],b:b.sim.positions()[0]}))
 }finally{a.sim.dispose();b?.sim.dispose()}
})
