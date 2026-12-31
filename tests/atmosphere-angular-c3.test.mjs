import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {angularSkyDirections,ANGULAR_SKY_SAMPLES,sampleFogSkyTransfer,fogSkyCaptureBudget,fogSkyUniforms,withFogSkyRadiance,copyFogSkyUniforms,fogSkyRadianceStats} from '../engine/src/fog-sky-radiance.js'
import {fogPathHeightMean,infiniteFogColumn,columnFogTransmittance,withLayeredFog,layerFogGLSL} from '../engine/src/layered-fog.js'
import {atmosphereDome} from '../engine/src/sky.js'
const close=(a,b,t=1e-9)=>assert.ok(Math.abs(a-b)<=t,`${a} vs ${b}`)
test('equal solid-angle quadrature full hemisphere, no camera direction, source averages nonlinear radiance',()=>{
 const directions=angularSkyDirections()
 assert.equal(directions.length,ANGULAR_SKY_SAMPLES)
 close(directions.reduce((sum,d)=>sum+d[1],0)/directions.length,.5)
 directions.forEach(d=>close(Math.hypot(...d),1))
 assert(Math.abs(directions.reduce((a,d)=>a+d[0],0)/directions.length)<.03)
 // Actual nonlinear sample averaging is observably not evaluating mean input.
 const nonlinear=x=>x*x
 assert(directions.reduce((a,d)=>a+nonlinear(d[1]),0)/directions.length>nonlinear(.5)+.08)
 assert.throws(()=>angularSkyDirections(0))
})
test('finite and infinite optical columns agree in limit, monotonic transmittance and equal terminal source',()=>{
 for(const h of [-5,0,2,18])for(const dy of [.01,.2,.8,1]){
  const far=100000,physical=far*fogPathHeightMean(h,h+far*dy,12)
  close(physical,infiniteFogColumn(h,dy,12),1e-6)
 }
 for(const density of [.024,.04192458816,.062976]){
  const opts={density,near:.35,amount:.7}
  let previous=1
  for(let path=0;path<200;path++){const v=columnFogTransmittance({...opts,path});assert(v<=previous);previous=v}
  assert.equal(columnFogTransmittance({...opts,path:Infinity}),0)
 }
 assert.equal(infiniteFogColumn(2,0,12),Infinity)
 assert.deepEqual(sampleFogSkyTransfer([.1,.2,.3],[.4,.5,.6],.1),[.4,.5,.6])
 assert.deepEqual(sampleFogSkyTransfer([.1,.2,.3],[.4,.5,.6],1,1,[.1,.2,.3]),[.1,.2,.3])
 assert.match(layerFogGLSL,/columnFogFactor\(path,1\.\)/)
})
test('tiny angular capture obeys scope and invalidation, ignores camera rotation/jitter, restores target and disposes',()=>{
 const scene=new T.Scene(),eye=new T.PerspectiveCamera(),clouds=new T.Data3DTexture()
 scene.fog=new T.FogExp2(0x334455,.024);const dome=atmosphereDome(scene,{clouds,pole:0x111c32,horizon:0x334455,glow:0xffffdd,cloudDark:0x223344,cloudLight:0x778899,starDir:[0,.8,-1]})
 const original=new T.WebGLRenderTarget(64,64),u=fogSkyUniforms(),events=new EventTarget()
 let current=original,draws=0
 const ctx={MAX_DRAW_BUFFERS:1,MAX_COLOR_ATTACHMENTS:2,MAX_TEXTURE_SIZE:3,FRAMEBUFFER:4,FRAMEBUFFER_COMPLETE:5,getParameter:k=>k===3?4096:4,checkFramebufferStatus:()=>5}
 const renderer={domElement:events,extensions:{has:()=>true},xr:{enabled:true},getContext:()=>ctx,getRenderTarget:()=>current,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,getCurrentViewport:v=>v.copy(current.viewport),setRenderTarget:t=>current=t,render:(s,c)=>{draws++;assert.equal(current.width,1);assert.equal(current.height,1);assert.equal(current.textures.length,1);assert.match(s.children[0].material.fragmentShader,/total\+=heavensDiffuse\(d,fogCaptureOrigin\)/);assert.equal(c,eye)}}
 const profile={transmittance:.015,distance:85,layer:{near:.35,height:12,variation:.11,frequency:.065,far:115,optics:'column-v1'}}
 const draw=()=>withLayeredFog(profile,.7,{density:.024},{heightOrigin:1},()=>withFogSkyRadiance(scene,renderer,eye,()=>{copyFogSkyUniforms(u,scene);assert.equal(u.fogSkyEnabled.value,1);assert.equal(u.fogSkyMap.value.image.width,1)}))
 try{
  eye.updateMatrixWorld();draw();assert.equal(draws,1);assert.equal(current,original)
  eye.rotateY(.5);eye.updateMatrixWorld();draw();assert.equal(draws,1)
  eye.projectionMatrix.elements[8]+=.001;draw();assert.equal(draws,1)
  eye.position.x=.01;eye.updateMatrixWorld();draw();assert.equal(draws,2)
  dome.uniforms.drift.value=.1;draw();assert.equal(draws,3)
  copyFogSkyUniforms(u,scene);assert.equal(u.fogSkyEnabled.value,0)
  assert.equal(fogSkyRadianceStats(scene).roles.main.bytes,8)
  assert.equal(fogSkyCaptureBudget(960,640,true),8)
 }finally{dome.dispose();clouds.dispose();original.dispose()}
})

