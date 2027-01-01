import test from 'node:test'
import assert from 'node:assert/strict'
import {environment} from '@travessia/engine'
import {surfacePool} from '@travessia/engine/pbr-surfaces'
import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {responsiveSurface} from '@travessia/engine/material-relations'
import {territory} from '@travessia/engine/living-environment'
import {blank,makeWorld,validate} from '../studio/world.js'
import {environmentDefaults,studioSurfaceWeather,validStudioWeatherCheckpoint} from '../studio/environment.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {campaignData,campaignWorld,campaignVisit,sceneDoc} from '../studio/campaign.js'
import {runStore} from '../studio/run-save.js'

const world=(weather='auto',enabled=true)=>{
 const d=blank();d.seed=42;d.environment={...environmentDefaults,mode:'outdoor',weather,materialResponse:enabled};return d
}
const wrap=(doc,ecologySnapshot=null,saved=null)=>{
 const world=makeWorld(doc,ecologySnapshot,saved)
 return {field:world.field,clock:studioSurfaceWeather(world.climate,doc.environment.materialResponse)}
}
const runtime=(time,sky)=>({time,player:{x:0,y:0,z:7,yaw:0,pitch:0},objects:{},observers:{},patrol:{},sky})
const record=()=>{const map=new Map();return {getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}}
const mission={title:'Chegar',when:'reach',x:0,z:1,radius:1,reward:'Luz',actor:0}
function campaign(){
 const d=world(),edit=(type,extra={})=>authorChapter(d,{type,title:'Material persistente',chapter:'Vale',id:'material-clock-123456',mission,...extra})
 edit('start');edit('mission');edit('append',{chapter:'Bosque'});edit('mission',{chapter:'Bosque'})
 const data=campaignData(validate(JSON.parse(JSON.stringify(d))))
 return campaignData(campaignWorld(data,data.document.entry))
}
const afterRain=clock=>{
 let seenRain=false
 for(let i=1;i<=12000;i++){
  clock.advance(i/60)
  if(clock.state.rain>.5)seenRain=true
  if(seenRain&&clock.state.rain<.001&&clock.wet>.05)return i/60
 }
 throw Error('Missing dry-after-rain witness')
}

test('Studio native material wetness survives actual campaign save/reopen and next-frame drying',async()=>{
 const data=campaign(),storage=record(),v=campaignVisit(data,{storage}),a=wrap(v.world)
 assert.equal(v.world.environment.materialResponse,true)
 const time=afterRain(a.clock),sky=JSON.parse(JSON.stringify(a.clock.checkpoint())),before=a.clock.wet
 assert.ok(sky.materialWet>0&&sky.materialWet===before)
 assert.ok(validStudioWeatherCheckpoint(v.world,time,sky))
 assert.ok(v.save(runtime(time,sky)))
 const resumed=campaignVisit(data,{storage,restore:true})
 assert.deepEqual(resumed.resume.sky,sky)
 const b=wrap(resumed.world,null,resumed.resume)
 assert.equal(b.clock.wet,before)
 assert.deepEqual(a.clock.state,b.clock.state)
 const pool=surfacePool(),lease=pool.acquire(materialCatalogue['split-oak'].recipe,0),pos={x:0,z:0}
 const surface=c=>responsiveSurface(lease,{field:c.field,position:pos,weather:(x,z)=>({rain:c.clock.sampleAt?.(x,z)?.rain??c.clock.state.rain,wet:c.clock.wet})})
 const A=surface(a),B=surface(b)
 try{
  await Promise.all([A.ready,B.ready])
  A.material.onBeforeRender();B.material.onBeforeRender()
  assert.equal(A.inputs.water.value.x,before)
  assert.deepEqual(A.inputs.water.value.toArray(),B.inputs.water.value.toArray())
  for(let i=1;i<=60;i++){
   const t=time+i/60
   a.clock.advance(t);b.clock.advance(t)
   assert.equal(a.clock.wet,b.clock.wet)
  }
  assert.ok(a.clock.wet<before)
  A.material.onBeforeRender();B.material.onBeforeRender()
  assert.deepEqual(A.inputs.water.value.toArray(),B.inputs.water.value.toArray())
  assert.deepEqual(a.clock.checkpoint(),b.clock.checkpoint())
 }finally{A.dispose();B.dispose();lease.release();pool.dispose()}
 const port=runStore(data,storage,id=>sceneDoc(data.document,id).world),saved=port.entry.value
 for(const invalid of [null,-.1,1.1,'0.6']){
  assert.equal(port.write({...saved,runtime:runtime(time,{...sky,materialWet:invalid})}),'invalid')
 }
})

