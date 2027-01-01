import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {prepareCharacters,characterWorld} from '@travessia/engine/character-controller'
import {viewmodelMetricPoint} from '../src/brasa-arm-contact.js'
import {brasaReadyOrb} from '../src/brasa-ready-orb.js'
import {sampleBrasaReady,brasaReadySource,recordBrasaRelease} from '../src/brasa-ready-state.js'

const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const near=(a,b,epsilon=1e-7)=>assert.ok(Math.abs(a-b)<epsilon,JSON.stringify({a,b}))
test('viewmodel contact uses metric depth and retains identical screen ray despite different near/far and FOV',()=>{
 const overlay=new T.PerspectiveCamera(62,16/9,.025,5),world=new T.PerspectiveCamera(73,16/9,.045,365)
 overlay.position.set(.04,1.64,-.12);overlay.rotation.y=Math.PI;overlay.updateMatrixWorld(true)
 world.position.set(8,2.9,42);world.lookAt(8,2.7,41);world.updateMatrixWorld(true)
 const local=v(-.15,1.4,.35),metric=viewmodelMetricPoint(v(),local,overlay,world)
 const screen=local.clone().project(overlay),mapped=metric.clone().project(world)
 near(screen.x,mapped.x);near(screen.y,mapped.y)
 near(local.clone().applyMatrix4(overlay.matrixWorldInverse).z,metric.clone().applyMatrix4(world.matrixWorldInverse).z)
 const incorrect=local.clone().project(overlay).unproject(world)
 assert.ok(incorrect.distanceTo(world.position)>metric.distanceTo(world.position)*1.5)
})
test('free source exact, blocked source and light remain outside actual native solid, paid serial transfers from same visible ray',async()=>{
 await prepareCharacters()
 const physics=characterWorld({height:()=>0},{extent:8,resolution:16,bounds:{x:8,z:8}})
 const overlay=new T.Group(),world=new T.Group(),light=new T.PointLight(),eyeLight=new T.PointLight()
 const orb=brasaReadyOrb(world,overlay,light,eyeLight)
 const overlayCam=new T.PerspectiveCamera(62,16/9,.025,5),worldCam=new T.PerspectiveCamera(73,16/9,.045,365)
 overlayCam.updateMatrixWorld(true);worldCam.position.y=1.64;worldCam.updateMatrixWorld(true)
 const socket=new T.Object3D();socket.position.set(.18,-.16,-.45);socket.updateMatrixWorld(true)
 const p={hp:100,mana:100,equipped:'fire',cast:0,wait:0},g={p,time:0,shots:[],book:{rank:()=>1,remaining:()=>0}}
 try{
  sampleBrasaReady(g);g.time=.25;sampleBrasaReady(g);orb.begin(g)
  const palm=(worldContact=0)=>orb.palm({socket,camera:overlayCam,worldCamera:worldCam,gain:1,source:brasaReadySource(p),t:g.time,worldContact,worldObstruction:physics.toolOcclusion})
  assert.equal(palm(),true)
  let held=orb.held
  const old=v().fromArray(held.local).project(overlayCam).unproject(worldCam)
  assert.deepEqual(held.center,old.toArray());assert.deepEqual(light.position.toArray(),held.center)
  assert.equal(light.intensity,6.5)
  physics.sync([{id:'wall',x:0,z:-.52,halfX:2,halfZ:.10,bottom:0,top:3}])
  assert.equal(!!physics.toolOcclusion(worldCam.position,old,held.worldRadius),true)
  assert.equal(palm(1),true);held=orb.held
  const corrected=v().fromArray(held.center)
  assert.equal(!!physics.toolOcclusion(worldCam.position,corrected,Math.max(.01,held.worldRadius)),false)
  assert.equal(physics.clearSegment(worldCam.position,light.position),true)
  assert.equal(light.intensity,6.5)
  const rendered=v().fromArray(held.local).project(overlayCam),projected=corrected.clone().project(worldCam)
  near(rendered.x,projected.x);near(rendered.y,projected.y)
  const shot={kind:'fire',from:p,practiceToken:{},life:3.5,damage:36}
  assert(recordBrasaRelease(g,shot));g.shots.push(shot);orb.begin(g)
  assert(orb.sample(shot,v(0,0,-3),g.time));assert.deepEqual(orb.inspect(shot).center,held.center);assert.equal(orb.inspect(shot).serial,held.serial);assert.equal(shot.damage,36)
 }finally{orb.dispose();physics.dispose()}
})
