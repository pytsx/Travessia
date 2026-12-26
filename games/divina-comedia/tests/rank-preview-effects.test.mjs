import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {createRankPreviewEffects} from '../src/rank-preview-effects.js'
const fixture=()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(65,16/9,.025,5)
  camera.rotation.y=Math.PI
  const primary=new T.Object3D(),support=new T.Object3D()
  primary.position.set(-.16,-.15,.55);support.position.set(.16,-.14,.50)
  scene.add(primary,support)
  const effects=createRankPreviewEffects(scene,camera),mesh=scene.getObjectByName('Prévia de evolução · emissão')
  const frame=(id,released,power,charge=1)=>Object.freeze({id,to:2,variant:'hold',elapsed:released?1+power:.40,charge,released,power})
  const update=(...args)=>effects.update(frame(...args),{primary,support})
  const xyz=()=>Array.from({length:mesh.geometry.instanceCount},(_,i)=>{const v=mesh.geometry.getAttribute('startRadius');return new T.Vector3(v.getX(i),v.getY(i),v.getZ(i))})
  return {scene,camera,primary,support,effects,mesh,update,xyz}
}
test('native preview batch forms compact Brasa, releases from palm, then travels independently of wrist',()=>{
  const f=fixture();f.update('fire',false,0)
  assert.equal(f.effects.shape,'formation');assert.ok(f.xyz().every(p=>p.distanceTo(f.primary.position)<.25))
  f.update('fire',true,0);const origin=f.xyz()[0]
  assert.ok(origin.distanceTo(f.primary.position)<.10)
  f.primary.position.x=-.8
  f.update('fire',true,.40);const flight=f.xyz()[0]
  assert.ok(Math.abs(flight.x-origin.x)<1e-6);assert.ok(flight.z-origin.z>1)
  assert.ok(Math.abs(flight.clone().project(f.camera).x)<1)
  f.update('fire',true,1);assert.equal(f.mesh.geometry.instanceCount,0)
  f.effects.dispose();assert.equal(f.scene.getObjectByName(f.mesh.name),undefined)
})
test('Geada is a broad expanding area front, never a single point projectile; all 8 dons bounded',()=>{
  const f=fixture()
  f.update('ice',true,0);const initial=f.xyz()
  f.update('ice',true,.55);const expanded=f.xyz()
  const width=points=>Math.max(...points.map(p=>p.x))-Math.min(...points.map(p=>p.x))
  assert.equal(f.effects.shape,'area');assert.ok(width(expanded)>width(initial)+.65)
  assert.ok(expanded.length>24)
  const kinds={fire:'projectile',ice:'area',pull:'filament',heal:'restoration',ward:'shield',bolt:'arc',gust:'area',drain:'absorption'}
  for(const [id,shape] of Object.entries(kinds)){
    f.effects.update(null);f.update(id,true,.45)
    assert.equal(f.effects.shape,shape);assert.ok(f.effects.stats.count>0);assert.equal(f.effects.stats.dropped,0)
    assert.ok(f.xyz().every(p=>p.toArray().every(Number.isFinite)))
  }
  f.effects.update(null);assert.equal(f.mesh.geometry.instanceCount,0);f.effects.dispose()
})
