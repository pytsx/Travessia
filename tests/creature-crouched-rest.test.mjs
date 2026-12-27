import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'

test('authored crouched creature rests on real feet and palms, transfers to patrol and alert without bind pose or root motion',async()=>{
 const {outputFiles:[out]}=await build({stdin:{resolveDir:process.cwd(),contents:`
 import * as T from 'three'
 import {actors,humanRig,skin,fixedClipPose} from './engine/src/humans.js'
 import {createQuadrupedPresentation,extendedCreatureProfile} from './engine/src/quadruped-presentation.js'
 import {createTerminalSidePose} from './engine/src/terminal-side-pose.js'
 import {proportionHumanoid,creatureArmProportion} from './engine/src/humanoid-proportion.js'
 const data=await actors(),s=proportionHumanoid(data.man,creatureArmProportion),rows=[]
 const restCrouch={hipHeight:.36,hipForward:-.06,handX:.28,handZ:.48,footX:.19,footZ:.16,enterSeconds:.38,leaveSeconds:.24}
 for(const scale of [1,1.24])for(const slope of [0,.12])for(const exit of ['patrol','alert']){
  const actor=new T.Group();actor.scale.setScalar(scale);actor.position.set(2,.12,1);actor.rotation.y=.35
  const rig=humanRig(actor,s),mesh=skin(rig.root,rig.skeleton,s.points,s.joints,s.weights,s.indices,null,new T.MeshBasicMaterial());const floor=(x,z)=>slope*z
  actor.position.y=floor(actor.position.x,actor.position.z);actor.updateMatrixWorld(true)
  const clip=k=>fixedClipPose(rig,data.clips[k],data.clips[k].duration*.25),pose=createQuadrupedPresentation({rig,mesh,floor,profile:{...extendedCreatureProfile,restCrouch},sampleSeated:clip('sit-idle'),sampleCrouched:clip('crouch-idle')})
  const terminal=createTerminalSidePose({rig,mesh,floor,sampleCrouched:clip('crouch-idle'),sampleFoldedArms:clip('sit-idle')})
  const at=n=>rig.bones[n].getWorldPosition(new T.Vector3()),local=n=>actor.worldToLocal(at(n)),quat=()=>[rig.root,...Object.values(rig.bones)].map(b=>b.quaternion.clone().normalize())
  const gap=()=>{actor.updateMatrixWorld(true);mesh.skeleton.update();let min=Infinity;const p=new T.Vector3();for(let i=0;i<mesh.geometry.attributes.position.count;i++){mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld);min=Math.min(min,p.y-floor(p.x,p.z))};return min/scale}
  const angular=(a,b)=>Math.max(...a.map((q,i)=>q.angleTo(b[i])))
  const capture=()=>({root:rig.root.position.clone(),q:quat()})
  const parent=actor.matrixWorld.clone(),start=pose.apply({state:'patrol',speed:0}),startPose=capture();let last=startPose,maxAngle=0,min=Infinity,maxLength=0,transitionRows=[],jumps=[]
  for(let i=0;i<=30;i++){const r=pose.apply({state:'seated',elapsed:i/60,dt:1/60,speed:0});const next=capture();const angle=angular(last.q,next.q);if(angle>maxAngle){maxAngle=angle;jumps.push({in:i,angle,bone:['root',...Object.keys(rig.bones)][last.q.findIndex((q,j)=>q.angleTo(next.q[j])===angle)]})};last=next;min=Math.min(min,gap());maxLength=Math.max(maxLength,...Object.values(r.slots).map(v=>Math.abs(v.lengthError??0)/scale));transitionRows.push({i,transition:r.transition,planted:Object.values(r.slots).filter(v=>v.planted).length,gap:gap()})}
  const stable=pose.apply({state:'seated',elapsed:2}),seated=capture(),pelvis=local('pelvis').toArray(),head=local('Head').toArray(),feet=['foot_l','foot_r'].map(n=>local(n).toArray()),palms=['hand_l','hand_r'].map(n=>local(n).toArray()),stableGap=gap()
  const hold=pose.apply({state:'seated',elapsed:3}),holdPose=capture(),repeat=angular(seated.q,holdPose.q)+seated.root.distanceTo(holdPose.root)
  let firstExit,maxExit=0,minExit=Infinity;last=holdPose
  for(let i=0;i<=18;i++){const dt=i/60,r=pose.apply({state:exit,elapsed:dt,progress:exit==='alert'?Math.min(1,dt/.24):0,speed:0,distance:0});const n=capture();if(!i)firstExit=angular(last.q,n.q)+last.root.distanceTo(n.root);const angle=angular(last.q,n.q);if(angle>maxExit){maxExit=angle;jumps.push({out:i,angle,bone:['root',...Object.keys(rig.bones)][last.q.findIndex((q,j)=>q.angleTo(n.q[j])===angle)]})};last=n;minExit=Math.min(minExit,gap());maxLength=Math.max(maxLength,...Object.values(r.slots).map(v=>Math.abs(v.lengthError??0)/scale))}
  const prior=pose.apply({state:'seated',elapsed:1}),beforeDeath=capture();terminal.apply(0);const deathStart=capture(),deathContinuity=angular(beforeDeath.q,deathStart.q)+beforeDeath.root.distanceTo(deathStart.root);terminal.apply(1);const terminalGap=gap()
  terminal.reset();pose.reset();pose.apply({state:'seated',elapsed:0});const reused=capture(),reuse=angular(seated.q,reused.q)+seated.root.distanceTo(reused.root)
  rows.push({scale,slope,exit,pelvis,head,feet,palms,stable,stableGap,repeat,maxAngle,maxExit,min,minExit,maxLength,firstExit,deathContinuity,terminalGap,reuse,parentSame:actor.matrixWorld.equals(parent),transitionRows,jumps})
 }
 export {rows}
 `},loader:{'.gz':'binary','.webp':'empty'},bundle:true,write:false,platform:'node',format:'esm'})
 const {rows}=await import('data:text/javascript;base64,'+Buffer.from(out.contents).toString('base64'))
 for(const r of rows){
  console.log(JSON.stringify({...r,transitionRows:undefined,stable:undefined,jumps:undefined}))
  assert.ok(r.pelvis[1]>.28&&r.pelvis[1]<.45&&r.head[1]>.50,'crouched hips, visible head')
  assert.ok(r.feet.every(p=>Math.abs(p[2]-r.pelvis[2])<.35)&&r.palms.every(p=>p[1]<.2),'feet under body and palms low')
  assert.ok(Object.values(r.stable.slots).every(c=>c.planted&&Math.abs(c.clearance)<.004*r.scale),'real four point grounded rest')
  assert.ok(r.stableGap>-.01&&r.repeat<1e-5&&r.firstExit<1e-5&&r.deathContinuity<1e-5&&r.parentSame,'stable, exact transition and death start')
  assert.ok(r.maxLength<.002&&r.maxAngle<.24&&r.maxExit<.24&&r.min>-.035&&r.minExit>-.035,'continuous limb angles and grounded transition')
  assert.ok(r.terminalGap>=-.001&&r.reuse<1e-5,'terminal and lease reuse')
 }
})