import {atmosphericLayerHeight,configureSceneAtmosphere,updateSceneAtmosphere,renderSceneAtmosphere} from '../engine/src/atmosphere-runtime.js'
import {layerFogUniforms} from '../engine/src/layered-fog.js'
test('authored density-independent dry/saturated boundary layer smoothly follows actual fog amount and restores scope',()=>{
 const dry=12,wet=36
 assert.equal(atmosphericLayerHeight(dry,wet,0),dry);assert.equal(atmosphericLayerHeight(dry,wet,1),wet)
 let prev=dry
 for(let i=0;i<=100;i++){const h=atmosphericLayerHeight(dry,wet,i/100);assert(h>=prev&&h<=wet);prev=h}
 assert.equal(atmosphericLayerHeight(dry,wet,.5),24)
 assert(atmosphericLayerHeight(dry,wet,.0001)-dry<1e-5)
 assert(wet-atmosphericLayerHeight(dry,wet,.9999)<1e-5)
 const scene=new T.Scene()
 configureSceneAtmosphere(scene,{color:0x536c80,density:.024,layer:{height:wet,dryHeight:dry,optics:'column-v1'}})
 const prior=layerFogUniforms.layerFogShape.value.clone(),draw=()=>layerFogUniforms.layerFogShape.value.w
 for(const fogAmount of [0,.24,.48,1,.48,0]){
  updateSceneAtmosphere(scene,{fogAmount,density:.024})
  close(renderSceneAtmosphere(scene,draw),atmosphericLayerHeight(dry,wet,fogAmount))
  assert.deepEqual(layerFogUniforms.layerFogShape.value.toArray(),prior.toArray())
 }
 assert.throws(()=>updateSceneAtmosphere(scene,{density:.1,fogAmount:NaN}))
 assert.equal(scene.fog.density,.024)
 assert.throws(()=>configureSceneAtmosphere(new T.Scene(),{color:0x536c80,density:.024,layer:{height:12,dryHeight:36}}))
 // Host without optional dry layer remains exactly old authoring height.
 configureSceneAtmosphere(scene,{color:0x536c80,density:.024,layer:{height:36}})
 for(const fogAmount of [0,.5,1]){updateSceneAtmosphere(scene,{fogAmount});assert.equal(renderSceneAtmosphere(scene,draw),36)}
})
