import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {atmosphereVisibilityProfile,atmosphereTransmittance,withAtmosphereVisibility,registerAtmosphereUniforms,registerAtmosphereHorizon,atmosphereDome,volume} from '@travessia/engine/graphics'
const extreme=atmosphereVisibilityProfile({distance:3.5,transmittance:.015,color:0x73818a,horizon:1})
test('visibility profile converts a declared optical distance into native FogExp2 density',()=>{
 assert.ok(Math.abs(atmosphereTransmittance(extreme.density,3.5)-.015)<1e-12)
 assert.ok(atmosphereTransmittance(extreme.density,2)>.2&&atmosphereTransmittance(extreme.density,2)<.3)
 assert.ok(atmosphereTransmittance(extreme.density,10)<1e-12)
 assert.throws(()=>atmosphereVisibilityProfile({distance:0,color:0}),RangeError)
 assert.throws(()=>atmosphereVisibilityProfile({distance:5,color:0x123456,transmittance:1}),RangeError)
})
test('scope synchronizes native fog, actual sky dome, custom fog and fog-independent silhouette; restores even on failure',()=>{
 const scene=new T.Scene();scene.fog=new T.FogExp2(0x263d4c,.03)
 const tex=volume(),sky=atmosphereDome(scene,{clouds:tex,pole:0x123456,horizon:0x789abc,glow:0xaaaaaa,cloudDark:0x123456,cloudLight:0xffffff,starDir:[0,1,0]})
 sky.uniforms.transitionMist.value=.2
 const oldSky=sky.uniforms.transitionTint.value.getHex()
 const ridge=new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial({transparent:true,opacity:.73,fog:false}));scene.add(ridge)
 registerAtmosphereHorizon(scene,ridge)
 const density={value:.04},tint={value:new T.Color(0x112233)}
 const unregister=registerAtmosphereUniforms(scene,{density,tint})
 assert.throws(()=>withAtmosphereVisibility(scene,extreme,1,state=>{
   assert.equal(state.density,extreme.density)
   assert.equal(scene.fog.density,extreme.density)
   assert.equal(sky.uniforms.transitionMist.value,1)
   assert.equal(sky.uniforms.transitionTint.value.getHex(),scene.fog.color.getHex())
   assert.equal(ridge.visible,false);assert.equal(ridge.material.opacity,0)
   assert.equal(density.value,extreme.density);assert.equal(tint.value.getHex(),0x73818a)
   throw Error('render failed')
 }),/render failed/)
 assert.equal(scene.fog.density,.03);assert.equal(scene.fog.color.getHex(),0x263d4c)
 assert.equal(sky.uniforms.transitionMist.value,.2);assert.equal(sky.uniforms.transitionTint.value.getHex(),oldSky)
 assert.equal(ridge.visible,true);assert.equal(ridge.material.opacity,.73)
 assert.equal(density.value,.04);assert.equal(tint.value.getHex(),0x112233)
 withAtmosphereVisibility(scene,extreme,.5,state=>{
   assert.ok(state.density>.03&&state.density<extreme.density)
   assert.ok(ridge.visible&&ridge.material.opacity<.73)
   const before=scene.fog.density
   withAtmosphereVisibility(scene,extreme,1,()=>assert.equal(scene.fog.density,extreme.density))
   assert.equal(scene.fog.density,before)
 })
 assert.equal(scene.fog.density,.03)
 unregister();tex.dispose();ridge.geometry.dispose();ridge.material.dispose()
})

test('detached streamed nested groups bind only to their current scene and detach without leaking',()=>{
 const scene=new T.Scene(),other=new T.Scene();scene.fog=new T.FogExp2(0x112233,.03);other.fog=new T.FogExp2(0x445566,.04)
 const root=new T.Group(),group=new T.Group();root.add(group)
 const density={value:0},unregister=registerAtmosphereUniforms(group,{density})
 const ridge=new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial({fog:false,transparent:true,opacity:.5}));group.add(ridge)
 const unregisterRidge=registerAtmosphereHorizon(group,ridge)
 const sample=(active,inactive)=>{
   withAtmosphereVisibility(active,extreme,1,()=>{assert.equal(density.value,extreme.density);assert.equal(ridge.visible,false)})
   withAtmosphereVisibility(inactive,extreme,1,()=>{assert.equal(density.value,0);assert.equal(ridge.visible,true)})
   assert.equal(density.value,0);assert.equal(ridge.material.opacity,.5)
 }
 withAtmosphereVisibility(scene,extreme,1,()=>assert.equal(density.value,0))
 scene.add(root);sample(scene,other)
 other.add(root);sample(other,scene)
 root.remove(group);withAtmosphereVisibility(other,extreme,1,()=>assert.equal(density.value,0))
 scene.add(group);sample(scene,other)
 unregister();unregisterRidge();withAtmosphereVisibility(scene,extreme,1,()=>{assert.equal(density.value,0);assert.equal(ridge.visible,true)})
 ridge.geometry.dispose();ridge.material.dispose()
})

test('layered optical profile is validated, scoped, nested and leaves ordinary weather unchanged',async()=>{
 const {layerFogUniforms}=await import('../engine/src/layered-fog.js')
 const scene=new T.Scene();scene.fog=new T.FogExp2(0x223344,.035)
 assert.throws(()=>atmosphereVisibilityProfile({distance:4,color:0,layer:{near:4,height:2}}),RangeError)
 assert.throws(()=>atmosphereVisibilityProfile({distance:4,color:0,layer:{near:1,height:2,far:3}}),RangeError)
 const profile=atmosphereVisibilityProfile({distance:4.5,color:0x989693,transmittance:.015,layer:{near:.8,height:3.8,variation:.29,frequency:.62,far:9.5}})
 const u=layerFogUniforms,initial=u.layerFogShape.value.toArray()
 assert.throws(()=>withAtmosphereVisibility(scene,profile,1,()=>{
   const active=u.layerFogShape.value.toArray();assert.equal(active[0],1);assert.equal(active[1],.8);assert.equal(active[3],3.8)
   assert.deepEqual(u.layerFogField.value.toArray(),[-1,.29,.62,2]);assert.equal(u.layerFogBase.value.y,9.5)
   withAtmosphereVisibility(scene,extreme,1,()=>assert.equal(u.layerFogShape.value.x,0))
   assert.deepEqual(u.layerFogShape.value.toArray(),active)
   throw Error('test render exception')
 },{heightOrigin:-1,time:2}),/test render exception/)
 assert.deepEqual(u.layerFogShape.value.toArray(),initial);assert.equal(scene.fog.density,.035);assert.equal(scene.fog.color.getHex(),0x223344)
})
