import assert from 'node:assert/strict'
import {test} from 'node:test'
import R from '@dimforge/rapier3d-compat'
import {terrainGrid,shallowBasin} from '@travessia/engine'
import {rapierTerrain} from '@travessia/engine/character-controller'
import {fieldFluidSampler,createFluidSegment} from '../engine/src/articulation/fluid.js'
await R.init()
const dt=1/60, r=.1, V=4*Math.PI*r**3/3
function fixture(current=[.15,0],components=[]){
 const field=terrainGrid(16,128,()=>0)
 const basin=shallowBasin(field,{x:0,z:0,width:8,depth:.32,current,components,sharpness:0})
 basin.seal();field.shallowWater=basin;return {field,basin}
}
const sampler=field=>fieldFluidSampler(field,{waterSource:'shallow'})
test('shallow current declaration is a single immutable authority; sparse recipes fail before terrain edits',()=>{
 const recipe=[.15,0],{field,basin}=fixture(recipe),body={x:0,z:0,y:0,support:0,grounded:true,vy:0}
 const sample=sampler(field),before=basin.drift(body,1,dt,1)
 assert.ok(before.dx>0); recipe[0]=-.5;recipe[1]=.5
 assert.deepEqual(basin.drift(body,1,dt,1),before)
 assert.deepEqual(basin.current,[.15,0]);assert.deepEqual(sample(0,0,1).velocity,{x:.15,y:0,z:0})
 for(const current of [Array(2),[.15,,],[,0],[NaN,0],[0,Infinity]]){
  const field=terrainGrid(16,128,()=>0),initial=field.heights.slice()
  assert.throws(()=>shallowBasin(field,{x:0,z:0,width:8,depth:.32,current}),/Invalid shallow basin/)
  assert.deepEqual(field.heights,initial)
 }
})
test('explicit sampler shares native wet footprint, wave surface and bed; stale authority rejects before native writes',()=>{
 const {field,basin}=fixture([.15,0],[[.38,.21,1.8,.015]])
 assert.throws(()=>fieldFluidSampler(field),/Invalid fluid field/)
 const s=sampler(field);let wet=0,dry=0,max=0
 for(let i=0;i<=180;i++)for(const time of [0,1,2.1]){
  const x=-4.5+i*.05,z=.35,v=s(x,z,time,1.2)
  const d=basin.submerged({x,z,y:0,support:0,grounded:true,vy:0},time,1.2)
  if(d===0){assert.equal(v,null);dry++}else{wet++;max=Math.max(max,Math.abs(v.surface-basin.surface(x,z,time,1.2)));assert.ok(Math.abs(v.surface-field.height(x,z)-d)<1e-9);assert.deepEqual(v.velocity,{x:.15,y:0,z:0})}
 }
 assert.ok(wet&&dry&&max<1e-9)
 const mismatch=terrainGrid(16,128,()=>1);mismatch.shallowWater=basin
 assert.throws(()=>sampler(mismatch)(0,0,0),/bed mismatch/)
 delete field.shallowWater;assert.throws(()=>s(0,0,0),/authority changed/)
 field.shallowWater=basin;assert.deepEqual(s(0,0,0),sampler(field)(0,0,0))
 field.riverWater={};assert.throws(()=>s(0,0,0),/authority changed/);assert.throws(()=>sampler(field),/Invalid fluid field/)
 console.log({wet,dry,maxSurfaceError:max})
})
function native(field,x,y,{fluid=false}={}){
 const world=new R.World({x:0,y:-9.81,z:0});world.timestep=dt
 world.createCollider(rapierTerrain(field,16,128))
 const body=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x,y,0))
 const collider=world.createCollider(R.ColliderDesc.ball(r).setMass(500*V),body)
 const s=fluid?sampler(field):null,segment=fluid?createFluidSegment({body,collider,displacedVolume:V,dragCoefficient:1.2}):null
 return {body,world,segment,s,step(tick){const q=segment?.apply({tick,time:tick*dt,sample:s});world.step();segment?.finish(tick);return q},dispose(){world.free()}}
}
const snapshot=body=>({at:body.translation(),velocity:body.linvel(),force:body.userForce(),torque:body.userTorque()})
test('native shallow sphere responds to buoyancy/current and dry sphere remains exact control',()=>{
 const {field,basin}=fixture(),A=native(field,-.5,.5),B=native(field,-.5,.5,{fluid:true}),C=native(field,5,.5),D=native(field,5,.5,{fluid:true})
 try{
  let maxWet=0
  for(let tick=0;tick<600;tick++){A.step(tick);const q=B.step(tick);maxWet=Math.max(maxWet,q.wetVolume);C.step(tick);assert.equal(D.step(tick).wetVolume,0);assert.deepEqual(snapshot(C.body),snapshot(D.body))}
  assert.ok(maxWet>V*.5)
  assert.ok(B.body.translation().x>A.body.translation().x+.15)
  assert.ok(Math.abs(B.body.translation().y-basin.level)<.04)
  assert.ok(A.body.translation().y<basin.level-.12)
  console.log({gravityOnly:A.body.translation(),nativeWet:B.body.translation(),nativeWetVelocity:B.body.linvel(),maxWet})
  const before=snapshot(B.body)
  delete field.shallowWater
  assert.throws(()=>B.step(600),/authority changed/)
  assert.deepEqual(snapshot(B.body),before)
  field.shallowWater=basin
  assert.ok(B.step(600).wetVolume>0)
  assert.throws(()=>B.step(600),/repeated/)
 }finally{for(const v of [A,B,C,D])v.dispose()}
})
