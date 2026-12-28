import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {actor,data} from './body-rig.mjs'
import {calibrateFluidMesh} from './calibrate-fluid-mesh.mjs'
import {rigidWorld} from '../engine/src/rigid-bodies.js'
import {fieldFluidSampler} from '../engine/src/articulation/fluid.js'
import {relief} from '../games/divina-comedia/src/relevo.js'
const fixture=JSON.parse(readFileSync(new URL('./fixtures/impact-stance.json',import.meta.url),'utf8'))
const {recipe,extent,resolution,loadShapes,bones}=fixture,take=fixture.takes[0],dt=1/60
const field=relief(1,take.seed),nativeField={resolution,step:2*extent/resolution,height:field.height}
// The reference asset is watertight. Offline volume integration assigns
// each interior ray interval once, distributed by interpolated skin weights
// mapped to the nearest owned skeletal ancestor. This is a calibrated
// avatar envelope (not a physiological human density claim).
const calibrationRig=actor(),calibration=calibrateFluidMesh({source:data.man,rig:calibrationRig.rig,recipe,cell:.0025}),coarser=calibrateFluidMesh({source:data.man,rig:calibrationRig.rig,recipe,cell:.005})
calibrationRig.rig.skeleton.dispose()
assert.ok(calibration.error<.001&&coarser.error<.001)
assert.ok(recipe.segments.every(s=>Math.abs(calibration.volume[s.id]-coarser.volume[s.id])/calibration.volume[s.id]<.01))
const profile={version:1,scale:1,segments:Object.fromEntries(recipe.segments.map(s=>[s.id,{displacedVolume:calibration.volume[s.id],dragCoefficient:.8}]))}
const totalVolume=Object.values(profile.segments).reduce((a,v)=>a+v.displacedVolume,0)
assert.ok(Math.abs(totalVolume-calibration.total)<1e-10)
const actualWater=fieldFluidSampler(field)
const here={x:-6.308322661318782,z:11.250139324146199}
const samplePose=({rig,parent},pos)=>{
  const {parent:matrix,joints}=take.frames[0]
  parent.matrixAutoUpdate=false;parent.matrix.fromArray(matrix)
  const t=parent.matrix.elements,from={x:t[12],z:t[14]}
  t[12]=pos.x;t[14]=pos.z;t[13]+=field.height(pos.x,pos.z)-field.height(from.x,from.z)
  for(const [i,row] of joints.entries()){const b=i===0?rig.root:rig.bones[bones[i]];b.position.fromArray(row);b.quaternion.fromArray(row,3)}
  parent.updateMatrixWorld(true)
}
function setup(mode,pos=here){
  const r=actor(),physics=rigidWorld(nativeField,{extent,contactHz:120,bodyLimit:24,jointLimit:23,
    ...(mode==='none'?{}:{articulatedFluid:{sample:mode==='dry'?()=>null:actualWater,audit:true}})})
  for(const [i,s] of take.solids.entries())physics.add({id:i+1,shape:'cylinder',...s,y:field.height(s.x,s.z)})
  samplePose(r,pos)
  physics.step()
  const options={id:1,rig:r.rig,recipe,velocity:take.velocity,predictContacts:true,loadShapes:new Map(loadShapes),...(mode==='none'?{}:{fluidProfile:profile})}
  let lease
  try{lease=physics.attachBody(options)}catch(error){physics.dispose();r.rig.skeleton.dispose();throw error}
  lease.impact(...take.hit)
  return {physics,lease,close(){lease.dispose();assert.equal(physics.articulatedCount+physics.articulatedJoints,0);physics.dispose();r.rig.skeleton.dispose()}}
}
const state=l=>{const f=l.frame;return {state:f.state,center:f.center.toArray(),velocity:f.velocity.toArray(),margin:f.margin,tilt:f.tilt,spin:f.spin,gap:f.gap,penetration:f.penetration,joints:f.joints.map(j=>[j.id,j.angle,j.error,...(j.axes??[]).map(x=>x.angle)])}}
test('real Aqueronte native 15-segment rig: dry opt-in equals no-fluid; actual river alters motion only via bounded forces',()=>{
 const a=setup('none'),b=setup('dry'),c=setup('wet'),d=setup('wet')
 let maxGap=0,maxPenetration=0,maxDryPenetration=0,maxLift=0,maxWet=0,wetTicks=0,maxDelta=0,maxForceResidual=0,maxTorqueResidual=0,wetDeepest,dryDeepest,first
 try{
  assert.ok(field.depth(here.x,here.z)>.6)
  for(let i=0;i<240;i++){
   for(const o of [a,b,c,d])o.physics.step(undefined,{time:i*dt,swell:1})
   assert.deepEqual(state(a.lease),state(b.lease));assert.deepEqual(state(c.lease),state(d.lease))
   assert.equal(b.physics.articulatedFluidReceipt.length,recipe.segments.length)
   assert.ok(b.physics.articulatedFluidReceipt.every(v=>v.wetVolume===0&&v.buoyancyImpulse===0&&v.dragWork===0))
   const rows=c.physics.articulatedFluidReceipt;assert.deepEqual(rows,d.physics.articulatedFluidReceipt)
   assert.equal(rows.length,recipe.segments.length);assert.ok(rows.every(v=>v.body===1&&v.dragWork<=0))
   maxForceResidual=Math.max(maxForceResidual,...rows.map(v=>v.forceResidual));maxTorqueResidual=Math.max(maxTorqueResidual,...rows.map(v=>v.torqueResidual))
   assert.ok(rows.every(v=>v.forceResidual<1e-5&&v.torqueResidual<1e-5),'actual native staging leaves no persistent force or torque')
   const volume=rows.reduce((sum,v)=>sum+v.wetVolume,0),lift=rows.reduce((sum,v)=>sum+v.buoyancyImpulse,0)
   assert.ok(volume<=totalVolume+1e-10&&lift<=1000*totalVolume*9.81*dt+1e-8)
   if(i===0)first={dry:a.lease.frame.penetration,wet:c.lease.frame.penetration,dryContact:a.lease.frame.deepest,wetContact:c.lease.frame.deepest}
   if(a.lease.frame.penetration>maxDryPenetration){maxDryPenetration=a.lease.frame.penetration;dryDeepest={tick:i,...a.lease.frame.deepest}}
   if(c.lease.frame.penetration>maxPenetration){maxPenetration=c.lease.frame.penetration;wetDeepest={tick:i,...c.lease.frame.deepest}}
   maxGap=Math.max(maxGap,c.lease.frame.gap);maxLift=Math.max(maxLift,lift);maxWet=Math.max(maxWet,volume);wetTicks+=Number(volume>0)
   maxDelta=Math.max(maxDelta,a.lease.frame.center.distanceTo(c.lease.frame.center))
  }
  assert.ok(wetTicks>60&&maxDelta>.03&&maxGap<.02,JSON.stringify({wetTicks,maxDelta,maxGap}))
  console.log({calibration:{total:calibration.total,relativeError:calibration.error,edges:calibration.watertightEdges,intervals:calibration.intervals,density:calibration.density},dryExact:240,wetReplayExact:240,maxDelta,maxGap,maxPenetration,maxDryPenetration,first,wetDeepest,dryDeepest,maxLift,maxWet,totalVolume,wetTicks,maxForceResidual,maxTorqueResidual,finalDry:a.lease.frame.state,finalWet:c.lease.frame.state})
 }finally{for(const o of [a,b,c,d])o.close()}
})