test('ordinary storm/reload, old checkpoint fallback and OFF mode preserve existing contracts',()=>{
 const d=world('storm'),a=wrap(d)
 for(let i=1;i<=600;i++)a.clock.advance(i/60)
 const time=10,sky=a.clock.checkpoint(),b=wrap(d,null,{time,sky})
 assert.ok(a.clock.wet>.99)
 assert.equal(b.clock.wet,a.clock.wet)
 assert.deepEqual(a.clock.state,b.clock.state)
 const {materialWet,...oldSky}=sky
 const legacy=wrap(d,null,{time,sky:oldSky})
 const oldReceiver=environment();oldReceiver.update(2.4,legacy.clock.state.rain)
 assert.equal(legacy.clock.wet,oldReceiver.wet)
 assert.ok(validStudioWeatherCheckpoint(d,time,oldSky))
 assert.throws(()=>wrap(d,null,{time,sky:{...sky,materialWet:NaN}}),/ambiente/)
 const off=world('storm',false),native=makeWorld(off).climate
 assert.equal(studioSurfaceWeather(native,false),native)
 for(let i=1;i<=600;i++)native.advance(i/60)
 assert.equal(Object.hasOwn(native.checkpoint(),'materialWet'),false)
 assert.deepEqual(native.checkpoint(),oldSky)
 assert.equal(validStudioWeatherCheckpoint(off,time,{...native.checkpoint(),materialWet:.5}),false)
 assert.throws(()=>environment({initialWet:NaN}),/wetness/)
})

test('spatial ecology keeps its existing soil authority and unextended sky checkpoint',async()=>{
 const d=world('storm')
 d.ecology={...territory(d.seed),strokes:[{kind:'forest',points:[[0,0]],radius:16,strength:1,softness:.4,erase:false}]}
 const a=wrap(d)
 for(let i=1;i<=120*7+13;i++){a.clock.advance(i/60);a.field.ecology.step(a.clock.sampleAt)}
 const time=(120*7+13)/60,sky=a.clock.checkpoint(),elapsed=a.clock.elapsed,ecology=a.field.ecology.checkpoint()
 assert.equal(Object.hasOwn(sky,'materialWet'),false)
 const b=wrap(d,ecology,{time,sky,elapsed})
 assert.deepEqual(b.field.ecology.checkpoint(),ecology)
 assert.deepEqual(a.clock.state,b.clock.state)
 const pool=surfacePool(),lease=pool.acquire(materialCatalogue['split-oak'].recipe,0),position={x:1,z:2}
 const surface=c=>responsiveSurface(lease,{field:c.field,position,weather:(x,z)=>({rain:c.clock.sampleAt(x,z).rain,wet:c.clock.wet})})
 const A=surface(a),B=surface(b)
 try{
  await Promise.all([A.ready,B.ready]);A.material.onBeforeRender();B.material.onBeforeRender()
  assert.equal(A.inputs.water.value.x,a.field.ecology.sample('moisture',position.x,position.z))
  assert.deepEqual(A.inputs.water.value.toArray(),B.inputs.water.value.toArray())
 }finally{A.dispose();B.dispose();lease.release();pool.dispose()}
 assert.throws(()=>wrap(d,ecology,{time,elapsed,sky:{...sky,materialWet:.5}}),/ambiente/)
})
