import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {configureSceneAtmosphere,renderSceneAtmosphere} from '../engine/src/atmosphere-runtime.js'
import {atmosphereVisibilityProfile,withAtmosphereVisibility,atmosphereScoped} from '../engine/src/atmosphere-visibility.js'
import {layerFogUniforms as u} from '../engine/src/layered-fog.js'

const profile={color:0x223344,density:.024,layer:{height:40,optics:'column-v1'}}
const nativeProfile={color:0x112233,near:1,far:50}
const snapshot=()=>Object.values(u).map(v=>v.value.toArray())
const shape=()=>u.layerFogShape.value.x
const optics=()=>u.layerFogOptics.value.toArray()
const neutral=()=>{assert.equal(shape(),0);assert.deepEqual(optics(),[0,0])}
function fixture(){
  const layered=new T.Scene(),native=new T.Scene(),geo=new T.BoxGeometry(),material=new T.MeshStandardMaterial()
  layered.add(new T.Mesh(geo,material))
  native.add(new T.Mesh(geo,material))
  configureSceneAtmosphere(layered,profile)
  configureSceneAtmosphere(native,nativeProfile)
  // The real patched material uses shared uniforms uploaded by Three.
  const shader={uniforms:{},vertexShader:'#include <fog_pars_vertex>\n#include <fog_vertex>',fragmentShader:'#include <fog_pars_fragment>\n#include <fog_fragment>'}
  material.onBeforeCompile(shader)
  assert.match(shader.fragmentShader,/layerFogShape/)
  assert.equal(shader.uniforms.layerFogShape,u.layerFogShape)
  assert.equal(shader.uniforms.layerFogOptics,u.layerFogOptics)
  const renderer={getRenderTarget:()=>null,outputColorSpace:T.SRGBColorSpace}
  const draw=(scene,fn)=>renderSceneAtmosphere(scene,()=>{material.onBeforeRender(renderer,scene);return fn()})
  return {layered,native,material,draw,dispose(){geo.dispose();material.dispose()}}
}
test('shared Three material: nested native scene cannot inherit foreign layered atmosphere',()=>{
  const f=fixture(),before=snapshot()
  try{
    f.draw(f.layered,()=>{
      const outer=snapshot();assert.ok(shape()>0);assert.deepEqual(optics(),[1,1])
      f.draw(f.native,()=>{neutral();assert.equal(f.native.fog.near,1);assert.equal(f.native.fog.far,50)})
      assert.deepEqual(snapshot(),outer)
    })
    assert.deepEqual(snapshot(),before)
  }finally{f.dispose()}
})
test('native exception restores exact outer optics; same-scene explicit scope remains authoritative',()=>{
  const f=fixture(),before=snapshot()
  try{
    f.draw(f.layered,()=>{
      const outer=snapshot()
      assert.throws(()=>f.draw(f.native,()=>{neutral();throw Error('native render failed')}),/native render failed/)
      assert.deepEqual(snapshot(),outer)
      f.draw(f.layered,()=>assert.deepEqual(snapshot(),outer))
    })
    const rank=atmosphereVisibilityProfile({distance:5,color:0x555555,layer:{near:.3,height:3,optics:'column-v1'}})
    withAtmosphereVisibility(f.layered,rank,1,()=>{
      const outer=snapshot();assert.equal(atmosphereScoped(f.layered),true)
      f.draw(f.layered,()=>assert.deepEqual(snapshot(),outer))
    })
    assert.deepEqual(snapshot(),before)
  }finally{f.dispose()}
})
test('zero-strength, missing or unconfigured atmosphere are neutral in a foreign scope, no change out of scope',()=>{
  const outerScene=new T.Scene(),zero=new T.Scene(),absent=new T.Scene(),native=new T.Scene(),noFog=new T.Scene()
  configureSceneAtmosphere(outerScene,profile)
  configureSceneAtmosphere(zero,{...profile,layer:{...profile.layer,strength:0}})
  configureSceneAtmosphere(native,nativeProfile)
  configureSceneAtmosphere(noFog,profile);noFog.fog=null
  const before=snapshot()
  for(const s of [zero,absent,native,noFog])renderSceneAtmosphere(s,()=>assert.deepEqual(snapshot(),before))
  renderSceneAtmosphere(outerScene,()=>{
    const outer=snapshot()
    for(const s of [zero,absent,native,noFog]){renderSceneAtmosphere(s,neutral);assert.deepEqual(snapshot(),outer)}
  })
  assert.deepEqual(snapshot(),before)
  renderSceneAtmosphere(zero,state=>{assert.equal(state.density,zero.fog.density);assert.equal(state.horizon,0);assert.equal(state.color,zero.fog.color)})
})
test('two distinct layered worlds use their own optical state then restore original exactly',()=>{
  const a=new T.Scene(),b=new T.Scene(),before=snapshot()
  configureSceneAtmosphere(a,profile)
  configureSceneAtmosphere(b,{color:0x8899aa,density:.05,layer:{height:13,strength:.4}})
  renderSceneAtmosphere(a,()=>{
    const outer=snapshot()
    renderSceneAtmosphere(b,()=>{assert.equal(shape(),.4);assert.deepEqual(optics(),[0,0]);assert.equal(u.layerFogShape.value.w,13)})
    assert.deepEqual(snapshot(),outer)
  })
  assert.deepEqual(snapshot(),before)
})
