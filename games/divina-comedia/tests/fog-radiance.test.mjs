import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {atmosphereDome,sceneLighting,dispose} from '@travessia/engine/graphics'
import {climate,spatialClimate} from '@travessia/engine'
import {defineFogRadiance,fogSolarRadiance} from '../../../engine/src/weather.js'
import {authoredRegionLighting,selvaFogRadiance,colors} from '../src/regional-lighting.js'
import {divinaCloudProfile,divinaStormAppearance,divinaRainFogDensity} from '../src/cloud-profile.js'
import {gameSpec as titanic} from '../../titanic/game.js'
const rgb=c=>c.toArray(),lum=c=>c[0]*.2126+c[1]*.7152+c[2]*.0722
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} != ${b}`)
function rig(profile,skyProfile={}){
 const scene=new T.Scene(),sky=atmosphereDome(scene,{clouds:new T.Data3DTexture(),pole:0x071321,horizon:0x426679,glow:0xa5dfff,cloudDark:0x061120,cloudLight:0x50879b,starDir:[-.35,.55,-1],...skyProfile})
 const lighting=sceneLighting(scene,profile,{sky,quality:1}),fill=scene.children.find(o=>o.isDirectionalLight&&o!==lighting.rig.sun)
 const torch=new T.PointLight(0xff6f1c,13,8,1.7);scene.add(torch)
 return {sample:s=>{lighting.applyWeather(s);const u=sky.uniforms;return {fog:rgb(scene.fog.color),density:scene.fog.density,direct:lighting.rig.sun.intensity,ambient:lighting.rig.hemisphere.intensity,fill:fill.intensity,glow:rgb(u.glow.value),water:u.waterLight.value,dir:u.starDir.value.toArray(),shaft:rgb(lighting.rig.uniforms.solarTint.value),rain:u.rain.value,clouds:u.cloudCover.value,pole:rgb(u.pole.value),horizon:rgb(u.horizon.value),torch:torch.intensity}},dispose:()=>dispose(scene)}
}
const divinaSky={cloudProfile:divinaCloudProfile,stormAppearance:divinaStormAppearance,rainFogDensity:divinaRainFogDensity}
const at=(hour,mode='clear')=>{const c=climate({hour:hour-3*24/1800,daySeconds:1800,seed:41});c.set(mode);return {...c.update(3),flash:0}}
const invariant=['density','direct','ambient','fill','glow','water','dir','shaft','rain','clouds','torch']
test('fog radiance recipe is bounded, optional and neutral under high sun/night; only Selva campaign opts in',()=>{
 const p=defineFogRadiance(selvaFogRadiance)
 assert.deepEqual(p,selvaFogRadiance);assert.ok(Object.isFrozen(p));assert.equal(defineFogRadiance(undefined),undefined)
 for(const invalid of [null,{...p,extra:true},{...p,version:2},{...p,recoveryElevation:0},{...p,recoveryElevation:Infinity},{...p,lowSunAttenuation:-1},{...p,lowSunAttenuation:1.01},{...p,matchSkyEnvelope:1}])assert.throws(()=>defineFogRadiance(invalid))
 assert.equal(fogSolarRadiance(undefined,.8,.12),1);assert.equal(fogSolarRadiance(p,0,-1),1);assert.equal(fogSolarRadiance(p,1,1),1)
 for(let i=0;i<=2400;i++){const s=at(i/100),gain=fogSolarRadiance(p,s.day,s.altitude);assert.ok(gain>=1-p.lowSunAttenuation&&gain<=1)}
 assert.equal(authoredRegionLighting(0).fogRadiance,undefined)
 assert.equal(authoredRegionLighting(0,{campaign:true,fogRadiance:false}).fogRadiance,undefined)
 assert.equal(authoredRegionLighting(0,{campaign:true}).fogRadiance,selvaFogRadiance)
 for(let i=1;i<8;i++)assert.equal(authoredRegionLighting(i,{campaign:true}).fogRadiance,undefined)
 assert.equal(titanic.visuals.fogRadiance,undefined)
})
test('actual weather rig: warm twilight haze follows diffuse solar envelope, opacity and all direct light energy unchanged',()=>{
 const old=rig(authoredRegionLighting(0,{campaign:true,fogRadiance:false}),divinaSky),next=rig(authoredRegionLighting(0,{campaign:true}),divinaSky)
 try{
  for(const hour of [0,12])assert.deepEqual(next.sample(at(hour)),old.sample(at(hour)),'clear night/noon exact')
  for(const hour of [5.5,6,6.5,7,8,16,17,17.5,18,18.5]){
   const s=at(hour),a=old.sample(s),b=next.sample(s),gain=fogSolarRadiance(selvaFogRadiance,s.day,s.altitude)
   for(const key of invariant)assert.deepEqual(a[key],b[key],key)
   for(let i=0;i<3;i++)near(b.fog[i],a.fog[i]*gain)
   assert.ok(lum(b.fog)<lum(a.fog))
   if([6.5,17.5].includes(hour))assert.ok(lum(b.fog)<lum(a.fog)*.60)
   console.log('Fog solar',hour,'gain',gain,'luminance',lum(a.fog),'→',lum(b.fog))
  }
  // A continuous solar clock must not introduce an opacity or color jump.
  let previous=next.sample(at(4.5))
  for(let i=451;i<=810;i++){const b=next.sample(at(i/100));assert.ok(Math.abs(lum(b.fog)-lum(previous.fog))<.01);assert.equal(b.density,previous.density);previous=b}
 }finally{old.dispose();next.dispose()}
})
test('actual rain/fog/storm use the sky envelope, preserve density and lightning increments exactly',()=>{
 const old=rig(authoredRegionLighting(0,{campaign:true,fogRadiance:false}),divinaSky),next=rig(authoredRegionLighting(0,{campaign:true}),divinaSky)
 try{
  for(const hour of [0,6.5,12,17.5])for(const mode of ['fog','rain','storm']){
   const s=at(hour,mode),a=old.sample(s),b=next.sample(s)
   for(const key of invariant)assert.deepEqual(a[key],b[key],key)
   assert.ok(b.fog.every(v=>Number.isFinite(v)&&v>=0))
   if(hour===0||hour===12)assert.deepEqual(b,a,'approved endpoint exact')
   else if(mode==='rain'||mode==='storm'){
    // During the low-sun transition a closed sky pulls the fog chroma
    // toward existing cool haze instead of independent amber warmth.
    const haze=new T.Color(0xb2c9da).toArray(),norm=x=>x.map(v=>v/lum(x)),h=norm(haze)
    const error=x=>Math.hypot(...norm(x).map((v,i)=>v-h[i]))
    assert.ok(error(b.fog)<=error(a.fog)+1e-10)
   }
   if(mode==='storm'){
    const flash={...s,flash:.85},af=old.sample(flash),bf=next.sample(flash)
    for(let i=0;i<3;i++)near(af.fog[i]-a.fog[i],bf.fog[i]-b.fog[i])
    for(const key of ['direct','ambient','water'])near(af[key]-a[key],bf[key]-b[key])
    assert.equal(bf.density,b.density);assert.equal(bf.torch,b.torch)
   }
  }
  const real=spatialClimate(climate({hour:6.5,daySeconds:1800,seed:234890}),{seed:234890,z:43});real.update(45)
  const s={...real.state,flash:0},a=old.sample(s),b=next.sample(s)
  for(const key of invariant)assert.deepEqual(a[key],b[key],key)
  assert.ok(lum(b.fog)<lum(a.fog));assert.equal(s.spatial,true)
 }finally{old.dispose();next.dispose()}
})
test('Aqueronte, Jardim and Titanic retain exactly the existing default atmosphere',()=>{
 for(const i of [1,5]){
  const old=rig(authoredRegionLighting(i,{campaign:true,fogRadiance:false}),divinaSky),next=rig(authoredRegionLighting(i,{campaign:true}),divinaSky)
  try{for(const hour of [0,6.5,12,17.5])for(const mode of ['clear','rain','storm'])assert.deepEqual(next.sample(at(hour,mode)),old.sample(at(hour,mode)))}finally{old.dispose();next.dispose()}
 }
 const seaSky={pole:0x030a20,horizon:0x447696,glow:0xe2f6ff,cloudDark:0x080d1c,cloudLight:0x305379,starDir:[.045,.365,-1]}
 const old=rig(titanic.visuals,seaSky),next=rig({...titanic.visuals,fogRadiance:undefined},seaSky)
 try{for(const hour of [0,6.5,12,17.5])for(const mode of ['clear','rain','storm'])assert.deepEqual(next.sample(at(hour,mode)),old.sample(at(hour,mode)))}finally{old.dispose();next.dispose()}
})
