import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import * as T from 'three'
import {climate,spatialClimate,worldClimate} from '@travessia/engine'
import {atmosphereDome,sceneLighting,dispose} from '@travessia/engine/graphics'
import {authoredRegionLighting} from '../games/divina-comedia/src/regional-lighting.js'
import {divinaCloudProfile,divinaStormAppearance,divinaRainFogDensity} from '../games/divina-comedia/src/cloud-profile.js'
import {gameSpec as titanic} from '../games/titanic/game.js'
import {blank,makeWorld,studioSpec} from '../studio/world.js'
import {createOutdoorEnvironment,environmentDefaults,validateEnvironment} from '../studio/environment.js'
import {rainfall} from '../engine/src/weather.js'

const hours=[0,3,6,9,12,15,18,21,23.999],modes=['clear','fog','rain','storm']
const appearance={pole:0x071321,horizon:0x426679,glow:0xa5dfff,cloudDark:0x061120,cloudLight:0x50879b,starDir:[-.35,.55,-1]}
const spatialWeather={version:1,layers:[{height:70,speed:1},{height:116,speed:.55}],edgeCells:2,cumulus:true,composition:true}
const serialize=v=>{
 if(v==null||typeof v==='number'||typeof v==='boolean'||typeof v==='string')return v
 if(v.isTexture)return {version:v.version,bytes:v.image?.data?Array.from(v.image.data):null}
 if(v.toArray)return v.toArray()
 if(Array.isArray(v)||ArrayBuffer.isView(v))return Array.from(v,serialize)
}
const uniforms=u=>Object.fromEntries(Object.entries(u).map(([k,v])=>[k,serialize(v.value)]))
function receipt(scene,sky){
 const rain=scene.getObjectByName('Rain')
 const lights=scene.children.filter(o=>o.isLight).map(o=>[o.type,o.intensity,o.color?.toArray(),o.groundColor?.toArray(),o.position.toArray()])
 assert.ok(lights.every(row=>Number.isFinite(row[1]))&&Number.isFinite(scene.fog.density))
 return {lights,fog:scene.fog.color.toArray(),density:scene.fog.density,sky:uniforms(sky),rain:{visible:rain.visible,count:rain.geometry.drawRange.count,uniforms:uniforms(rain.material.uniforms)}}
}
async function actualConsumers(visit){
 for(let i=0;i<9;i++){
  const scene=new T.Scene(),sky=atmosphereDome(scene,{clouds:new T.Data3DTexture(),...appearance,...(i<8?{cloudProfile:divinaCloudProfile,stormAppearance:divinaStormAppearance,rainFogDensity:divinaRainFogDensity,spatialWeather}:{})})
  const profile=i<8?authoredRegionLighting(i,{campaign:true,canopy:true,precipitation:true,nightPrecipitation:true,fogRadiance:true}):titanic.visuals
  const {rig,applyWeather}=sceneLighting(scene,profile,{sky,quality:1})
  try{
   for(const hour of hours){
    const c=i<8?spatialClimate(climate({hour,seed:234890+i}),{seed:234890,originZ:-260*i,cell:26,frontProfile:'air-mass-v2',sky:true}):worldClimate({...titanic.world,hour})
    let t=0
    for(const mode of modes){
     c.set(mode);t+=3
     const state=i<8?{...c.update(t,5,7,t)}:{...c.update(t)}
     await visit(state,obs=>applyWeather(obs,c.skyField?.()),()=>receipt(scene,sky.uniforms))
    }
   }
  }finally{rig.dispose();sky.dispose();dispose(scene)}
 }
 const doc={...blank(),environment:{...environmentDefaults,mode:'outdoor',weather:'clear'}}
 const scene=new T.Scene(),env=createOutdoorEnvironment(scene,studioSpec,doc,undefined,32)
 try{
  for(const hour of hours)for(const weather of modes){
   const d={...doc,environment:{...doc.environment,hour,weather}},w=makeWorld(d)
   const state={...w.climate.advance(3)}
   await visit(state,obs=>env.update(3,obs),()=>receipt(scene,env.sky))
  }
 }finally{env.dispose();dispose(scene)}
}
test('native signed solar clock authority and valid weather presentation receipts are unchanged at all sampled hours/modes',async()=>{
 const hash=createHash('sha256');let count=0
 await actualConsumers((state,apply,capture)=>{
  assert.ok(state.altitude>=-1&&state.altitude<=1&&state.azimuth>=-1&&state.azimuth<=1)
  apply(state);hash.update(JSON.stringify(capture()));count++
  // Exact extrema and negative signs stay admissible in the optical port.
  for(const [altitude,azimuth] of [[-1,1],[1,-1]]){
   apply({...state,altitude,azimuth});hash.update(JSON.stringify(capture()))
  }
 })
 assert.equal(count,360)
 const digest=hash.digest('hex')
 console.log('Valid native solar receipt digest',digest)
 assert.equal(digest,'d5008fb209c3db5377691ad663633cc2a9e1f0f311293fc2d8c7c89dd489c29d')
 assert.throws(()=>validateEnvironment({...environmentDefaults,altitude:2}),/Ambiente inválido/)
})
test('finite out-of-domain solar angles fail before any native light, fog, rain, sky field or clock presentation mutation',async()=>{
 await actualConsumers((state,apply,capture)=>{
  apply(state);const before=JSON.stringify(capture())
  for(const invalid of [{altitude:1.01},{altitude:-1.01},{azimuth:1.01},{azimuth:-1.01},{altitude:1e20},{azimuth:-1e20}]){
   assert.throws(()=>apply({...state,...invalid}),/Invalid weather observation/)
   assert.equal(JSON.stringify(capture()),before)
  }
  apply(state);assert.equal(JSON.stringify(capture()),before)
 })
})
test('standalone rainfall still accepts a dry partial observation without unrelated solar channels',()=>{
 const scene=new T.Scene(),rain=rainfall(scene,0)
 try{rain({rain:0,altitude:100});assert.equal(scene.getObjectByName('Rain').visible,false)}
 finally{dispose(scene)}
})

test('rain cover allocates shelter uniforms only for participating hosts and clears stale occluders',()=>{
 const scene=new T.Scene(),rain=rainfall(scene,0)
 try{
  const state={rain:.8,time:2,day:1,windTravel:0,wind:0}
  const {material}=scene.getObjectByName('Rain'),u=material.uniforms
  rain(state,0)
  assert.equal(u.coverCount,undefined)
  const cover={x:2,y:5,z:9,halfX:4,halfZ:6,foliage:true}
  rain(state,0,[cover])
  assert.equal(material.defines.RAIN_COVER,1)
  assert.equal(u.coverCount.value,1)
  assert.deepEqual(u.coverCenter.value[0].toArray(),[2,5,9,1])
  assert.deepEqual(u.coverExtent.value[0].toArray(),[4,6])
  rain(state,0)
  assert.equal(u.coverCount.value,0)
 }finally{dispose(scene)}
})
