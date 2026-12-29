import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {atmosphereDome,sceneLighting,dispose} from '@travessia/engine/graphics'
import {climate,spatialClimate} from '@travessia/engine'
import {definePrecipitationLighting} from '../../../engine/src/weather.js'
import {authoredRegionLighting,divinePrecipitationLighting,divineNightPrecipitationLighting} from '../src/regional-lighting.js'
import {divinaCloudProfile,divinaStormAppearance,divinaRainFogDensity} from '../src/cloud-profile.js'
const near=(a,b,eps=1e-10)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`)
const mag=v=>Math.hypot(...v),color=c=>c.toArray()
function rig(precipitation,nightPrecipitation=false){
 const scene=new T.Scene(),sky=atmosphereDome(scene,{clouds:new T.Data3DTexture(),pole:0x071321,horizon:0x426679,glow:0xa5dfff,cloudDark:0x061120,cloudLight:0x50879b,starDir:[-.35,.55,-1],cloudProfile:divinaCloudProfile,stormAppearance:divinaStormAppearance,rainFogDensity:divinaRainFogDensity})
 const lighting=sceneLighting(scene,authoredRegionLighting(0,{campaign:true,precipitation,nightPrecipitation}),{sky,quality:1}),fill=scene.children.find(o=>o.isDirectionalLight&&o!==lighting.rig.sun)
 // Native local point lights stand for the independent torch/magic sources.
 const torch=new T.PointLight(0xff6f1c,13,8,1.7),magic=new T.PointLight(0x9dcfff,8,4,2);scene.add(torch,magic)
 const state=s=>{lighting.applyWeather(s);return {direct:lighting.rig.sun.intensity,ambient:lighting.rig.hemisphere.intensity,fill:fill.intensity,sky:color(sky.uniforms.pole.value),fog:color(scene.fog.color),density:scene.fog.density,water:sky.uniforms.waterLight.value,glow:color(sky.uniforms.glow.value),dir:sky.uniforms.starDir.value.toArray(),shaft:color(lighting.rig.uniforms.solarTint.value),rain:sky.uniforms.rain.value,swell:sky.uniforms.swell.value,torch:torch.intensity,magic:magic.intensity}}
 return {state,dispose:()=>dispose(scene)}
}
function states(hour){
 const c=climate({hour,daySeconds:1800,seed:41});c.set('clear');c.update(3)
 const dry={...c.state};c.set('rain')
 const drizzle={...c.update(3.6)},rain={...c.update(6)};c.set('storm')
 const storm={...c.update(9)}
 return [dry,drizzle,rain,storm].map(s=>({...s,flash:0}))
}
test('optional bounded monotonic precipitation profile and authored normal outdoor regions',()=>{
 const p=definePrecipitationLighting(divinePrecipitationLighting);assert.deepEqual(p,divinePrecipitationLighting);assert.ok(Object.isFrozen(p.rain));assert.equal(definePrecipitationLighting(undefined),undefined)
 for(const invalid of [null,{...p,version:2},{...p,rain:{...p.rain,extra:0}},{...p,rain:{...p.rain,ambient:2}},{...p,storm:{...p.storm,direct:.9}},{...p,storm:{...p.storm,fogDensity:1}}])assert.throws(()=>definePrecipitationLighting(invalid))
 for(let i=0;i<8;i++){assert.equal(authoredRegionLighting(i).precipitationLighting,undefined);assert.equal(authoredRegionLighting(i,{campaign:true,nightPrecipitation:false}).precipitationLighting,divinePrecipitationLighting)}
})
test('actual cloud/moisture-driven radiance darkens progressively; dry and night radiance unchanged, fog grows and local lights stay exact',()=>{
 const old=rig(false),next=rig(true)
 try{
  const day=states(12),night=states(0)
  const dayOld=day.map(old.state),dayNew=day.map(next.state),nightOld=night.map(old.state),nightNew=night.map(next.state)
  assert.deepEqual(dayNew[0],dayOld[0]);assert.deepEqual(nightNew[0],nightOld[0])
  for(const [series,control] of [[dayNew,dayOld],[nightNew,nightOld]])for(let i=1;i<series.length;i++){
   const a=series[i],b=control[i],prev=series[i-1]
   assert.ok(a.density>b.density&&a.density>prev.density)
   for(const k of ['dir','rain','swell','torch','magic'])assert.deepEqual(a[k],b[k],k)
  }
  for(let i=1;i<dayNew.length;i++){
   const a=dayNew[i],b=dayOld[i],prev=dayNew[i-1]
   for(const k of ['direct','ambient','fill','water'])assert.ok(a[k]<b[k]&&a[k]<prev[k],k)
   for(const k of ['sky','fog','shaft'])assert.ok(mag(a[k])<mag(b[k])&&mag(a[k])<mag(prev[k]),k)
  }
  for(let i=1;i<nightNew.length;i++)for(const k of Object.keys(nightNew[i]).filter(k=>k!=='density'))assert.deepEqual(nightNew[i][k],nightOld[i][k],k)
  console.log('Progressive native daylight radiance:',dayNew.map((a,i)=>({rain:day[i].rain,storm:day[i].storm,direct:a.direct,ambient:a.ambient,fogDensity:a.density,sky:mag(a.sky),fog:mag(a.fog)})))
 }finally{old.dispose();next.dispose()}
})
test('real regional wet/dry samples and actual flash add without dimming point lights',()=>{
 const old=rig(false),next=rig(true)
 try{
  const regional=spatialClimate(climate({hour:12,daySeconds:1800,seed:234890}),{seed:234890,z:43})
  // Profile is optional, not tied to the meteorological field recipe.
  regional.update(45);const wet={...regional.state,flash:0},dry={...wet,...regional.sampleAt(0,5),flash:0}
  const a=next.state(wet),b=next.state(dry);assert.ok(wet.rain>.35&&dry.rain===0&&a.ambient<b.ambient&&a.density>b.density)
  const clock=climate({hour:12,daySeconds:1800,seed:41});clock.set('storm')
  let flash;for(let t=3;t<45;t+=.02){const s=clock.update(t);if(s.flash>.3){flash={...s};break}}
  assert.ok(flash);const calm={...flash,flash:0},base=old.state(calm),baseFlash=old.state(flash),candidate=next.state(calm),candidateFlash=next.state(flash)
  for(const k of ['direct','ambient','water'])near(baseFlash[k]-base[k],candidateFlash[k]-candidate[k])
  for(let i=0;i<3;i++)near(baseFlash.fog[i]-base.fog[i],candidateFlash.fog[i]-candidate.fog[i])
  assert.equal(candidateFlash.density,candidate.density);assert.equal(candidateFlash.torch,13);assert.equal(candidateFlash.magic,8)
 }finally{old.dispose();next.dispose()}
})

test('independent optional night grade preserves approved daytime and dry moon, clouds darken night continuously without weakening local lights or flash',()=>{
 const p=definePrecipitationLighting(divineNightPrecipitationLighting)
 assert.deepEqual(p,divineNightPrecipitationLighting);assert.ok(Object.isFrozen(p.night.rain))
 for(const invalid of [{...p,night:null},{...p,night:{...p.night,rain:{...p.night.rain,fogDensity:1}}},{...p,night:{...p.night,storm:{...p.night.storm,direct:.9}}}])assert.throws(()=>definePrecipitationLighting(invalid))
 for(let i=0;i<8;i++)assert.equal(authoredRegionLighting(i,{campaign:true}).precipitationLighting,divineNightPrecipitationLighting)
 const old=rig(true),next=rig(true,true)
 try{
  const day=states(12),night=states(0)
  for(const s of day)assert.deepEqual(old.state(s),next.state(s),'approved daylight exact')
  const base=night.map(old.state),candidate=night.map(next.state)
  assert.deepEqual(base[0],candidate[0],'dry full moon exact')
  for(let i=1;i<candidate.length;i++){
   const a=candidate[i],b=base[i]
   for(const k of ['density','dir','rain','swell','torch','magic'])assert.deepEqual(a[k],b[k],k)
   for(const k of ['direct','ambient','fill','water'])assert.ok(a[k]<b[k],k)
   for(const k of ['sky','fog','glow','shaft'])assert.ok(mag(a[k])<mag(b[k]),k)
  }
  // Night-to-night monotonic at meaningful precipitation intensities.
  for(let i=2;i<candidate.length;i++){
   const a=candidate[i],before=candidate[i-1]
   for(const k of ['direct','ambient','fill','water'])assert.ok(a[k]<before[k],k)
   for(const k of ['sky','fog','glow','shaft'])assert.ok(mag(a[k])<mag(before[k]),k)
  }
  const clock=climate({hour:0,daySeconds:1800,seed:41});clock.set('storm')
  let flash;for(let t=3;t<45;t+=.02){const s=clock.update(t);if(s.flash>.3){flash={...s};break}}
  assert.ok(flash);const calm={...flash,flash:0},a=old.state(calm),b=old.state(flash),c=next.state(calm),d=next.state(flash)
  for(const k of ['direct','ambient','water'])near(b[k]-a[k],d[k]-c[k])
  for(let i=0;i<3;i++){near(b.fog[i]-a.fog[i],d.fog[i]-c.fog[i]);near(b.glow[i]-a.glow[i],d.glow[i]-c.glow[i])}
  assert.equal(d.torch,13);assert.equal(d.magic,8);assert.equal(b.density,d.density)
  console.log('Native night precipitation radiance',candidate.map((r,i)=>({rain:night[i].rain,storm:night[i].storm,direct:r.direct,ambient:r.ambient,sky:mag(r.sky),fog:mag(r.fog),moon:mag(r.glow)})))
 }finally{old.dispose();next.dispose()}
})
