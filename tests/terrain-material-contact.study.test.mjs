import test from 'node:test'
import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat'
import {characterWorld,prepareCharacters} from '../engine/src/character-controller.js'
import {rigidWorld,createTerrainPortGroup} from '../engine/src/rigid-bodies.js'
await prepareCharacters()
const dt=1/60,group=(member,filter)=>(member<<16)|filter
const profile={
 legacy:{friction:.65,restitution:0},
 sand:{friction:.48,restitution:.10},
 soil:{friction:.68,restitution:.05},
 stone:{friction:.82,restitution:.28}
}
// Exactly the existing streamed rigidWorld descriptor, except the two
// explicitly supplied mechanical properties. No scripted forces, no contact
// callback, no segmentation within a triangle mesh, no second product world.
const patch=(left,right)=>({vertices:Float32Array.from([left,0,-4,left,0,4,right,0,4,right,0,-4]),indices:Uint32Array.from([0,1,2,0,2,3])})
function native(left,right){
 const w=new R.World({x:0,y:-9.81,z:0});w.timestep=dt;w.integrationParameters.numSolverIterations=8;w.integrationParameters.maxCcdSubsteps=2
 const colliders=[]
 for(const [geometry,p] of [[patch(-12,0),left],[patch(0,12),right]]){
  const collider=w.createCollider(R.ColliderDesc.trimesh(geometry.vertices,geometry.indices,R.TriMeshFlags.FIX_INTERNAL_EDGES)
   .setFriction(p.friction).setRestitution(p.restitution).setRestitutionCombineRule(R.CoefficientCombineRule.Min).setCollisionGroups(group(1,2|4)))
  assert.ok(Math.abs(collider.friction()-p.friction)<1e-6)
  assert.ok(Math.abs(collider.restitution()-p.restitution)<1e-6)
  assert.equal(collider.frictionCombineRule(),R.CoefficientCombineRule.Average)
  assert.equal(collider.restitutionCombineRule(),R.CoefficientCombineRule.Min)
  colliders.push(collider)
 }
 function body(x,y,{ball=false,restitution=.8}={}){
  const d=R.RigidBodyDesc.dynamic().setTranslation(x,y,0).setLinearDamping(.45).setAngularDamping(.15).setCcdEnabled(true).setSoftCcdPrediction(.6)
  if(!ball)d.lockRotations()
  const b=w.createRigidBody(d)
  const c=w.createCollider((ball?R.ColliderDesc.ball(.3):R.ColliderDesc.cuboid(.3,.3,.3))
   .setMass(1).setFriction(.6).setRestitution(restitution).setRestitutionCombineRule(R.CoefficientCombineRule.Min).setCollisionGroups(group(2,1|2)),b)
  return {b,c}
 }
 return {w,colliders,body}
}
function slide(p,x,velocity=4,ticks=120,right=p){
 const {w,body}=native(p,right)
 try{
  const {b}=body(x,.3)
  for(let i=0;i<40;i++)w.step()
  const start=b.translation().x
  b.setLinvel({x:velocity,y:0,z:0},true)
  for(let i=0;i<ticks;i++)w.step()
  return b.translation().x-start
 }finally{w.free()}
}
function bounce(p){
 const {w,body}=native(p,p)
 try{
  const {b}=body(3,3,{ball:true})
  let prior=0,landed=false,peak=0,maxRiseSpeed=0
  for(let i=0;i<180;i++){
   w.step();const vy=b.linvel().y
   if(prior<0&&vy>0){landed=true}
   if(landed){peak=Math.max(peak,b.translation().y);maxRiseSpeed=Math.max(maxRiseSpeed,vy)}
   prior=vy
  }
  return {peak,maxRiseSpeed}
 }finally{w.free()}
}
function crossing(left,right){
 const {w,body}=native(left,right)
 try{
  const {b,c}=body(-1.5,.3)
  for(let i=0;i<40;i++)w.step()
  b.setLinvel({x:9,y:0,z:0},true)
  let prev=b.translation(),worstY=0,worstNormal=0,seamSamples=0,minDelta=Infinity
  for(let i=0;i<24;i++){
   w.step();const at=b.translation()
   if(Math.abs(at.x)<.65){
    seamSamples++;worstY=Math.max(worstY,Math.abs(at.y-.3));minDelta=Math.min(minDelta,at.x-prev.x)
    w.contactPairsWith(c,other=>w.contactPair(c,other,(m,flipped)=>{if(m.numSolverContacts()>0)worstNormal=Math.max(worstNormal,1-Math.abs(m.normal().y))}))
   }
   prev=at
  }
  return {x:prev.x,y:prev.y,worstY,worstNormal,seamSamples,minDelta}
 }finally{w.free()}
}
test('Rapier native homogeneous terrain friction and restitution are independent physical controls',()=>{
 const sand=slide(profile.sand,-8),soil=slide(profile.soil,-8),stone=slide(profile.stone,-8)
 const same=slide({...profile.sand,restitution:.98},-8)
 const neighboringSand=slide(profile.sand,-8,4,120,profile.stone),neighboringStone=slide(profile.sand,4,4,120,profile.stone)
 assert.ok(neighboringSand>neighboringStone,JSON.stringify({neighboringSand,neighboringStone}))
 assert.ok(Math.abs(neighboringSand-sand)<1e-5&&Math.abs(neighboringStone-stone)<1e-5)
 assert.ok(sand>soil&&soil>stone,JSON.stringify({sand,soil,stone}));assert.equal(same,sand)
 const soft=bounce(profile.soil),hard=bounce(profile.stone),legacy=bounce(profile.legacy)
 assert.ok(hard.maxRiseSpeed>soft.maxRiseSpeed&&hard.peak>soft.peak,JSON.stringify({soft,hard,legacy}))
 assert.ok(legacy.maxRiseSpeed<.2,JSON.stringify(legacy))
 console.log('Native homogeneous mechanical contact',JSON.stringify({sand,soil,stone,neighboringSand,neighboringStone,soft,hard,legacy}))
})
test('neighboring actual homogeneous meshes cross seam with native support, no contact-normal discontinuity relative to legacy',()=>{
 const legacy=crossing(profile.legacy,profile.legacy),mixed=crossing(profile.sand,profile.stone)
 assert.ok(legacy.seamSamples>=5&&mixed.seamSamples>=5)
 assert.ok(legacy.x>.65&&mixed.x>.65&&mixed.minDelta>0)
 // Same collider geometry and authored seam. Compare conservative native
 // solver tolerance against measured exact control, not invented flat foot.
 assert.ok(mixed.worstY<=legacy.worstY+0.002,JSON.stringify({legacy,mixed}))
 assert.ok(mixed.worstNormal<=legacy.worstNormal+1e-5,JSON.stringify({legacy,mixed}))
 console.log('Native two-patch seam',JSON.stringify({legacy,mixed}))
})
test('existing KCC and terrain group preserve actual support, LOS, adoption, and stable registrations without a mechanical locomotion rewrite',()=>{
 const f={height:()=>0,step:1,resolution:24}
 const c=characterWorld(f,{streamedTerrain:true,terrainOcclusion:true}),r=rigidWorld(f,{streamedTerrain:true,terrainOcclusion:true})
 const ports=createTerrainPortGroup([c,r])
 try{
  for(const [id,g] of [['left',patch(-12,0)],['right',patch(0,12)]])ports.addTerrain(id,g.vertices,g.indices)
  c.sync([])
  const actor={x:-1,y:0,z:0,r:.36,vx:0,vz:0,vy:0,grounded:true},samples=[]
  for(let i=0;i<120;i++){c.step(actor,dt,{dx:.025,dz:0,onSupport:n=>samples.push(n)})}
  assert.ok(actor.x>1.9&&actor.grounded&&Math.abs(actor.y)<.04,JSON.stringify(actor))
  assert.ok(samples.filter(Boolean).length>=115&&samples.filter(Boolean).every(n=>n.y>.999))
  const before={...actor};const candidate=c.probeAdoption(actor,dt,{dx:.02,dz:0})
  assert.ok(candidate?.grounded);assert.deepEqual(actor,before)
  assert.equal(c.clearSegment({x:0,y:2,z:0},{x:0,y:-1,z:0}),false)
  assert.equal(r.clearSegment({x:0,y:2,z:0},{x:0,y:-1,z:0}),false)
  assert.equal(c.clearSegment({x:-4,y:1,z:0},{x:4,y:1,z:0}),true)
  assert.equal(ports.terrainCount,2);assert.equal(c.terrainCount,2);assert.equal(r.terrainCount,2)
 }finally{ports.dispose();c.dispose();r.dispose()}
})
