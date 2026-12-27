import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {attachCutoutAOConfidence,createVegetationWindClock} from '@travessia/engine/graphics'
import {vegetationParts,vegetationPartMaterial} from '@travessia/engine/vegetation-catalogue'
import {withCutoutAOTarget} from '../engine/src/cutout-ao.js'

test('authored cutout AO metadata is scoped to the world scene and target, and restores on failure',()=>{
  const target={},other={},scene={},overlay={}
  let activeTarget=target,priorCompile=0,priorRender=0
  const renderer={getRenderTarget:()=>activeTarget},material=new T.MeshLambertMaterial({alphaTest:.31})
  material.onBeforeCompile=()=>priorCompile++
  material.onBeforeRender=()=>priorRender++
  const previous=[material.onBeforeCompile,material.onBeforeRender,material.customProgramCacheKey]
  const detach=attachCutoutAOConfidence(material,.2)
  const shader={uniforms:{},fragmentShader:'#include <dithering_fragment>'}
  material.onBeforeCompile(shader,renderer)
  assert.equal(priorCompile,1)
  assert.match(shader.fragmentShader,/gl_FragColor\.a=cutoutAOConfidence-1\./)
  assert.equal(shader.uniforms.cutoutAOConfidence.value,.2)
  const render=(s)=>{material.onBeforeRender(renderer,s);return shader.uniforms.cutoutAOEnabled.value}
  assert.equal(render(scene),false)
  assert.throws(()=>withCutoutAOTarget(target,scene,()=>{
    assert.equal(render(scene),true)
    assert.equal(render(overlay),false)
    activeTarget=other;assert.equal(render(scene),false)
    activeTarget=target
    withCutoutAOTarget(target,overlay,()=>{assert.equal(render(scene),false);assert.equal(render(overlay),true)})
    assert.equal(render(scene),true)
    material.transparent=true;assert.equal(render(scene),false);material.transparent=false
    throw Error('draw fails')
  }),/draw fails/)
  assert.equal(render(scene),false)
  assert.equal(priorRender,9)
  detach();detach()
  assert.deepEqual([material.onBeforeCompile,material.onBeforeRender,material.customProgramCacheKey],previous)
})
test('only valid opaque cutouts can opt in; authored leaf and grass retain 20 percent AO',()=>{
  assert.throws(()=>attachCutoutAOConfidence(new T.MeshBasicMaterial(),.2),/Invalid/)
  assert.throws(()=>attachCutoutAOConfidence(new T.MeshBasicMaterial({alphaTest:.3,transparent:true}),.2),/Invalid/)
  const material=new T.MeshBasicMaterial({alphaTest:.3})
  for(const x of [-1,1.01,NaN,undefined])assert.throws(()=>attachCutoutAOConfidence(material,x),/Invalid/)
  const detach=attachCutoutAOConfidence(material,.2)
  assert.throws(()=>attachCutoutAOConfidence(material,.2),/Invalid/)
  detach()
  assert.deepEqual(Object.entries(vegetationParts).filter(([,p])=>p.aoConfidence!==undefined).map(([id,p])=>[id,p.aoConfidence]),[['leaf',.2],['grass',.2]])
  for(const kind of ['leaf','grass','wood','stone','bush']){
    const m=vegetationPartMaterial(kind,new T.Texture(),createVegetationWindClock())
    assert.equal(m.customProgramCacheKey().includes('cutout-ao-confidence'),kind==='leaf'||kind==='grass')
  }
})
