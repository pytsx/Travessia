import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'

test('actual extended native creature collapses from patrol, chase, sitting and casting to articulated grounded side crouch; reuse clears terminal state',async()=>{
 const {outputFiles:[out]}=await build({stdin:{resolveDir:process.cwd(),contents:`
 import * as T from 'three'
 import {actors,humanRig,skin,fixedClipPose} from './engine/src/humans.js'
 import {proportionHumanoid,creatureArmProportion} from './engine/src/humanoid-proportion.js'
 import {createQuadrupedPresentation,extendedCreatureProfile} from './engine/src/quadruped-presentation.js'
 import {createQuadrupedRisePresentation} from './engine/src/quadruped-rise-presentation.js'
 import {createTerminalSidePose} from './engine/src/terminal-side-pose.js'
 const lib=await actors(),source=proportionHumanoid(lib.man,creatureArmProportion),rows=[]
 const V=()=>new T.Vector3(),capture=rig=>({p:rig.root.position.clone(),q:rig.root.quaternion.clone(),bones:Object.values(rig.bones).map(b=>b.quaternion.clone())})
 const angular=(a,b)=>Math.max(a.q.clone().normalize().angleTo(b.q.clone().normalize()),...a.bones.map((q,i)=>q.clone().normalize().angleTo(b.bones[i].clone().normalize())))
 for(const scale of [1,2.03])for(const slope of [0,.12])for(const state of ['patrol','chase','seated','rise','cast']){
  const actor=new T.Group();actor.scale.setScalar(scale);actor.rotation.y=.37;actor.position.set(2,0,4)
  const floor=(x,z)=>slope*z;actor.position.y=floor(actor.position.x,actor.position.z)
  const rig=humanRig(actor,source),mesh=skin(rig.root,rig.skeleton,source.points,source.joints,source.weights,source.indices,null,new T.MeshBasicMaterial())
  const sample=k=>fixedClipPose(rig,lib.clips[k],lib.clips[k].duration*.25)
  const native=createQuadrupedPresentation({rig,mesh,floor,profile:extendedCreatureProfile,sampleSeated:sample('sit-idle')})
  const rise=createQuadrupedRisePresentation({rig,mesh,floor,quadruped:native,clips:lib.clips})
  const terminal=createTerminalSidePose({rig,mesh,floor,sampleCrouched:sample('crouch-idle'),sampleFoldedArms:sample('sit-idle')})
  const at=n=>rig.bones[n].getWorldPosition(V()),len=()=>['l','r'].flatMap(s=>[['upperarm_','lowerarm_'],['lowerarm_','hand_'],['thigh_','calf_'],['calf_','foot_']].map(([a,b])=>at(a+s).distanceTo(at(b+s))))
  const angle=(a,b,c)=>at(a).sub(at(b)).angleTo(at(c).sub(at(b)))*180/Math.PI
  const spread=()=>at('hand_l').distanceTo(at('hand_r'))/scale
  const exactGap=()=>{actor.updateMatrixWorld(true);mesh.skeleton.update();let min=Infinity;const p=V();for(let i=0;i<mesh.geometry.attributes.position.count;i++){mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld);min=Math.min(min,p.y-floor(p.x,p.z))};return min/scale}
  // Exact old dead renderer: reset bind and rotate prone.
  native.reset();rig.root.rotation.x=Math.PI*.49;rig.root.position.y=.12;actor.updateMatrixWorld(true);const oldSpread=spread(),oldKnee=angle('thigh_l','calf_l','foot_l');native.reset()
  if(state==='rise'||state==='cast'){const r=rise.apply({state:'rise',progress:state==='rise'?.42:1,distance:0});if(!r.available)throw Error(r.reason);if(state==='cast'){const c=rise.apply({state:'cast',progress:.48,distance:0});if(!c.available)throw Error(c.reason)}}else native.apply({state,distance:.18,speed:state==='chase'?3.7:0,progress:.35})
  const start=capture(rig),lengths=len(),parentMatrix=actor.matrixWorld.clone(),initialGap=exactGap();let prior=start,min=Infinity,maxAngle=0,maxRootStep=0,maxLength=0,activeTimes=[]
  terminal.apply(0);const first=capture(rig),initialJump=angular(start,first),initialRoot=start.p.distanceTo(rig.root.position),exactStart=[start.q,...start.bones].every((q,i)=>q.equals([first.q,...first.bones][i]))
  for(let i=1;i<=60;i++){const p=i/60,t=performance.now(),result=terminal.apply(p),now=capture(rig);if(!result.settled)activeTimes.push(performance.now()-t);maxAngle=Math.max(maxAngle,angular(prior,now));maxRootStep=Math.max(maxRootStep,prior.p.distanceTo(now.p));prior=now;min=Math.min(min,result.clearance/scale);maxLength=Math.max(maxLength,...len().map((v,j)=>Math.abs(v-lengths[j])))}
  const final=capture(rig),endGap=exactGap(),newSpread=spread(),knees=['l','r'].map(s=>angle('thigh_'+s,'calf_'+s,'foot_'+s)),elbows=['l','r'].map(s=>angle('upperarm_'+s,'lowerarm_'+s,'hand_'+s)),headKnee=at('Head').distanceTo(at('calf_l'))/scale,headHipY=Math.abs(at('Head').y-at('pelvis').y)/scale
  const timings=[];let drift=0
  for(let i=0;i<10;i++){const t=performance.now();terminal.apply(1);timings.push(performance.now()-t);drift=Math.max(drift,angular(final,capture(rig)),final.p.distanceTo(rig.root.position))}
  const parentUnchanged=actor.matrixWorld.equals(parentMatrix)
  terminal.reset();rise.reset();native.reset();native.apply({state:'patrol',distance:0,speed:0});const live=capture(rig);terminal.apply(0);const reused=angular(live,capture(rig))+live.p.distanceTo(rig.root.position)
  rows.push({scale,slope,state,oldSpread,oldKnee,newSpread,knees,elbows,headKnee,headHipY,initialGap,initialJump,initialRoot,exactStart,min,endGap,maxAngle,maxRootStep,maxLength,drift,parentUnchanged,reused,timing:timings.reduce((a,b)=>a+b,0)/timings.length,activeP95:activeTimes.sort((a,b)=>a-b)[Math.ceil(activeTimes.length*.95)-1]})
 }
 export {rows}
 `},loader:{'.gz':'binary','.webp':'empty'},bundle:true,write:false,platform:'node',format:'esm'})
 const {rows}=await import('data:text/javascript;base64,'+Buffer.from(out.contents).toString('base64'))
 console.log(JSON.stringify(rows))
 for(const r of rows){
  assert.ok(r.oldSpread>1.2&&r.oldKnee>160&&r.newSpread<.55&&r.knees.every(k=>k<115)&&r.elbows.every(k=>k<140),JSON.stringify(r))
  assert.ok(r.headKnee<.75&&r.headHipY<.25&&r.endGap>=-.001&&r.endGap<.005,JSON.stringify(r))
  assert.ok(r.exactStart&&r.initialJump<1e-5&&r.initialRoot<1e-8&&r.min>-.001&&r.maxAngle<.45&&r.maxRootStep<.17&&r.maxLength/r.scale<1e-5,JSON.stringify(r))
  assert.ok(r.drift<1e-5&&r.parentUnchanged&&r.reused<1e-5,JSON.stringify(r))
 }
})
