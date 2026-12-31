import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {readFileSync} from 'node:fs'
import * as T from '@travessia/engine/three'
import {decodeVegetationPack} from '@travessia/engine/vegetation-catalogue'
import {dispose} from '@travessia/engine/graphics'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {prepareCampaignLink,adoptCampaignLink} from '../src/campaign-bridge-state.js'
// The offline bundle normally supplies this compressed asset as bytes.
const hooks=registerHooks({load(url,context,next){
 if(url.endsWith('/vegetation.gz'))return {format:'module',shortCircuit:true,source:'import {readFileSync} from "node:fs";export default new Uint8Array(readFileSync(new URL(import.meta.url)))'}
 return next(url,context)
}})
const {flora}=await import('../src/flora.js');hooks.deregister()
const pack=readFileSync(new URL('../../../engine/assets/vegetation.gz',import.meta.url))
function shaderOf(m){const s={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}};m.onBeforeCompile(s);return s}
for(const enabled of [true,false])test('real resident forest rebind updates only admitted receiver; relations '+(enabled?'ON':'OFF'),async()=>{
 const prev=globalThis.location;globalThis.location=new URL('https://test.invalid/?matter=2'+(enabled?'&relations=1':''))
 // CPU contract only: actual pack geometry, factory bark maps, scene ownership
 // and shader hooks. Foliage/rock image decoding is unrelated to this uniform.
 const assets=await decodeVegetationPack(pack,{texture:async()=>new T.DataTexture(new Uint8Array([255,255,255,255]),1,1)})
 const scene=new T.Scene(),g=new Game({...fresh('Receiver rebind'),seeds:{0:234890,1:234891}})
 let plan,restartPlan
 try{
  plan=prepareCampaignLink(g);const owner=g.prepareForestVisit(),old=g.environment;old.update(6,.88)
  const animate=flora(scene,assets,g,false,{overlaps:()=>false})
  const mats=new Set();scene.traverse(o=>{if(o.material?.name==='PBR / forest-bark')mats.add(o.material)})
  assert(mats.size>0);const shaders=[...mats].map(shaderOf)
  const camera=new T.PerspectiveCamera(55,1,.1,200);camera.position.set(0,3,43);camera.lookAt(0,0,0)
  const receipt=()=>{animate(camera,true,0);return shaders.map(s=>s.uniforms.surfaceSite?.value.x??null)}
  assert.deepEqual(receipt(),shaders.map(()=>enabled?old.wet:null))
  // A new weather receiver must not leak into the still-owned source scene.
  const destination=plan.next.environment;destination.update(6,.32)
  assert.notEqual(destination.wet,old.wet);assert.deepEqual(receipt(),shaders.map(()=>enabled?old.wet:null))
  // Real retry of same chapter; old scene/mesh/compiled uniform objects kept.
  g.load(0);restartPlan=prepareCampaignLink(g);const next=g.prepareForestVisit();assert.notEqual(next,owner);assert.notEqual(g.environment,old);assert(owner.samePresentation(next))
  assert.deepEqual(receipt(),shaders.map(()=>enabled?old.wet:null),'no implicit receiver swap')
  if(enabled)assert.equal(animate.rebindForest(next,undefined),false,'invalid receiver cannot reuse')
  assert.equal(animate.rebindForest(next,g.environment),true)
  assert.deepEqual(receipt(),shaders.map(()=>enabled?g.environment.wet:null))
  g.environment.update(1,.25);assert.notEqual(g.environment.wet,old.wet)
  assert.deepEqual(receipt(),shaders.map(()=>enabled?g.environment.wet:null))
  const after=new Set();scene.traverse(o=>{if(o.material?.name==='PBR / forest-bark')after.add(o.material)})
  assert.deepEqual(after,mats,'same resident presentation objects')
  if(!enabled)assert(shaders.every(s=>s.uniforms.surfaceSite===undefined))
  // Actual campaign adoption swaps the Game receiver while this source
  // scene's borrowed forest presentation is still alive.
  const retained=g.environment
  g.level.taken.push(...g.items.map(x=>x.id));g.items.forEach(x=>x.taken=true);g.level.dead.push(g.mission.bossId);g.level.heard=true;g.mission.refresh()
  assert(g.mission.finished);adoptCampaignLink(g,restartPlan.next,restartPlan.link)
  assert.equal(g.i,1);assert(next.retired);assert(!next.reaction.state.disposed)
  assert.equal(g.environment,restartPlan.next.environment)
  g.environment.update(6,.95);assert.notEqual(g.environment.wet,retained.wet)
  assert.deepEqual(receipt(),shaders.map(()=>enabled?retained.wet:null),'source scene must not follow destination receiver')
  console.log(JSON.stringify({enabled,materials:shaders.length,initial:old.wet,rebound:retained.wet,destination:g.environment.wet,sourceRetired:next.retired,sourceBorrowed:next.borrows}))
 }finally{dispose(scene);g.disposeForestVisit();g.disposeMotion();plan?.next.disposeForestVisit();plan?.next.disposeMotion();restartPlan?.next.disposeForestVisit();restartPlan?.next.disposeMotion();for(const a of Object.values(assets))a.tex.dispose();if(prev===undefined)delete globalThis.location;else globalThis.location=prev}
})
