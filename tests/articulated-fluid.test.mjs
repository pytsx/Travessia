import assert from 'node:assert/strict'
import {test} from 'node:test'
import R from '@dimforge/rapier3d-compat'
import {generateWorld} from '@travessia/engine'
import {rapierTerrain} from '@travessia/engine/character-controller'
import {Quaternion,Vector3} from 'three'
import {fieldFluidSampler,createFluidSegment,prepareFluidBatch} from '../engine/src/articulation/fluid.js'
await R.init()
const dt=1/60,r=.2,volume=4*Math.PI*r**3/3
const water=({surface=1,current={x:0,y:0,z:0},density=1000}={})=>()=>({surface,density,velocity:current})
function create({gravity=9.81,y=0,x=0,z=0,mass=1000*volume,shape=R.ColliderDesc.ball(r),rotation,velocity={x:0,y:0,z:0}}={}){
 const world=new R.World({x:0,y:-gravity,z:0});world.timestep=dt
 const desc=R.RigidBodyDesc.dynamic().setTranslation(x,y,z).setLinvel(velocity.x,velocity.y,velocity.z)
 if(rotation)desc.setRotation(rotation)
 const body=world.createRigidBody(desc),collider=world.createCollider(shape.setMass(mass),body)
 return {world,body,collider,close(){world.free()}}
}
const snapshot=b=>({at:b.translation(),rotation:b.rotation(),velocity:b.linvel(),omega:b.angvel(),sleep:b.isSleeping()})
const energy=(b,v)=>{const u=b.linvel();return .5*b.mass()*((u.x-v.x)**2+(u.y-v.y)**2+(u.z-v.z)**2)}
const close=(x,y,tol=1e-8)=>assert.ok(Math.abs(x-y)<tol,`${x} vs ${y}`)
const makeField=frozen=>generateWorld({generator:'terrain',seed:234891,size:[112,112],margin:16,resolution:64,biome:'neutral-river',hour:12,weather:'clear',valley:{variant:1,amplitude:13,radius:5,frozen},water:{components:[[1.3,.86,2,.052],[2.8,-.82,2.6,.023]],sharpness:.18,current:[.52,.04]}})

test('actual native field water surface/current uses grounded depth, waves, no bridge/frozen/dry',()=>{
 const field=makeField(false),sample=fieldFluidSampler(field),x=16,z=field.river(x),t=1.23,swell=1.17
 const measured=field.submerged({x,z,y:0,support:0,grounded:true,vy:0},t,swell)
 assert.ok(measured>.1)
 const a=sample(x,z,t,swell);assert.equal(a.surface,field.height(x,z)+measured)
 assert.deepEqual(a.velocity,{x:.52,y:0,z:.04})
 assert.notEqual(sample(x,z,t,swell).surface,sample(x,z,t+.4,swell).surface)
 assert.equal(sample(0,field.crossing,t,swell),null)
 assert.equal(sample(x,z+field.radius(x)+8,t,swell),null)
 const frozen=makeField(true);assert.equal(fieldFluidSampler(frozen)(x,frozen.river(x),t,swell),null)
})

test('native ball fully submerged neutral buoyancy; partial immersion bounded and centered below COM',()=>{
 const a=create();try{
  const f=createFluidSegment({...a,displacedVolume:volume,dragCoefficient:0})
  assert.equal(f.sites,6);close(f.geometryVolume,volume,1e-8)
  const half=f.apply({tick:0,time:0,sample:water({surface:0})})
  close(half.wetVolume,volume/2,1e-8);close(half.center[1],-3*r/8,1e-8)
  assert.equal(half.dragWork,0);close(half.buoyancyImpulse,1000*9.81*volume/2*dt,1e-7)
  assert.throws(()=>f.apply({tick:0,time:0,sample:water()}),/repeated/)
  a.world.step();f.finish(0)
 }finally{a.close()}
 const b=create();try{
  const f=createFluidSegment({...b,displacedVolume:volume,dragCoefficient:0})
  for(let i=0;i<120;i++){
   const q=f.apply({tick:i,time:i*dt,sample:water()});close(q.wetVolume,volume,1e-8);close(q.center[1],b.collider.translation().y,1e-7)
   b.world.step();f.finish(i)
  }
  assert.ok(Math.abs(b.body.translation().y)<1e-4&&Math.abs(b.body.linvel().y)<1e-4,JSON.stringify(snapshot(b.body)))
 }finally{b.close()}
})

