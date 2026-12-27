import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {blank,validate,makeWorld,simulate} from '../studio/world.js'
import {characterWorld} from '@travessia/engine/character-controller'
import {createTerrainPortGroup} from '@travessia/engine/rigid-bodies'
import {createTerrainResidency} from '@travessia/engine/graphics'
const dt=1/60,block=(id,x,z,extra={})=>({id,kind:'block',x,z,y:0,scale:1,yaw:0,solid:true,...extra})
test('actual Studio sector rigid solver activates only resident objects, pushes across seam, suspends stable state, restores and releases both native terrain ports',async()=>{
 const document=validate({...blank(),worldSize:256,entities:[block(1,-.2,0,{dynamic:true}),{...block(2,100,0,{y:1}),kind:'ball'},block(3,3,0)]}),original=structuredClone(document)
 const terrain=makeWorld(document),sim=simulate(document,terrain),scene=new T.Scene(),material=new T.MeshStandardMaterial()
 const kcc=characterWorld(terrain.field,{extent:128,resolution:512,bounds:{x:128,z:128},streamedTerrain:true,splitSupport:false})
 const ports=createTerrainPortGroup([kcc,sim.sectorPort]),resident=createTerrainResidency({field:terrain.field,scene,material,physics:ports,radius:1,budget:2,frameBudget:3})
 const near={x:0,z:0},far={x:100,z:0},state=id=>sim.sectorBodyState(id)
 async function frame(at,step=true){const wanted=sim.prepareSectorBodies(at,resident);resident.update(at,wanted);await new Promise(r=>setImmediate(r));if(step)sim.step(dt);assert.equal(resident.stats.render,kcc.terrainCount);assert.equal(resident.stats.render,sim.sectorPort.terrainCount);assert.ok(resident.stats.peak<=12)}
 async function activate(id,at,step=true){for(let i=0;i<1000&&!state(id).active;i++)await frame(at,step);assert.ok(state(id).active)}
 try{
  assert.deepEqual(sim.sectorBodies,{total:2,active:0,suspended:2,waiting:0});assert.equal(sim.colliders().length,1);assert.equal(sim.interactionPosition(2),null)
  await activate(1,near);for(let i=0;i<60;i++)await frame(near)
  assert.ok(sim.canPush(1));assert.equal(sim.canPush(2),false);assert.ok(!sim.interactionTargets({x:100,z:0},3).some(t=>t.id===2))
  const before=sim.interactionPosition(1);assert.equal(sim.contextualPush(1,{x:-2,z:0}),true)
  for(let i=0;i<35;i++)await frame(near)
  const crossed=sim.interactionPosition(1);assert.ok(crossed.x>0&&crossed.x>before.x+.2,`native accepted impulse crosses x0 terrain seam ${JSON.stringify({before,crossed,state:state(1),bodies:sim.sectorBodies})}`);assert.ok(crossed.x<2,'native static wall respected')
  const nearBeforeSuspend=state(1).state
  const desired=sim.prepareSectorBodies(far,resident);assert.equal(state(1).active,false);assert.deepEqual(state(1).state,nearBeforeSuspend);assert.equal(sim.interactionPosition(1),null);assert.equal(sim.contextualPush(1,{x:-2,z:0}),false)
  resident.update(far,desired)
  await activate(2,far);for(let i=0;i<90;i++)await frame(far)
  assert.equal(state(1).active,false);assert.deepEqual(state(1).state,nearBeforeSuspend);assert.ok(resident.stats.released>0)
  const ball=sim.interactionPosition(2);assert.ok(Math.abs(ball.y)<.06,'actual far sphere settles on native streamed ground')
  await activate(1,near,false);const restored=state(1).state
  for(const k of ['x','y','z'])assert.ok(Math.abs(restored.translation[k]-nearBeforeSuspend.translation[k])<1e-6&&Math.abs(restored.linear[k]-nearBeforeSuspend.linear[k])<1e-6)
  assert.equal(state(2).active,false);assert.deepEqual(document,original)
  console.log('actual Studio native sector dynamic',{before,crossed,ball,remaining:sim.sectorBodies,terrain:resident.stats})
 }finally{sim.releaseSectorBodies();resident.dispose();ports.dispose();kcc.dispose();sim.dispose();material.dispose()}
 assert.equal(resident.stats.render,0);assert.equal(ports.terrainCount,0);assert.equal(scene.children.length,0)
})
