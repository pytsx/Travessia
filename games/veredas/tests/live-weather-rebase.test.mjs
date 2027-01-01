import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import * as T from '@travessia/engine/three'
import {rainfall} from '@travessia/engine/graphics'

const forced=process.env.TRAVESSIA_WEATHER_REBASE_FORCED_TEST==='1'
const previousDocument=Object.getOwnPropertyDescriptor(globalThis,'document')
if(forced){
 // Native authored scene admission before the real edition module loads.
 const {schema}=await import('../schema.js')
 const authored=schema.initial();authored.terrain.seed=41;authored.terrain.weather='storm'
 Object.defineProperty(globalThis,'document',{configurable:true,value:{
  getElementById(id){return id==='travessia-scene'?{textContent:JSON.stringify(authored)}:null}
 }})
}
const {farm,weatherGrid}=await import('../src/farming.js')
const {generate}=await import('../src/world.js')
const {edition}=await import('../src/edition.js')
if(forced){if(previousDocument)Object.defineProperty(globalThis,'document',previousDocument);else delete globalThis.document}
const seed=41,eps=1e-10
const near=(a,b)=>assert.ok(Math.abs(a-b)<=eps*Math.max(1,Math.abs(a),Math.abs(b)),a+' != '+b)
const physical=['rain','fog','storm','wind','windX','windZ','windScale','temperature','humidity','pressure','cloud','gust','day','twilight','altitude','azimuth','swell','flash','thunder']
function stateOf(grid){return {...grid.state,origin:[grid.originX,grid.originZ],handoff:grid.handoff?.()}}
async function journey(climatologyKey){
 const g=await farm(generate(seed,{climatologyKey})),w=g.world
 const scene=new T.Scene(),rain=rainfall(scene,0),drops=scene.children.find(o=>o.name==='Rain')
 let cold
 try{
  await g.settle()
  const step=async(dx=0,dz=0)=>{
   g.update();if(w.backlog)await g.settle()
   if(!w.step(dx,dz)){await g.settle();assert(w.step(dx,dz))}
   return g.weather()
  }
  for(let i=0;i<(forced?1200:2400);i++)await step()
  let before=stateOf(g.weather()),crossings=0
  for(const sign of [1,-1]){
   let crossed=false
   for(let i=0;i<1400;i++){
    const live=await step(0,sign*.05),s=live.state,origin=[live.originX,live.originZ]
    if(origin.some((v,k)=>v!==before.origin[k])){
     crossed=true;crossings++
     const wet=before.rain>.005&&s.rain>.005
     if(forced||climatologyKey||crossings===1)assert(wet,'actual rainy presentation required')
     else assert(s.rain<=.005&&before.rain<=.005,'actual legacy return is dry')
     const dt=s.time-before.time
     // Native integrator equations; exact committed phase, no tolerance
     // permitting a shifted rain volume or a second elapsed tick.
     assert.equal(s.windTravelX,before.windTravelX+dt*s.windX)
     assert.equal(s.windTravelZ,before.windTravelZ+dt*s.windZ)
     assert.equal(s.windTravel,before.windTravel+dt*s.windScale)
     near(dt,1/60)
     rain(before,before.flash);const old=drops.material.uniforms.travelXZ.value.clone()
     rain(s,s.flash);assert.equal(drops.visible,wet)
     if(wet){const next=drops.material.uniforms.travelXZ.value
       near(next.x-old.x,2.068*dt*s.windX);near(next.y-old.y,2.068*dt*s.windZ)}
     const expected=weatherGrid(seed,live.originX,live.originZ,16,w.land.climatology?.recipe??null)
     expected.update(w.data.tick,w.player.x,w.player.z)
     for(const key of physical)near(s[key],expected.state[key])
     const receipt=stateOf(live),second=stateOf(g.weather())
     assert.deepEqual(second,receipt)
     if(forced){
      assert.equal(edition.terrain.weather,'storm');assert.equal(s.mode,'storm')
      assert.equal(receipt.handoff.checkpoint.base.transition,before.handoff.checkpoint.base.transition)
      assert.deepEqual(receipt.handoff.checkpoint.base.source,before.handoff.checkpoint.base.source)
     }
     before=receipt;break
    }
    before=stateOf(live)
   }
   assert.equal(crossed,true,'native KCC crosses aligned observation threshold')
  }
  assert.equal(crossings,2)
  // No new persistence schema: ordinary cold reopening still derives the
  // local weather from exact world time, not a serialized transient grid.
  const saved=w.snapshot();cold=await farm(structuredClone(saved));await cold.settle()
  assert.deepEqual(cold.world.snapshot(),saved)
  const live=cold.weather(),fresh=weatherGrid(seed,live.originX,live.originZ,16,cold.world.land.climatology?.recipe??null)
  assert.deepEqual(Object.keys(fresh),['originX','originZ','source','state','update'])
  fresh.update(saved.tick,cold.world.player.x,cold.world.player.z)
  assert.deepEqual(live.state,fresh.state)
  const prior={...fresh.state},receipt=fresh.handoff?.()
  assert.throws(()=>fresh.update(NaN));assert.throws(()=>fresh.update(saved.tick-1))
  assert.deepEqual(fresh.state,prior);assert.deepEqual(fresh.handoff?.(),receipt)
 }finally{drops.geometry.dispose();drops.material.dispose();cold?.world.dispose();w.dispose()}
}
if(forced){
 test('actual authored storm survives both live observation regrids and ordinary cold reload',()=>journey(null))
}else{
 test('actual regional Veredas rain phase is continuous across both native KCC regrids',()=>journey('regional-v1'))
 test('ordinary legacy Veredas rain phase is continuous across both native KCC regrids',()=>journey(null))
 test('native authored forced-weather edition regrid',()=>{
  const cwd=fileURLToPath(new URL('../../../',import.meta.url))
  execFileSync(process.execPath,['--import','./tools/test-physics.mjs','--test','games/veredas/tests/live-weather-rebase.test.mjs'],{
   cwd,env:{...process.env,TRAVESSIA_WEATHER_REBASE_FORCED_TEST:'1'},stdio:'pipe',timeout:60000
  })
 })
}