test('capsule and rotated cuboid quadrature use exact total volumes, bounded immersed volume and centroid',()=>{
 const h=.3,rr=.14,ext=[.12,.2,.08],cases=[
  [()=>R.ColliderDesc.capsule(h,rr),2*h*Math.PI*rr**2+4*Math.PI*rr**3/3,24],
  [()=>R.ColliderDesc.cuboid(...ext),8*ext.reduce((a,b)=>a*b),8]]
 for(const [shape,displacement,sites] of cases){
  const rotation={x:0,y:0,z:Math.sin(.3),w:Math.cos(.3)},a=create({shape:shape(),mass:1000*displacement,rotation,gravity:0})
  try{
   const f=createFluidSegment({...a,displacedVolume:displacement,dragCoefficient:0,gravity:0})
   assert.equal(f.sites,sites);close(f.geometryVolume,displacement,1e-8)
   const levels=[-2,-.3,-.15,0,.15,.3,2],observed=[]
   for(const [i,surface] of levels.entries()){
    const q=f.apply({tick:i,time:i*dt,sample:water({surface})});observed.push(q.wetVolume)
    assert.ok(q.wetVolume>=0&&q.wetVolume<=displacement+1e-10)
    if(q.center)assert.ok(q.center.every(Number.isFinite))
    a.world.step();f.finish(i)
   }
   assert.equal(observed[0],0);close(observed[3],displacement/2,1e-8);close(observed.at(-1),displacement,1e-8)
   assert.ok(observed.every((v,i)=>!i||v>=observed[i-1]-1e-9))
  }finally{a.close()}
 }
})

test('native current-relative drag cannot reverse direction or add relative kinetic energy',()=>{
 const current={x:.52,y:0,z:.04},a=create({gravity:0,velocity:{x:9,y:0,z:-3}})
 try{
  const f=createFluidSegment({...a,displacedVolume:volume,dragCoefficient:3,gravity:0})
  let previous=energy(a.body,current)
  for(let i=0;i<100;i++){
   const before=a.body.linvel(),q=f.apply({tick:i,time:i*dt,sample:water({current})}),after=a.body.linvel()
   const dot=(before.x-current.x)*(after.x-current.x)+(before.y-current.y)*(after.y-current.y)+(before.z-current.z)*(after.z-current.z)
   assert.ok(q.dragWork<=0&&dot>=-1e-6)
   const actual=energy(a.body,current);assert.ok(actual<=previous+1e-6)
   close(actual-previous,q.dragWork,Math.max(2e-4,previous*1e-6));previous=actual
   a.world.step();f.finish(i)
  }
  assert.ok(previous<1)
 }finally{a.close()}
})

test('dry/frozen/bridge fluid calls no impulses and is native-state identical to no-fluid control',()=>{
 const ordinary=makeField(false),frozen=makeField(true)
 const fixtures=[[ordinary,16,ordinary.river(16)+ordinary.radius(16)+8],[ordinary,0,ordinary.crossing],[frozen,16,frozen.river(16)]]
 for(const [field,x,z] of fixtures){
  const a=create({x,y:field.height(x,z)+1,z,velocity:{x:.02,y:0,z:.01}}),b=create({x,y:field.height(x,z)+1,z,velocity:{x:.02,y:0,z:.01}})
  try{
   let calls=0
   for(const name of ['applyImpulse','applyImpulseAtPoint','addForce','addTorque']){
    const native=a.body[name].bind(a.body);a.body[name]=(...args)=>{calls++;return native(...args)}
   }
   const s=fieldFluidSampler(field),f=createFluidSegment({...a,displacedVolume:volume,dragCoefficient:.8})
   for(let i=0;i<120;i++){
    const q=f.apply({tick:i,time:i*dt,sample:s,swell:1.17});assert.equal(q.wetVolume,0)
    a.world.step();b.world.step();f.finish(i);assert.deepEqual(snapshot(a.body),snapshot(b.body))
   }
   assert.equal(calls,0)
  }finally{a.close();b.close()}
 }
})

