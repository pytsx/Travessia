import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {worldClimate,climate,spatialClimate} from '@travessia/engine'
import {atmosphereDome,sceneLighting,dispose} from '@travessia/engine/graphics'
import {rainfall} from '../engine/src/weather.js'
import {authoredRegionLighting} from '../games/divina-comedia/src/regional-lighting.js'
import {divinaCloudProfile,divinaStormAppearance,divinaRainFogDensity} from '../games/divina-comedia/src/cloud-profile.js'
import {gameSpec as titanic} from '../games/titanic/game.js'
import {blank,makeWorld,studioSpec} from '../studio/world.js'
import {createOutdoorEnvironment,environmentDefaults} from '../studio/environment.js'
import {farm} from '../games/veredas/src/farming.js'
import {generate} from '../games/veredas/src/world.js'
const appearance={
 pole:0x071321,horizon:0x426679,glow:0xa5dfff,cloudDark:0x061120,cloudLight:0x50879b,starDir:[-.35,.55,-1],
}
const spatialWeather={version:1,layers:[{height:70,speed:1},{height:116,speed:.55}],edgeCells:2,cumulus:true,composition:true}
function read(v){
 if(v===null||typeof v==='number'||typeof v==='boolean'||typeof v==='string')return v
 if(v?.isTexture)return {version:v.version,bytes:v.image?.data?.slice?.()}
 if(v?.toArray)return v.toArray()
 if(Array.isArray(v))return v.map(read)
 if(ArrayBuffer.isView(v))return v.slice()
}
const uniforms=u=>Object.fromEntries(Object.entries(u).map(([k,v])=>[k,read(v.value)]))
const rainReceipt=scene=>{
 const r=scene.getObjectByName('Rain')
 return {visible:r.visible,count:r.geometry.drawRange.count,uniforms:uniforms(r.material.uniforms)}
}
const receipt=(scene,sky)=>({fog:scene.fog.color.toArray(),density:scene.fog.density,lights:scene.children.filter(x=>x.isLight).map(o=>[o.type,o.intensity,o.color?.toArray(),o.groundColor?.toArray(),o.position.toArray()]),sky:uniforms(sky),rain:rainReceipt(scene)})
function badStates(s){
 return [
  {...s,fog:2},{...s,rain:4},{...s,storm:-1},{...s,day:NaN},{...s,twilight:null},
  {...s,altitude:NaN},{...s,azimuth:Infinity},{...s,swell:0},{...s,windTravel:Infinity},
  {...s,time:NaN},{...s,flash:2},
  ...(s.spatial?[{...s,cloud:2},{...s,windX:null},{...s,windTravelZ:1e100}]:[{...s,wind:null}]),
 ]
}
const nativeClock=i=>spatialClimate(climate({hour:9+i,seed:234890+i}),{seed:234890,originZ:-260*i,cell:26,frontProfile:'air-mass-v2',sky:true})
test('all eight authored Divina lighting profiles reject damaged climate observation before light, fog, sky field or rain mutates; valid retry matches',()=>{
 for(let i=0;i<8;i++){
  const scene=new T.Scene(),sky=atmosphereDome(scene,{clouds:new T.Data3DTexture(),...appearance,cloudProfile:divinaCloudProfile,stormAppearance:divinaStormAppearance,rainFogDensity:divinaRainFogDensity,spatialWeather})
  const {rig,applyWeather}=sceneLighting(scene,authoredRegionLighting(i,{campaign:true,canopy:true,precipitation:true,nightPrecipitation:true,fogRadiance:true}),{sky,quality:1})
  const c=nativeClock(i)
  try{
   c.set('storm');const s={...c.update(3,5,7,3)}
   applyWeather(s,c.skyField())
   const before=receipt(scene,sky.uniforms),sun=rig.sun,field=sky.uniforms.spatialSkyField.value
   c.update(3.25,5,7,3.25)
   for(const bad of badStates(s)){
    // Source revision has changed; invalid state must not upload it either.
    assert.throws(()=>applyWeather(bad,c.skyField()),/Invalid weather observation/)
    assert.deepEqual(receipt(scene,sky.uniforms),before)
    assert.equal(rig.sun,sun);assert.equal(sky.uniforms.spatialSkyField.value,field)
   }
   applyWeather(c.state,c.skyField());const valid=receipt(scene,sky.uniforms)
   assert.equal(valid.rain.count,6000);assert.notDeepEqual(valid,before)
   applyWeather(c.state,c.skyField());assert.deepEqual(receipt(scene,sky.uniforms),valid)
  }finally{rig.dispose();sky.dispose();dispose(scene)}
 }
})
test('Titanic scalar lighting and reduced-motion policy preserve valid rain while rejecting broken observations',()=>{
 const previous=globalThis.matchMedia
 for(const reduced of [false,true]){
  globalThis.matchMedia=()=>({matches:reduced})
  const scene=new T.Scene(),sky=atmosphereDome(scene,{clouds:new T.Data3DTexture(),pole:0x030a20,horizon:0x447696,glow:0xe2f6ff,cloudDark:0x080d1c,cloudLight:0x305379,starDir:[.045,.365,-1],night:1,cover:.52,offset:.48})
  const {rig,applyWeather}=sceneLighting(scene,titanic.visuals,{sky})
  const c=worldClimate(titanic.world);c.set('storm')
  try{
   const s={...c.update(3)};applyWeather(s);const before=receipt(scene,sky.uniforms)
   for(const bad of badStates(s)){
    if(reduced&&bad.flash===2)continue // policy explicitly does not consume flash
    assert.throws(()=>applyWeather(bad),/Invalid weather observation/);assert.deepEqual(receipt(scene,sky.uniforms),before)
   }
   if(reduced){applyWeather({...s,flash:NaN});assert.deepEqual(receipt(scene,sky.uniforms),before)}
   c.set('clear');applyWeather(c.update(6));assert.equal(rainReceipt(scene).visible,false)
   applyWeather(s);assert.deepEqual(receipt(scene,sky.uniforms),before)
  }finally{rig.dispose();sky.dispose();dispose(scene);globalThis.matchMedia=previous}
 }
})
test('Studio outdoor native host rejects faulty weather before changing scene and resumes same authored mode; Veredas rainfall direct source rejects overflow at all qualities',async()=>{
 const doc={...blank(),environment:{...environmentDefaults,mode:'outdoor',weather:'storm'}},world=makeWorld(doc),scene=new T.Scene()
 const env=createOutdoorEnvironment(scene,studioSpec,doc,undefined,32)
 try{
  const s={...world.climate.advance(3)};env.update(3,s);const before=receipt(scene,env.sky)
  for(const bad of badStates(s)){
   assert.throws(()=>env.update(3,bad),/Invalid weather observation/)
   assert.deepEqual(receipt(scene,env.sky),before)
  }
  env.update(3,s);assert.deepEqual(receipt(scene,env.sky),before)
 }finally{env.dispose();dispose(scene)}
 const g=await farm(generate(4172))
 try{
  await g.settle();let s
  for(let tick=0;tick<=14400;tick+=240){g.world.data.tick=tick;const w=g.weather().state;if(w.rain>.05){s={...w};break}}
  assert.ok(s)
  for(const q of [0,1,2]){
   const scene=new T.Scene(),draw=rainfall(scene,q)
   try{
    draw(s,s.flash);const before=rainReceipt(scene),r=scene.getObjectByName('Rain'),v=r.geometry.attributes.position.count
    assert.ok(before.count<=v)
    for(const [bad,flash] of [[{...s,rain:4},s.flash],[{...s,time:NaN},s.flash],[{...s,windX:null},s.flash],[s,2],[{...s,windTravelZ:1e100},s.flash]]){
     assert.throws(()=>draw(bad,flash),/Invalid rain observation/);assert.deepEqual(rainReceipt(scene),before)
    }
    draw({rain:0});assert.equal(r.visible,false) // legacy dry partial input
    draw(s,s.flash);assert.deepEqual(rainReceipt(scene),before)
   }finally{dispose(scene)}
  }
 }finally{g.world.dispose()}
})
