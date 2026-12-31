import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {atmosphereDome} from '../engine/src/sky.js'
import {daylight} from '../engine/src/daylight.js'
import {configureAtmosphereOptics} from '../engine/src/layered-fog.js'
import {sampleFogSkyTransfer} from '../engine/src/fog-sky-radiance.js'
import {waterSurface} from '../engine/src/water.js'
import {waves} from '../engine/src/waves.js'
import {waveTexture} from '../engine/src/ripples.js'

const rgb=(c)=>c.toArray()
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,`${a} != ${b}`)
const shader=(m)=>({uniforms:m.uniforms??{},vertexShader:m.vertexShader??T.ShaderLib.standard.vertexShader,fragmentShader:m.fragmentShader??T.ShaderLib.standard.fragmentShader})
test('finite solar path contributes once, converges to terminal sky path, transition suppresses only fog portion',()=>{
 const source=[.04,.05,.07],local=[.2,.23,.25],finite=[.008,.012,.017],surface=[.1,.08,.06],veil=[.12,.11,.13]
 for(const a of [0,.001,.1,.4,.8,.98,.9999,1])for(const m of [0,.3,1]){
  const T=1-a,withSolar=sampleFogSkyTransfer(local,source.map((v,i)=>v+finite[i]),a,m,veil),noSolar=sampleFogSkyTransfer(local,source,a,m,veil)
  withSolar.forEach((v,i)=>{
   const final=(surface[i]+finite[i])*T+v*a
   const base=surface[i]*T+noSolar[i]*a
   near(final-base,finite[i]*(1-a*m))
   if(a===1)near(final,(source[i]+finite[i])*(1-m)+veil[i]*m)
  })
 }
})
test('daylight native, vertex canopy and water reuse solarMist with exact shared boundary',()=>{
 const scene=new T.Scene();configureAtmosphereOptics(scene,'column-v1');scene.fog=new T.FogExp2(0x334455,.05)
 const clouds=new T.Data3DTexture(),sky=atmosphereDome(scene,{clouds,pole:0x223344,horizon:0x334455,glow:0xabcdef,cloudDark:0x223355,cloudLight:0x667788,starDir:[0,.5,-1]})
 const rig=daylight(scene,{sky:sky.uniforms,quality:1}),native=new T.MeshStandardMaterial(),canopy=new T.MeshStandardMaterial(),additive=new T.MeshStandardMaterial({blending:T.AdditiveBlending})
 canopy.userData.vertexDaylight=true
 const ripples=waveTexture(),geometry=new T.PlaneGeometry(2,2).rotateX(-Math.PI/2);geometry.setAttribute('depth',new T.BufferAttribute(new Float32Array(4).fill(1),1))
 const water=waterSurface(scene,{geometry,sky:sky.uniforms,ripples,field:waves([[1,0,2,.1]]),deep:0x123456,shallow:0x456789})
 try{
  for(const m of [native,canopy,additive,water.mesh.material,scene.children.find(o=>o.material?.userData.sky).material])rig.bindMaterial(m)
  const a=shader(native),b=shader(canopy),c=shader(additive),w=shader(water.mesh.material),h=shader(scene.children.find(o=>o.material?.userData.sky).material)
  native.onBeforeCompile(a,{});canopy.onBeforeCompile(b,{});additive.onBeforeCompile(c,{});water.mesh.material.onBeforeCompile(w,{});scene.children.find(o=>o.material?.userData.sky).material.onBeforeCompile(h,{})
  assert.equal(a.uniforms.solarMist.value,rig.fog.texture);assert.equal(b.uniforms.solarMist.value,rig.fog.texture);assert.equal(w.uniforms.solarMist.value,rig.fog.texture)
  assert.match(a.fragmentShader,/solarFogPath=solarPathSample\(gl_FragCoord.xy\*solarPixel\)/)
  assert.match(a.fragmentShader,/sky\+=solarPathRadiance\(solarFogPath,(?:vFogDepth|amount>0\.\?vFogDepth:0\.)\)/)
  assert.match(a.fragmentShader,/gl_FragColor.rgb\+=solarPathRadiance\(solarFogPath,vFogDepth\)/)
  assert.equal((a.fragmentShader.match(/textureLod\(solarMist,/g)??[]).length,1)
  assert.match(b.vertexShader,/canopySolarPath=solarPathSample/)
  assert.match(b.vertexShader,/canopySolarBoundary=solarPathRadiance\(canopySolarPath,solarRange\)/)
  assert.match(b.fragmentShader,/sky\+=canopy.rgb/)
  assert.doesNotMatch(c.fragmentShader,/solarFogPath|canopySolarBoundary/)
  assert.match(w.fragmentShader,/waterSolarPath=solarPathSample/)
  assert.match(w.fragmentShader,/sky\+=solarPathRadiance\(waterSolarPath,1\.\/gl_FragCoord.w\)/)
  assert.match(w.fragmentShader,/solarPathRadiance\(waterSolarPath,1\.\/gl_FragCoord.w\)\*\(fogSkyEnabled>\.5&&true\?1.-waterMist:1\.\)/)
  assert.equal((w.fragmentShader.match(/textureLod\(solarMist,/g)??[]).length,1)
  assert.match(h.fragmentShader,/\(1\.-transitionMist\)\*airlight\(solarRange\)/)
  for(const s of [a,b,w,h])assert.equal((s.fragmentShader.match(/uniform sampler2D solarMist;/g)??[]).length,1)
 }finally{rig.dispose();native.dispose();canopy.dispose();additive.dispose();water.dispose();sky.dispose();clouds.dispose();ripples.dispose()}
})

test('unlit fog materials receive the shared solar path only, preserve direct shading/shadow policy and explicit fog opt-out',()=>{
 const s=new T.Scene();configureAtmosphereOptics(s,'column-v1');s.fog=new T.FogExp2(0x334455,.05)
 const clouds=new T.Data3DTexture(),sky=atmosphereDome(s,{clouds,pole:0x223344,horizon:0x334455,glow:0xabcdef,cloudDark:0x223355,cloudLight:0x667788,starDir:[0,.5,-1]})
 const rig=daylight(s,{sky:sky.uniforms,quality:1}),b=new T.MeshBasicMaterial({color:0x884422}),off=new T.MeshBasicMaterial({fog:false}),add=new T.MeshBasicMaterial({blending:T.AdditiveBlending})
 try{
  const baked=b.onBeforeCompile,offCompile=off.onBeforeCompile,addCompile=add.onBeforeCompile
  for(const m of [b,off,add])rig.bindMaterial(m)
  const src=()=>({uniforms:{},vertexShader:T.ShaderLib.basic.vertexShader,fragmentShader:T.ShaderLib.basic.fragmentShader})
  const a=src(),n=src(),c=src();b.onBeforeCompile(a,{});off.onBeforeCompile(n,{});add.onBeforeCompile(c,{})
  assert.equal(a.uniforms.solarMist.value,rig.fog.texture)
  assert.match(a.fragmentShader,/sky\+=solarPathRadiance\(solarFogPath,(?:vFogDepth|amount>0\.\?vFogDepth:0\.)\)/)
  assert.match(a.fragmentShader,/if\(fogSkyEnabled>\.5&&true\)/)
  assert.match(a.fragmentShader,/gl_FragColor.rgb\+=solarPathRadiance\(solarFogPath,vFogDepth\)/)
  assert.equal((a.fragmentShader.match(/uniform sampler2D solarMist;/g)??[]).length,1)
  assert.equal((a.fragmentShader.match(/textureLod\(solarMist,/g)??[]).length,1)
  assert.doesNotMatch(a.fragmentShader,/uniform highp sampler2DShadow solarDepth|RECEIVER_PLANE|travessiaSolarVisibility|sunlight\(sunP\)/)
  assert.doesNotMatch(a.vertexShader,/varying vec3 sunP/)
  assert.equal(b.color.getHex(),0x884422);assert.equal(b.fog,true)
  assert.equal(off.onBeforeCompile,offCompile);assert.doesNotMatch(n.fragmentShader,/solarPathRadiance/)
  assert.doesNotMatch(c.fragmentShader,/solarPathRadiance/)
  rig.dispose()
  // Daylight disposal removes only its hook, leaving the independently
  // scoped layered-fog receiver intact for potential future owners.
  const after=src();b.onBeforeCompile(after,{})
  assert.doesNotMatch(after.fragmentShader,/solarPathRadiance/)
  assert.match(after.fragmentShader,/texelFetch\(fogSkyMap/)
 }finally{rig.dispose();sky.dispose();clouds.dispose();b.dispose();off.dispose();add.dispose()}
})