test('same initial native state and fixed fluid clock replay exactly; invalid sample and volume fail before impulses',()=>{
 const f=makeField(false),x=16,z=f.river(x),opts={x,y:f.height(x,z)+.15,z,velocity:{x:.8,y:-.1,z:.1}}
 const a=create(opts),b=create(opts)
 try{
  assert.throws(()=>createFluidSegment({...a,displacedVolume:volume*5,dragCoefficient:1}),/Unbounded/)
  const sa=createFluidSegment({...a,displacedVolume:volume,dragCoefficient:.8}),sb=createFluidSegment({...b,displacedVolume:volume,dragCoefficient:.8}),sample=fieldFluidSampler(f)
  const before=snapshot(a.body);let n=0
  assert.throws(()=>sa.apply({tick:0,time:0,sample:(...args)=>++n===3?{surface:NaN,density:1000,velocity:{x:0,y:0,z:0}}:sample(...args)}),/Invalid native fluid/)
  assert.deepEqual(snapshot(a.body),before)
  for(let i=0;i<120;i++){
   const input={tick:i,time:i*dt,sample,swell:1.17},ra=sa.apply(input),rb=sb.apply(input)
   assert.deepEqual(ra,rb);a.world.step();b.world.step();sa.finish(i);sb.finish(i);assert.deepEqual(snapshot(a.body),snapshot(b.body))
  }
 }finally{a.close();b.close()}
})


test('temporary native buoyancy force and torque remove only their contributions, no duplicate or persistent writer',()=>{
 const a=create({shape:R.ColliderDesc.cuboid(.13,.2,.1),mass:1000*8*.13*.2*.1,rotation:{x:0,y:0,z:Math.sin(.3),w:Math.cos(.3)}})
 try{
  const f=createFluidSegment({...a,displacedVolume:8*.13*.2*.1,dragCoefficient:0})
  a.body.addForce({x:2,y:3,z:4},true);a.body.addTorque({x:1,y:2,z:3},true)
  const q=f.apply({tick:0,time:0,sample:water({surface:0})});assert.ok(q.buoyancyImpulse>0)
  assert.throws(()=>f.apply({tick:1,time:dt,sample:water()}),/repeated/)
  assert.throws(()=>f.finish(1),/Unmatched/)
  a.body.addForce({x:0,y:.125,z:0},true);a.body.addTorque({x:0,y:0,z:.25},true)
  a.world.step();f.finish(0)
  const force=a.body.userForce(),torque=a.body.userTorque()
  close(force.x,2,1e-6);close(force.y,3.125,1e-5);close(force.z,4,1e-6)
  close(torque.x,1,1e-6);close(torque.y,2,1e-6);close(torque.z,3.25,1e-5)
  assert.throws(()=>f.finish(0),/Unmatched/)
 }finally{a.close()}
})


test('native net upward and downward acceleration follows density, not assisted standing',()=>{
 for(const solidDensity of [800,1200]){
  const a=create({mass:solidDensity*volume});try{
   const f=createFluidSegment({...a,displacedVolume:volume,dragCoefficient:0})
   const receipt=f.apply({tick:0,time:0,sample:water()})
   close(receipt.buoyancyImpulse,1000*volume*9.81*dt,1e-8)
   close(a.body.userForce().y,1000*volume*9.81,1e-4)
   try{a.world.step()}finally{f.finish(0)}
   close(a.body.linvel().y,(1000/solidDensity-1)*9.81*dt,1e-6)
   assert.deepEqual({...a.body.userForce()},{x:0,y:0,z:0});assert.deepEqual({...a.body.userTorque()},{x:0,y:0,z:0})
  }finally{a.close()}
 }
})

