import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,makeWorld,validate} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {territory} from '@travessia/engine/living-environment'

const dt=1/60,firstTicks=5760,secondTicks=1920
const copy=value=>JSON.parse(JSON.stringify(value))
const doc=()=>validate({...blank(),seed:42,
 environment:{...environmentDefaults,mode:'outdoor',surface:'procedural',weather:'auto'},
 ecology:{...territory(42),strokes:[{kind:'forest',points:[[0,0]],radius:21,strength:1,softness:.4,erase:false}]}})
const delta=(a,b)=>({cells:a.filter((v,i)=>v!==b[i]).length,max:Math.max(...a.map((v,i)=>Math.abs(v-b[i])))})

test('native Studio ecology consumes site-local automatic climate, not observer weather; exact cold replay',()=>{
 const authored=doc(),local=makeWorld(copy(authored)),observer=makeWorld(copy(authored))
 const e=local.field.ecology,o=observer.field.ecology,c=local.climate,d=observer.climate
 assert.deepEqual(e.checkpoint(),o.checkpoint())
 assert.deepEqual(e.points,o.points)
 let slots=0,reads=0,wetSlots=0,maxRain=0,maxTemperature=0,maxHumidity=0
 // Same real authored recipe, native live climate and fixed clock in both
 // arms. The only diagnostic control is replacing each site query with
 // that same clock's actual observer (0,0) sample. No values are injected.
 for(let i=1;i<=firstTicks;i++){
  const t=i*dt
  c.advance(t);d.advance(t)
  assert.deepEqual(c.state,d.state)
  const rain=[],heat=[],wet=[]
  const step=e.step((x,z,out)=>{
   const v=c.sampleAt(x,z,out);reads++
   rain.push(v.rain);heat.push(v.temperature);wet.push(v.humidity)
   return v
  })
  assert.equal(o.step((_x,_z,out)=>d.sampleAt(0,0,out)),step)
  if(step){
   slots++
   assert.equal(rain.length,e.budget.cellsPerSlot)
   const spread=values=>Math.max(...values)-Math.min(...values),r=spread(rain)
   if(r>0)wetSlots++
   maxRain=Math.max(maxRain,r);maxTemperature=Math.max(maxTemperature,spread(heat));maxHumidity=Math.max(maxHumidity,spread(wet))
  }
 }
 assert.equal(slots,48);assert.equal(reads,3072);assert.equal(e.day,3)
 assert(wetSlots>=20&&maxRain>.3&&maxTemperature>.05&&maxHumidity>.05)
 const changed=Object.fromEntries(['moisture','cover','moss'].map(k=>[k,delta(e.map.fields[k],o.map.fields[k])]))
 for(const k of Object.keys(changed))assert(changed[k].cells>=512,k+' must retain an actual spatial response')
 assert(changed.moisture.max>.05&&changed.cover.max>.001&&changed.moss.max>.01)
 // These constraints prove what the present ecology owns, not unsupported
 // claims of evolving mature tree geometry or eroding the physical bed.
 for(const k of ['height','canopy'])assert.deepEqual(e.map.fields[k],o.map.fields[k])
 assert.deepEqual(e.points,o.points)
 assert.equal(e.navigationObstacleSource().geometryRevision,o.navigationObstacleSource().geometryRevision)
 const snapshot=copy(e.checkpoint()),sky=copy(c.checkpoint()),resume={time:firstTicks*dt,elapsed:c.elapsed,sky}
 const cold=makeWorld(copy(authored),snapshot,resume),reopened=cold.field.ecology
 assert.deepEqual(reopened.checkpoint(),e.checkpoint())
 assert.deepEqual(reopened.points,e.points)
 assert.deepEqual(cold.climate.checkpoint(),c.checkpoint())
 for(let i=firstTicks+1;i<=firstTicks+secondTicks;i++){
  const t=i*dt
  c.advance(t);cold.climate.advance(t)
  assert.equal(reopened.step(cold.climate.sampleAt),e.step(c.sampleAt))
 }
 assert.equal(e.day,4)
 assert.deepEqual(reopened.checkpoint(),e.checkpoint())
 assert.deepEqual(reopened.points,e.points)
 for(const k of ['moisture','cover','moss','sediment','canopy','height'])assert.deepEqual(reopened.map.fields[k],e.map.fields[k])
 console.log('Native Studio site-local ecology',JSON.stringify({slots,reads,wetSlots,maxRain,maxTemperature,maxHumidity,changed,day:e.day,coldReplay:true}))
})