test('native opted-in lease rejects missing/backward clock before integration and cleans up release',()=>{
 const a=setup('wet')
 try{
  assert.throws(()=>a.physics.step(),/Missing articulated fluid clock/)
  a.physics.step(undefined,{time:1,swell:1})
  const frame=state(a.lease),receipt=a.physics.articulatedFluidReceipt
  assert.throws(()=>a.physics.step(undefined,{time:.9,swell:1}),/Missing articulated fluid clock/)
  assert.deepEqual(state(a.lease),frame);assert.deepEqual(a.physics.articulatedFluidReceipt,receipt)
  a.physics.step(undefined,{time:1+dt,swell:1})
  a.lease.dispose();assert.equal(a.physics.articulatedCount+a.physics.articulatedJoints,0)
  a.physics.step();assert.deepEqual(a.physics.articulatedFluidReceipt,[])
 }finally{a.close()}
})

test('incomplete or impossible displaced profile rejects before native lease persistence',()=>{
 const r=actor(),physics=rigidWorld(nativeField,{extent,articulatedFluid:{sample:actualWater}})
 try{
  samplePose(r,here)
  const opts={id:1,rig:r.rig,recipe,velocity:take.velocity,predictContacts:true,loadShapes:new Map(loadShapes)}
  assert.throws(()=>physics.attachBody({...opts,fluidProfile:{...profile,segments:{pelvis:profile.segments.pelvis}}}),/Invalid articulated fluid profile/)
  assert.equal(physics.articulatedCount+physics.articulatedJoints,0)
  assert.throws(()=>physics.attachBody({...opts,fluidProfile:{...profile,scale:2}}),/calibration scale mismatch/)
  assert.equal(physics.articulatedCount+physics.articulatedJoints,0)
  const invalid=structuredClone(profile);invalid.segments.hand_r.displacedVolume=500
  assert.throws(()=>physics.attachBody({...opts,fluidProfile:invalid}),/Unbounded displaced volume/)
  assert.equal(physics.articulatedCount+physics.articulatedJoints,0)
  const lease=physics.attachBody({...opts,fluidProfile:profile});assert.equal(physics.articulatedCount,recipe.segments.length);lease.dispose()
  assert.equal(physics.articulatedCount+physics.articulatedJoints,0)
 }finally{physics.dispose();r.rig.skeleton.dispose()}
})