test('error after staging rolls back native force in finally without touching another writer',()=>{
 const a=create({shape:R.ColliderDesc.cuboid(.13,.2,.1),mass:1000*8*.13*.2*.1,rotation:{x:0,y:0,z:Math.sin(.3),w:Math.cos(.3)}})
 try{
  const f=createFluidSegment({...a,displacedVolume:8*.13*.2*.1,dragCoefficient:0})
  a.body.addForce({x:2,y:3,z:4},true);a.body.addTorque({x:1,y:2,z:3},true)
  // The partial rotated box has a nonzero buoyancy moment. Simulate a
  // native error before the torque write; the already-added force is removed.
  const torque=a.body.addTorque.bind(a.body);let injected=0
  a.body.addTorque=(...args)=>{if(++injected===1)throw Error('fixture native torque failure');return torque(...args)}
  assert.throws(()=>f.apply({tick:0,time:0,sample:water({surface:0})}),/fixture native torque failure/)
  assert.deepEqual({...a.body.userForce()},{x:2,y:3,z:4});assert.deepEqual({...a.body.userTorque()},{x:1,y:2,z:3})
  a.body.addTorque=torque
  const result=f.apply({tick:1,time:dt,sample:water({surface:0})});assert.ok(result.wetVolume>0)
  assert.throws(()=>{try{throw Error('fixture world step failure')}finally{f.finish(1)}},/fixture world step failure/)
  const force=a.body.userForce(),moment=a.body.userTorque();close(force.x,2,1e-6);close(force.y,3,1e-5);close(force.z,4,1e-6)
  close(moment.x,1,1e-6);close(moment.y,2,1e-6);close(moment.z,3,1e-5)
 }finally{a.close()}
})


test('same native river terrain and two jointed segments: no-fluid/dry exact, real water alone changes force/trajectory',()=>{
 const field=makeField(false),x=16,z=field.river(x),floor=field.height(x,z),surface=fieldFluidSampler(field),rr=.10,h=.08,v=2*h*Math.PI*rr**2+4*Math.PI*rr**3/3
 const setup=()=>{
  const world=new R.World({x:0,y:-9.81,z:0});world.timestep=dt;world.integrationParameters.numSolverIterations=8
  world.createCollider(rapierTerrain(field,72,field.resolution))
  const specs=[{y:floor+.23,density:1100},{y:floor+.63,density:900}],parts=[]
  for(const spec of specs){const body=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x,spec.y,z));const collider=world.createCollider(R.ColliderDesc.capsule(h,rr).setMass(v*spec.density),body);const segment=createFluidSegment({body,collider,displacedVolume:v,dragCoefficient:.8});parts.push({body,segment})}
  const joint=world.createImpulseJoint(R.JointData.spherical({x:0,y:.2,z:0},{x:0,y:-.2,z:0}),parts[0].body,parts[1].body,true);joint.setContactsEnabled(false)
  return {world,parts,joint,close(){world.free()}}
 }
 const noFluid=setup(),dry=setup(),wet=setup()
 const anchor=(b,y)=>new Vector3(0,y,0).applyQuaternion(new Quaternion().copy(b.rotation())).add(b.translation())
 let maxGap=0,wetTicks=0,maxLift=0
 try{
  for(let tick=0;tick<120;tick++){
   const opened=[]
   try{
    for(const p of dry.parts){const r=p.segment.apply({tick,time:tick*dt,sample:()=>null});opened.push(p.segment);assert.equal(r.wetVolume,0)}
    for(const p of wet.parts){const r=p.segment.apply({tick,time:tick*dt,sample:surface,swell:1.17});opened.push(p.segment);assert.ok(r.wetVolume<=v+1e-10&&r.dragWork<=0&&r.buoyancyImpulse<=1000*v*9.81*dt+1e-8);wetTicks+=Number(r.wetVolume>0);maxLift=Math.max(maxLift,r.buoyancyImpulse)}
    for(const h of [noFluid,dry,wet])h.world.step()
   }finally{for(const segment of opened.reverse())segment.finish(tick)}
   for(let i=0;i<2;i++){assert.deepEqual(snapshot(noFluid.parts[i].body),snapshot(dry.parts[i].body));const b=wet.parts[i].body;assert.ok(Math.hypot(...Object.values(b.userForce()))<1e-5&&Math.hypot(...Object.values(b.userTorque()))<1e-5)}
   maxGap=Math.max(maxGap,anchor(wet.parts[0].body,.2).distanceTo(anchor(wet.parts[1].body,-.2)))
  }
  assert.ok(wetTicks>120&&maxLift>0&&wet.joint.isValid());assert.ok(maxGap<.015,`joint gap ${maxGap}`)
  const difference=new Vector3().copy(noFluid.parts[0].body.translation()).distanceTo(wet.parts[0].body.translation());assert.ok(difference>.03,`trajectory difference ${difference}`)
  console.log({sameTerrainDryExact:120,wetTicks,maxLift,maxGap,difference})
 }finally{noFluid.close();dry.close();wet.close()}
})


