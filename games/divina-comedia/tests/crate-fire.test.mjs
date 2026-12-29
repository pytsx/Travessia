import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {createCrateFire} from '../src/crate-fire.js'
import {createVfxHalo} from '@travessia/engine/vfx'
import {dispose,atmosphereVisibilityProfile,withAtmosphereVisibility} from '@travessia/engine/graphics'
import * as T from '@travessia/engine/three'

test('native organic crate attachment follows actual accepted heat, move, extinguish and destruction without gameplay writes',()=>{
 const game=new Game({...fresh('Caixa'),origin:'fire',seeds:{0:234890}})
 const box=game.crate
 assert.ok(box?.strength)
 const scene=new T.Scene(),crate=new T.Group(),root=new T.Group(),tex=new T.Texture()
 scene.fog=new T.FogExp2(0x728898,.024)
 scene.add(crate);crate.add(root);root.position.y=.87
 const art={glow:(p,color,x,y,z,size,opacity=.7)=>createVfxHalo(p,{texture:tex,color,position:{x,y,z},size,opacity})}
 const fx=createCrateFire(root,art),m=fx.flame.mesh,uniforms=m.material.uniforms
 const sync=t=>{crate.position.set(box.x,game.field.height(box.x,box.z),box.z);fx.update(t,box.strength?box.heat:0);crate.updateMatrixWorld(true)}
 const state=()=>JSON.stringify({props:game.environment.snapshot(),obstacles:game.obstacles.map(o=>[o.kind,o.x,o.z,o.r]),time:game.time})
 try{
  const cold=state();sync(0);assert.equal(root.visible,false);assert.equal(m.visible,false);assert.equal(state(),cold)
  game.changeCrate('ignite')
  assert.equal(box.heat,1);assert.ok(game.obstacles.includes(box))
  const lit=state();sync(.25);assert.equal(state(),lit);assert.ok(root.visible&&m.visible)
  assert.equal(uniforms.flameOpacity.value,1);assert.equal(uniforms.flameSize.value.x,1.05)
  assert.equal(root.children.length,2,'one two-triangle flame and existing halo')
  assert.equal(m.geometry.index.count,6);assert.equal(fx.halo.material.map,tex)
  // An accepted environmental move changes only the parent anchor.
  game.changeCrate('push',{x:box.x+.25,z:box.z+.3});sync(.3)
  assert.equal(m.matrixWorld.elements[12],box.x);assert.equal(m.matrixWorld.elements[14],box.z)
  const profile=atmosphereVisibilityProfile({distance:10,transmittance:.02,color:0x858784})
  withAtmosphereVisibility(scene,profile,1,()=>assert.equal(uniforms.transitionDensity.value,profile.density))
  assert.equal(uniforms.transitionDensity.value,0,'temporary optical scope restored')
  // Rain resolves real partial heat, not a render-clock timer.
  // Local physical weather is authoritative in the normal campaign. Drive
  // the actual forecast clock instead of supplying a contradictory player rain.
  game.climate.set('storm');game.climate.update(8,box.x,box.z,8)
  assert.ok(game.materialRegion.weatherAt(box).rain>.7)
  game.environment.update(.25,1);assert.ok(box.heat<1&&box.heat>0)
  const partial=state();sync(.6);assert.equal(state(),partial)
  assert.ok(uniforms.flameSize.value.y<1.14);assert.ok(fx.halo.material.opacity<.7)
  game.environment.update(1,1);sync(1.6);assert.equal(box.heat,0);assert.ok(!root.visible&&!m.visible)
  game.changeCrate('ignite');sync(1.7)
  // Wetness may correctly deny re-ignite; force no visual flame when destroyed.
  game.changeCrate('hit');game.changeCrate('hit');sync(1.8)
  assert.equal(box.strength,0);assert.equal(box.heat,0);assert.ok(!root.visible&&!m.visible)
  assert.ok(!game.obstacles.includes(box))
  let disposed=0,textureDisposed=0
  for(const o of [m,m.geometry,m.material,fx.halo.material])o.addEventListener('dispose',()=>disposed++)
  tex.addEventListener('dispose',()=>textureDisposed++)
  dispose(scene,new Set([tex]));assert.equal(disposed,4);assert.equal(textureDisposed,0)
  fx.update(2,0);fx.flame.dispose();assert.equal(disposed,4)
 }finally{game.disposeMotion();tex.dispose()}
})