// Two exact original game dry acquisition fixtures, with the actual real
// terrain and native body. No fake empty-fluid sampler for this gate: every
// native segment must actually observe zero water throughout the recovery.
test('actual dry terrain recovery/controlled handoff remains bit-identical with optional aquatic admission',()=>{
 for(const t of fixture.takes){
  const terrain=relief(1,t.seed),localField={resolution,step:2*extent/resolution,height:terrain.height}
  function run(gated){
   const {parent,rig}=actor(),physics=rigidWorld(localField,{extent,contactHz:120,bodyLimit:24,jointLimit:23,...(gated?{articulatedFluid:{sample:fieldFluidSampler(terrain)}}:{})})
   let lease,rest=0,attempted=false,returnAt,attemptAt
   const output=[]
   const sample=({parent:matrix,joints})=>{parent.matrixAutoUpdate=false;parent.matrix.fromArray(matrix);for(const [i,row] of joints.entries()){const b=i===0?rig.root:rig.bones[bones[i]];b.position.fromArray(row);b.quaternion.fromArray(row,3)}parent.updateMatrixWorld(true)}
   try{
    for(const [i,solid] of t.solids.entries())physics.add({id:i+1,shape:'cylinder',...solid,y:terrain.height(solid.x,solid.z)})
    sample(t.frames[0]);for(let i=0;i<20+t.tick;i++)physics.step()
    lease=physics.attachBody({id:1,rig,recipe,velocity:t.velocity,predictContacts:true,loadShapes:new Map(loadShapes),...(gated?{fluidProfile:profile,aquaticRecovery:true}:{})})
    lease.impact(...t.hit)
    for(let tick=t.tick;tick<1000;tick++){
     if(t.frames[tick-t.tick+1]){sample(t.frames[tick-t.tick+1]);lease.intent(rig)}
     if(!attempted&&rest>=24){attempted=true;assert.ok(lease.recover(true));attemptAt=tick}
     physics.step(undefined,{time:tick*dt,swell:1})
     const f=lease.frame
     if(gated){
      assert.ok(physics.articulatedFluidReceipt.length===recipe.segments.length&&physics.articulatedFluidReceipt.every(v=>v.wetVolume===0),'claimed dry actual rig must be dry at all segment centers/quadrature sites')
      assert.equal(lease.aquaticReceipt.decision,'legacy');assert.equal(lease.aquaticReceipt.adoptionDecision,'legacy')
     }
     rest=f.state==='resting'?rest+1:0
     output.push({...state(lease),reactions:f.reactions,control:f.control,contacts:f.contacts.map(c=>({id:c.id,signed:c.signed,point:c.point.toArray()}))})
     if(f.state==='controlled'){returnAt=tick;assert.ok(lease.handoff());break}
    }
    assert.ok(attemptAt!==undefined&&returnAt!==undefined&&returnAt-attemptAt<480)
    assert.equal(physics.articulatedCount+physics.articulatedJoints,0)
    return {output,attemptAt,returnAt}
   }finally{lease?.dispose();physics.dispose();rig.skeleton.dispose()}
  }
  const pristine=run(false),gated=run(true);assert.deepEqual(gated,pristine)
  console.log({seed:t.seed,dryExactTicks:gated.output.length,attemptAt:gated.attemptAt,controlledHandoff:gated.returnAt})
 }
})

test('whole actual native lease preflight failure permits clean retry, irreversible native integration failure faults owning world',async()=>{
 const {default:R}=await import('@dimforge/rapier3d-compat')
 const r=actor();let malformed=false
 const physics=rigidWorld(nativeField,{extent,articulatedFluid:{sample:(...args)=>malformed?{surface:NaN,density:1000,velocity:{x:0,y:0,z:0}}:actualWater(...args)}})
 let lease
 try{
  samplePose(r,here)
  lease=physics.attachBody({id:1,rig:r.rig,recipe,velocity:take.velocity,predictContacts:true,loadShapes:new Map(loadShapes),fluidProfile:profile,aquaticRecovery:true})
  lease.impact(...take.hit)
  physics.step(undefined,{time:0,swell:1});const old=state(lease),oldReceipt=physics.articulatedFluidReceipt
  malformed=true
  assert.throws(()=>physics.step(undefined,{time:dt,swell:1}),/Invalid native fluid sample/)
  assert.deepEqual(state(lease),old);assert.deepEqual(physics.articulatedFluidReceipt,oldReceipt);assert.equal(physics.canAttachBody(1),true)
  malformed=false;physics.step(undefined,{time:dt,swell:1})
  // Inject only a failure in the actual native integrator after temporary
  // forces/drag have been staged. The owner must not resume a partial tick.
  const oldStep=R.World.prototype.step
  R.World.prototype.step=function(){throw Error('fixture native integrator failure')}
  try{assert.throws(()=>physics.step(undefined,{time:2*dt,swell:1}),/dispose owning world/)}
  finally{R.World.prototype.step=oldStep}
  assert.equal(physics.canAttachBody(1),false)
  assert.throws(()=>physics.step(undefined,{time:2*dt,swell:1}),/dispose owning world/)
 }finally{lease?.dispose();assert.equal(physics.articulatedCount+physics.articulatedJoints,0);physics.dispose();r.rig.skeleton.dispose()}
})
