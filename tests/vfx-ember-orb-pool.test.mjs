import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import { WebGLAttributes } from 'three/src/renderers/webgl/WebGLAttributes.js'
import { createVfxEmberOrb } from '../engine/src/vfx-ember-orb.js'
import { brasaReadyOrb } from '../games/divina-comedia/src/brasa-ready-orb.js'
import { sampleBrasaReady,brasaReadySource,recordBrasaRelease } from '../games/divina-comedia/src/brasa-ready-state.js'

function attributes(g){return [...Object.values(g.attributes),g.index]}
function geometryBytes(orb){return attributes(orb.mesh.geometry).reduce((n,a)=>n+a.array.byteLength,0)}
function uniqueBytes(orbs){return [...new Set(orbs.flatMap(o=>attributes(o.mesh.geometry).map(a=>a.array)))].reduce((n,a)=>n+a.byteLength,0)}
function uploadPort(orbs){
 let count=0,bytes=0,current
 const gl={ARRAY_BUFFER:34962,ELEMENT_ARRAY_BUFFER:34963,FLOAT:5126,UNSIGNED_SHORT:5123,UNSIGNED_INT:5125,
  createBuffer:()=>({}),bindBuffer(_target,b){current=b},bufferData(_target,a){count++;bytes+=a.byteLength;current.array=a.slice()}}
 const native=WebGLAttributes(gl)
 for(const orb of orbs){const g=orb.mesh.geometry
  for(const a of attributes(g)){native.update(a,a===g.index?gl.ELEMENT_ARRAY_BUFFER:gl.ARRAY_BUFFER);assert.deepEqual(native.get(a).buffer.array,a.array)}
 }
 return {count,bytes}
}

test('Dez volumes de Brasa compartilham apenas esfera imutável, com recursos locais e descarte final único',()=>{
 const independent=Array.from({length:10},()=>createVfxEmberOrb())
 let source=null
 const shared=Array.from({length:10},()=>{const o=createVfxEmberOrb({shareGeometryWith:source});source??=o;return o})
 try{
  const a=independent[0],b=shared[0],n=geometryBytes(a)
  assert.equal(new Set(independent.map(o=>o.mesh.geometry)).size,10)
  assert.equal(new Set(shared.map(o=>o.mesh.material)).size,10)
  assert.equal(new Set(shared.map(o=>o.mesh.material.uniforms)).size,10)
  for(let i=0;i<10;i++){
   const x=independent[i],y=shared[i]
   assert.deepEqual(attributes(y.mesh.geometry).map(a=>a.array),attributes(x.mesh.geometry).map(a=>a.array))
   assert.equal(y.mesh.material.vertexShader,x.mesh.material.vertexShader)
   assert.equal(y.mesh.material.fragmentShader,x.mesh.material.fragmentShader)
   const p=new T.Vector3(i*.53,.2+i*.01,-1-i*.2),r=.15+i*.015,g=.4+i*.06,t=i*.04
   x.update(p,r,g,t);y.update(p,r,g,t)
   assert.deepEqual(y.mesh.position,x.mesh.position);assert.deepEqual(y.mesh.scale,x.mesh.scale)
   assert.equal(y.mesh.material.uniforms.orbTime.value,t);assert.equal(y.mesh.material.uniforms.orbGain.value,g)
  }
  for(let i=0;i<10;i++)assert.equal(shared[i].mesh.material.uniforms.orbTime.value,i*.04)
  const allocationsA=uploadPort(independent),allocationsB=uploadPort(shared)
  console.log('Brasa orb geometry resources',JSON.stringify({geometryBytes:n,A:uniqueBytes(independent),B:uniqueBytes(shared),allocationsA,allocationsB}))
  assert.equal(uniqueBytes(independent),n*10);assert.equal(uniqueBytes(shared),n)
  assert.equal(new Set(shared.map(o=>o.mesh.geometry)).size,1)
  assert.equal(allocationsA.count,40);assert.equal(allocationsB.count,4)
  let released=0,materialReleased=0
  b.mesh.geometry.addEventListener('dispose',()=>released++)
  for(const v of shared)v.mesh.material.addEventListener('dispose',()=>materialReleased++)
  b.dispose();b.dispose();assert.equal(released,0);assert.equal(materialReleased,1)
  assert.throws(()=>createVfxEmberOrb({shareGeometryWith:b}),TypeError)
  const last=shared.at(-1),independentPool=createVfxEmberOrb()
  assert.notEqual(independentPool.mesh.geometry,last.mesh.geometry);independentPool.dispose();assert.equal(released,0)
  for(const v of shared.slice(1,-1)){v.dispose();assert.equal(released,0)}
  last.update(new T.Vector3(0,0,-2),.15,1,.9);assert.equal(last.mesh.material.uniforms.orbTime.value,.9)
  last.dispose();last.dispose();assert.equal(materialReleased,10);assert.equal(released,1)
 }finally{for(const v of [...independent,...shared])v.dispose()}
})

