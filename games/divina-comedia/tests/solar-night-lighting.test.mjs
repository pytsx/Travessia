import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {atmosphereDome,sceneLighting,dispose} from '@travessia/engine/graphics'
import {climate} from '@travessia/engine'
import {defineNightLighting} from '../../../engine/src/weather.js'
import {authoredRegionLighting,selvaNightLighting} from '../src/regional-lighting.js'
import {divinaCloudProfile,divinaStormAppearance,divinaRainFogDensity} from '../src/cloud-profile.js'
const near=(a,b,epsilon=1e-10)=>assert.ok(Math.abs(a-b)<epsilon,`${a} != ${b}`)
const color=c=>c.toArray(),magnitude=c=>Math.hypot(...c)
function rig(campaign){
 const scene=new T.Scene(),sky=atmosphereDome(scene,{clouds:new T.Data3DTexture(),pole:0x071321,horizon:0x426679,glow:0xa5dfff,cloudDark:0x061120,cloudLight:0x50879b,starDir:[-.35,.55,-1],cloudProfile:divinaCloudProfile,stormAppearance:divinaStormAppearance,rainFogDensity:divinaRainFogDensity})
 const lighting=sceneLighting(scene,authoredRegionLighting(0,{campaign,precipitation:false}),{sky,quality:1}),fill=scene.children.filter(o=>o.isDirectionalLight).find(o=>o!==lighting.rig.sun)
 const torch=new T.PointLight(0xff6f1c,13,8,1.7);scene.add(torch)
 const state=s=>{lighting.applyWeather(s);return {direct:lighting.rig.sun.intensity,ambient:lighting.rig.hemisphere.intensity,fill:fill.intensity,water:sky.uniforms.waterLight.value,fog:color(scene.fog.color),density:scene.fog.density,sky:color(sky.uniforms.pole.value),glow:color(sky.uniforms.glow.value),dir:sky.uniforms.starDir.value.toArray(),shaft:color(lighting.rig.uniforms.solarTint.value),night:sky.uniforms.night.value,clouds:sky.uniforms.cloudCover.value,torch:torch.intensity}}
 return {state,dispose:()=>dispose(scene)}
}
const at=hour=>({...climate({hour,daySeconds:1800,seed:234890}).state})
test('optional deep night profile is validated, applies to actual Selva campaign only, legacy untouched',()=>{
 assert.deepEqual(defineNightLighting(selvaNightLighting),selvaNightLighting);assert.equal(defineNightLighting(undefined),undefined)
 for(const invalid of [null,{...selvaNightLighting,extra:0},{...selvaNightLighting,direct:2},{...selvaNightLighting,ambient:-1},{...selvaNightLighting,solarElevationExponent:Infinity},{...selvaNightLighting,version:2}])assert.throws(()=>defineNightLighting(invalid))
 assert.equal(authoredRegionLighting(0).nightLighting,undefined)
 for(let i=1;i<8;i++)assert.equal(authoredRegionLighting(i,{campaign:true}).nightLighting,undefined)
})
test('native weather radiance follows actual solar altitude, noon exact, twilight continuous and moon disk/torch retained',()=>{
 const old=rig(false),next=rig(true)
 try{
  assert.deepEqual(old.state(at(12)),next.state(at(12)),'full solar altitude exact')
  const legacy=old.state(at(0)),night=next.state(at(0))
  near(night.direct/legacy.direct,.25);near(night.ambient/legacy.ambient,.12);near(night.fill/legacy.fill,.08);near(night.water/legacy.water,.20)
  near(magnitude(night.sky)/magnitude(legacy.sky),.45);near(magnitude(night.fog)/magnitude(legacy.fog),.30)
  near(magnitude(night.shaft)/magnitude(legacy.shaft),.25)
  assert.deepEqual(night.glow,legacy.glow);assert.deepEqual(night.dir,legacy.dir);assert.equal(night.clouds,legacy.clouds);assert.equal(night.density,legacy.density);assert.equal(night.torch,13)
  const sunrise=next.state(at(7)),morning=next.state(at(9)),noon=next.state(at(12)),afternoon=next.state(at(15)),sunset=next.state(at(17))
  assert.ok(sunrise.direct<morning.direct&&morning.direct<noon.direct&&noon.direct>afternoon.direct&&afternoon.direct>sunset.direct)
  near(morning.direct,afternoon.direct);assert.notDeepEqual(morning.dir,afternoon.dir)
  const before=next.state(at(5.9999)),edge=next.state(at(6)),after=next.state(at(6.0001))
  assert.equal(edge.direct,0);assert.ok(before.direct<1e-5&&after.direct<1e-5)
  assert.ok(Math.abs(before.ambient-after.ambient)<.001&&Math.abs(before.fill-after.fill)<.001)
  console.log('Selva actual night direct/hemi/fill', [legacy.direct,legacy.ambient,legacy.fill], '→',[night.direct,night.ambient,night.fill], 'solar elevation',[sunrise.direct,morning.direct,noon.direct,afternoon.direct,sunset.direct])
 }finally{old.dispose();next.dispose()}
})
test('storm lightning additions stay exact, atmospheric density and native weather unchanged',()=>{
 const old=rig(false),next=rig(true),storm=climate({hour:1,daySeconds:1800,seed:234890});storm.set('storm')
 let flash;for(let t=3;t<45;t+=.02){const state=storm.update(t);if(state.flash>.3){flash={...state};break}}
 assert.ok(flash);const calm={...flash,flash:0}
 try{
  const a=old.state(calm),b=old.state(flash),c=next.state(calm),d=next.state(flash)
  for(const key of ['direct','ambient','water'])near(b[key]-a[key],d[key]-c[key])
  for(let i=0;i<3;i++)near(b.fog[i]-a.fog[i],d.fog[i]-c.fog[i])
  assert.equal(a.density,c.density);assert.equal(b.density,d.density);assert.equal(b.clouds,d.clouds);assert.deepEqual(b.glow,d.glow);assert.equal(d.torch,13)
 }finally{old.dispose();next.dispose()}
})
