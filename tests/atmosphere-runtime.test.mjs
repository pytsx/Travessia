import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {configureSceneAtmosphere,updateSceneAtmosphere,setSceneAtmosphereEnvelope,renderSceneAtmosphere,sceneAtmosphereDensity,atmosphereVisibilityProfile,withAtmosphereVisibility,atmosphereScoped} from '@travessia/engine/graphics'
import {layerFogUniforms as u} from '../engine/src/layered-fog.js'
import {withCutoutAOTarget} from '../engine/src/cutout-ao.js'
const policy={height:40,variation:.12,frequency:.04,strength:.7,clear:.3}
const bridge=atmosphereVisibilityProfile({distance:12,transmittance:.08,color:0x858784,horizon:1,layer:{near:1.1,height:4.8,variation:.24,frequency:.30}})
const rank=atmosphereVisibilityProfile({distance:4.5,transmittance:.005,color:0x989693,horizon:1,layer:{near:.35,height:2.8,variation:.33,frequency:.62,far:9.5}})
const snapshot=()=>[u.layerFogShape.value.toArray(),u.layerFogField.value.toArray(),u.layerFogBase.value.toArray(),u.layerFogOffset.value.toArray()]
test('native linear weather contract keeps original clear band, horizon, colour and dynamic far range',()=>{
 const scene=new T.Scene();configureSceneAtmosphere(scene,{color:0xffdfb9,near:60,far:195,layer:policy})
 assert.ok(scene.fog.isFog);const original=snapshot()
 updateSceneAtmosphere(scene,{color:0x94abb9,near:20,far:25,heightOrigin:3,time:12})
 renderSceneAtmosphere(scene,()=>{
   assert.equal(atmosphereScoped(scene),true);assert.equal(u.layerFogShape.value.x,.7);assert.equal(u.layerFogShape.value.y,20)
   assert.equal(u.layerFogBase.value.z,20);assert.equal(u.layerFogBase.value.w,25);assert.equal(u.layerFogBase.value.y,25)
   assert.equal(u.layerFogField.value.x,3);assert.equal(u.layerFogField.value.w,12)
 })
 assert.deepEqual(snapshot(),original);assert.equal(scene.fog.color.getHex(),0x94abb9);assert.equal(scene.fog.near,20);assert.equal(scene.fog.far,25)
 assert.equal(atmosphereScoped(scene),false)
})
test('weather, bridge and rank compose scoped optical profiles without mutating fog or duplicating rank',()=>{
 const scene=new T.Scene();configureSceneAtmosphere(scene,{color:0x223344,density:.022,layer:policy})
 updateSceneAtmosphere(scene,{density:.05,time:2,heightOrigin:1,worldOffset:[0,0,-140]})
 const old=snapshot(),normal=renderSceneAtmosphere(scene,snapshot)
 setSceneAtmosphereEnvelope(scene,bridge,.5)
 const transition=renderSceneAtmosphere(scene,snapshot)
 setSceneAtmosphereEnvelope(scene,bridge,1)
 const dense=renderSceneAtmosphere(scene,snapshot)
 assert.ok(normal[0][2]<transition[0][2]&&transition[0][2]<dense[0][2]);assert.equal(dense[0][0],1);assert.deepEqual(dense[3],[0,0,-140])
 assert.ok(sceneAtmosphereDensity(scene)>.05)
 withAtmosphereVisibility(scene,rank,1,()=>{
   const before=snapshot();renderSceneAtmosphere(scene,()=>assert.deepEqual(snapshot(),before))
   assert.equal(u.layerFogBase.value.y,9.5)
 })
 assert.equal(scene.fog.density,.05);assert.equal(scene.fog.color.getHex(),0x223344);assert.deepEqual(snapshot(),old)
 setSceneAtmosphereEnvelope(scene,bridge,0);assert.deepEqual(renderSceneAtmosphere(scene,snapshot),normal)
 assert.equal(sceneAtmosphereDensity(scene),.05)
})
test('unconfigured or native scene fallback does not enable a layered shader or alter fog',()=>{
 const scene=new T.Scene();configureSceneAtmosphere(scene,{color:0,near:2,far:10})
 const old=snapshot();renderSceneAtmosphere(scene,()=>assert.deepEqual(snapshot(),old));assert.ok(scene.fog.isFog)
 assert.throws(()=>configureSceneAtmosphere(scene,{color:0,near:10,far:2}),RangeError)
})

test('display-domain fog is explicit, follows the exact HDR world scope and supports native and layered policies',()=>{
 const target={},reflection={},otherScene=new T.Scene(),layeredScene=new T.Scene(),nativeScene=new T.Scene()
 const mat=new T.MeshPhongMaterial(),additive=new T.MeshBasicMaterial({blending:T.AdditiveBlending,transparent:true})
 const geometry=new T.BoxGeometry(1,1,1)
 layeredScene.add(new T.Mesh(geometry,[mat,additive]))
 nativeScene.add(new T.Mesh(geometry,mat))
 configureSceneAtmosphere(layeredScene,{color:0x8899aa,density:.04,layer:policy,hdrFogComposition:'display'})
 configureSceneAtmosphere(nativeScene,{color:0x8899aa,near:1,far:40,hdrFogComposition:'display'})
 configureSceneAtmosphere(otherScene,{color:0x8899aa,density:.04,layer:policy})
 assert.throws(()=>configureSceneAtmosphere(otherScene,{color:0,density:.02,hdrFogComposition:'unexpected'}),/Invalid HDR fog composition/)
 const shader=()=>({uniforms:{},vertexShader:'#include <fog_pars_vertex>\n#include <fog_vertex>',fragmentShader:'#include <fog_pars_fragment>\n#include <fog_fragment>'})
 const a=shader(),b=shader()
 mat.onBeforeCompile(a);additive.onBeforeCompile(b)
 assert.match(a.fragmentShader,/sRGBTransferOETF/)
 assert.match(a.fragmentShader,/sRGBTransferEOTF/)
 assert.match(a.fragmentShader,/nativeFogFactor/)
 let active=target
 const renderer={getRenderTarget:()=>active}
 const draw=(scene,m=mat,s=a)=>{m.onBeforeRender(renderer,scene);return s.uniforms.hdrFogDisplayMix.value}
 assert.equal(draw(layeredScene),false)
 withCutoutAOTarget(target,layeredScene,()=>{
  assert.equal(draw(layeredScene),true)
  assert.equal(draw(layeredScene,additive,b),false)
  assert.equal(draw(otherScene),false)
  active=reflection;assert.equal(draw(layeredScene),false)
  active=target;assert.equal(draw(layeredScene),true)
 })
 assert.equal(draw(layeredScene),false)
 withCutoutAOTarget(target,nativeScene,()=>assert.equal(draw(nativeScene),true))
 withCutoutAOTarget(target,otherScene,()=>assert.equal(draw(otherScene),false))
 configureSceneAtmosphere(nativeScene,{color:0x8899aa,near:1,far:40})
 withCutoutAOTarget(target,nativeScene,()=>assert.equal(draw(nativeScene),false))
 geometry.dispose();mat.dispose();additive.dispose()
})