test('Presenter oficial preserva o mesmo slot pago entre overlay e mundo, reuso e descarte dos dois planos',()=>{
 const world=new T.Group(),overlay=new T.Group(),light=new T.PointLight(),eyeLight=new T.PointLight(),orb=brasaReadyOrb(world,overlay,light,eyeLight),
 eye=new T.PerspectiveCamera(70,1,.01,100),cam=new T.PerspectiveCamera(70,1,.01,100),socket=new T.Object3D()
 cam.position.set(2,1,0);cam.updateMatrixWorld(true);eye.updateMatrixWorld(true);socket.position.set(.2,-.2,-.5);socket.updateMatrixWorld(true)
 const p={hp:100,mana:100,equipped:'fire',cast:0,wait:0},g={p,time:0,shots:[],book:{rank:()=>1,remaining:()=>0}}
 sampleBrasaReady(g);orb.begin(g);assert.equal(orb.palm({socket,camera:eye,worldCamera:cam,gain:.5,source:brasaReadySource(p),t:0}),true)
 const h=orb.held,first=overlay.children[0];assert.equal(world.children.length,0);assert.equal(first.visible,true)
 let geometryDisposals=0,materialDisposals=0;first.geometry.addEventListener('dispose',()=>geometryDisposals++);first.material.addEventListener('dispose',()=>materialDisposals++)
 const shot={kind:'fire',from:p,practiceToken:{},life:3.49};g.shots.push(shot);assert.equal(recordBrasaRelease(g,shot),true);orb.begin(g)
 assert.equal(world.children[0],first);assert.equal(overlay.children.length,0);assert.equal(orb.held,null)
 const at=new T.Vector3(0,0,-2);assert.equal(orb.sample(shot,at,.1),true);assert.deepEqual(orb.inspect(shot).center,h.center);assert.equal(orb.inspect(shot).serial,h.serial)
 assert.equal(orb.palm({socket,camera:eye,worldCamera:cam,gain:1,source:brasaReadySource(p),t:.2}),true)
 const second=overlay.children[0];second.material.addEventListener('dispose',()=>materialDisposals++)
 assert.equal(orb.count,2);assert.notEqual(orb.held.serial,h.serial);assert.notEqual(second.material,first.material);assert.equal(second.geometry,first.geometry)
 assert.equal(first.material.uniforms.orbTime.value,.1);assert.equal(second.material.uniforms.orbTime.value,.2)
 const renderer={},scene=new T.Scene();world.updateMatrixWorld(true);overlay.updateMatrixWorld(true)
 first.onBeforeRender(renderer,scene,cam);const prior=first.material.uniforms.orbEye.value.clone()
 second.onBeforeRender(renderer,scene,eye);assert.deepEqual(first.material.uniforms.orbEye.value,prior)
 orb.hide();assert.equal(overlay.children.length,0);assert.equal(geometryDisposals,0);assert.equal(orb.count,1)
 orb.palm({socket,camera:eye,worldCamera:cam,gain:.8,source:brasaReadySource(p),t:.3});assert.equal(overlay.children[0],second)
 g.shots=[];orb.begin(g);assert.equal(world.children.length,0);assert.equal(geometryDisposals,0)
 orb.dispose();orb.dispose();assert.equal(world.children.length,0);assert.equal(overlay.children.length,0);assert.equal(geometryDisposals,1);assert.equal(materialDisposals,2)
})