test('whole native batch validates all segments before force or drag, and discards failed plans',()=>{
 const a=create({x:-1,velocity:{x:2,y:0,z:0}}),b=create({x:1,velocity:{x:-2,y:0,z:0}})
 try{
  const segments=[a,b].map(v=>createFluidSegment({...v,displacedVolume:volume,dragCoefficient:1}))
  const before=[a,b].map(v=>snapshot(v.body)),native=[a,b].map(v=>({force:{...v.body.userForce()},torque:{...v.body.userTorque()}}))
  const invalid=(x)=>x>0?{surface:NaN,density:1000,velocity:{x:0,y:0,z:0}}:water()()
  assert.throws(()=>prepareFluidBatch(segments,{tick:0,time:0,sample:invalid}),/Invalid native fluid/)
  for(const [i,v] of [a,b].entries()){
   assert.deepEqual(snapshot(v.body),before[i]);assert.deepEqual({...v.body.userForce()},native[i].force);assert.deepEqual({...v.body.userTorque()},native[i].torque)
  }
  const batch=prepareFluidBatch(segments,{tick:0,time:0,sample:water()})
  assert.deepEqual([a,b].map(v=>snapshot(v.body)),before)
  batch.stage()
  assert.deepEqual([a,b].map(v=>snapshot(v.body)),before,'continuous forces not yet integrated; no drag applied')
  const receipts=batch.commit();assert.equal(receipts.length,2);assert.ok(receipts.every(v=>v.dragWork<0))
  assert.throws(()=>batch.commit(),/Unmatched/)
  try{a.world.step();b.world.step()}finally{batch.finish()}
  for(const v of [a,b])assert.ok(Math.hypot(...Object.values(v.body.userForce()))<1e-6)
 }finally{a.close();b.close()}
})

test('native force-stage failure cleans every earlier segment, no drag or world advancement',()=>{
 const a=create({x:-1,velocity:{x:2,y:0,z:0}}),b=create({x:1,velocity:{x:-2,y:0,z:0}})
 try{
  const segments=[a,b].map(v=>createFluidSegment({...v,displacedVolume:volume,dragCoefficient:1}))
  for(const v of [a,b])v.body.addForce({x:1,y:2,z:3},true)
  const before=[a,b].map(v=>snapshot(v.body))
  const native=b.body.addForce.bind(b.body);let writes=0
  b.body.addForce=(...args)=>{if(++writes===1)throw Error('native stage failure');return native(...args)}
  const batch=prepareFluidBatch(segments,{tick:0,time:0,sample:water()})
  assert.throws(()=>batch.stage(),/native stage failure/)
  for(const [i,v] of [a,b].entries()){
   assert.deepEqual(snapshot(v.body),before[i]);assert.deepEqual({...v.body.userForce()},{x:1,y:2,z:3})
  }
  b.body.addForce=native
  const next=prepareFluidBatch(segments,{tick:1,time:dt,sample:water()});next.stage();next.commit()
  try{a.world.step();b.world.step()}finally{next.finish()}
  for(const v of [a,b])for(const [i,axis] of ['x','y','z'].entries())close(v.body.userForce()[axis],i+1,1e-5)
 }finally{a.close();b.close()}
})
