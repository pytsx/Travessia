import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
test('original rise/prepare/release/return uses native clips, actual feet, stable actor and skeleton',async()=>{
 const {outputFiles:[out]}=await build({stdin:{resolveDir:process.cwd(),contents:`
  import * as T from 'three'
  import {actors,humanRig,skin} from './engine/src/humans.js'
  import {createQuadrupedPresentation,extendedCreatureProfile} from './engine/src/quadruped-presentation.js'
  import {proportionHumanoid,creatureArmProportion} from './engine/src/humanoid-proportion.js'
  import {createQuadrupedRisePresentation} from './engine/src/quadruped-rise-presentation.js'
  const d=await actors(),s=proportionHumanoid(d.man,creatureArmProportion),rows=[]
  for(const scale of [1,2.03])for(const slope of [0,.12]){
   const actor=new T.Group();actor.scale.setScalar(scale);actor.rotation.y=.4
   const rig=humanRig(actor,s),mesh=skin(rig.root,rig.skeleton,s.points,s.joints,s.weights,s.indices,null,new T.MeshBasicMaterial())
   const floor=(x,z)=>slope*z
   const quadruped=createQuadrupedPresentation({rig,mesh,floor,profile:extendedCreatureProfile})
   const pose=createQuadrupedRisePresentation({rig,mesh,floor,quadruped,clips:d.clips})
   let missing=0,minFloor=Infinity,maxError=0,maxLength=0,slip=0,minHands=Infinity,headStart=0,headHigh=0,headEnd=0,castHandTravel=0,prev=null,priorQ=null,maxAngle=0,maxWhere=null,castStart=null,stagger=0
   const initial=actor.position.clone(),at=n=>rig.bones[n].getWorldPosition(new T.Vector3())
   actor.updateMatrixWorld(true);const initialMesh=mesh.uuid,initialGeometry=mesh.geometry.uuid,restArm=['l','r'].flatMap(side=>[at('upperarm_'+side).distanceTo(at('lowerarm_'+side)),at('lowerarm_'+side).distanceTo(at('hand_'+side))]);let armDeviation=0,sameMesh=true
   for(const state of ['rise','cast','return'])for(let i=0;i<=60;i++){
    const p=i/60,r=pose.apply({state,progress:p,distance:0,marker:.45})
    if(!r.available)throw Error(r.reason)
    sameMesh&&=mesh.uuid===initialMesh&&mesh.geometry.uuid===initialGeometry&&mesh.skeleton===rig.skeleton;const arm=['l','r'].flatMap(side=>[at('upperarm_'+side).distanceTo(at('lowerarm_'+side)),at('lowerarm_'+side).distanceTo(at('hand_'+side))]);armDeviation=Math.max(armDeviation,...arm.map((x,i)=>Math.abs(x-restArm[i])))
    if(state==='rise'&&i===0)headStart=at('Head').y/scale
    if(state==='rise'&&i===60){headHigh=at('Head').y/scale;stagger=Math.abs(actor.worldToLocal(at('foot_l')).z-actor.worldToLocal(at('foot_r')).z)}
    if(state==='return'&&i===60)headEnd=at('Head').y/scale
    if(state==='cast'){
      if(!castStart)castStart=['hand_l','hand_r'].map(at)
      castHandTravel=Math.max(castHandTravel,...['hand_l','hand_r'].map((n,j)=>at(n).distanceTo(castStart[j])/scale))
      minHands=Math.min(minHands,...['hand_l','hand_r'].map(n=>r.slots[n].clearance/scale))
    }
    for(const [n,c] of Object.entries(r.slots)){
      if(c.requestedPlant&&!c.planted)missing++
      maxLength=Math.max(maxLength,c.lengthError)
      if(c.planted){maxError=Math.max(maxError,c.error/scale)
       if(prev?.slots[n]?.planted)slip=Math.max(slip,Math.hypot(c.actual[0]-prev.slots[n].actual[0],c.actual[2]-prev.slots[n].actual[2])/scale)
      }
    }
    if(i%6===0){mesh.skeleton.update();const q=new T.Vector3();for(let k=0;k<mesh.geometry.getAttribute('position').count;k++){mesh.getVertexPosition(k,q).applyMatrix4(mesh.matrixWorld);minFloor=Math.min(minFloor,(q.y-floor(q.x,q.z))/scale)}}
    const qs=Object.values(rig.bones).map(b=>b.quaternion.clone());if(priorQ){qs.forEach((q,j)=>{const angle=q.angleTo(priorQ[j])*180/Math.PI;if(angle>maxAngle){maxAngle=angle;maxWhere={state,p,bone:Object.keys(rig.bones)[j]}}})};priorQ=qs;prev=r
   }
   // Interrupted rise must reverse from .35, not jump to upright.
   const snapshots=()=>Object.values(rig.bones).map(b=>b.quaternion.clone())
   const angleBetween=(a,b)=>Math.max(...a.map((q,j)=>q.angleTo(b[j])*180/Math.PI))
   let interruptJump=0,interruptMax=0,interruptMissing=0,interruptFootSlip=0,interruptFloor=Infinity
   for(const which of ['rise','cast']){
    pose.apply({state:'rise',progress:which==='rise'?.35:1,distance:0})
    if(which==='cast')pose.apply({state:'cast',progress:.5,distance:0,marker:.45})
    let previous=snapshots(),priorPose=null
    const start=which==='rise'?.35:1
    for(let j=0;j<=60;j++){
     const p=j/60,r=pose.apply({state:'return',progress:p,distance:0,returnFrom:start})
     if(!r.available)throw Error('unexpected return unavailable')
     if(Math.abs(r.riseFraction-start*(1-p))>1e-8)throw Error('wrong rise fraction')
     const now=snapshots(),delta=angleBetween(previous,now)
     if(j===0)interruptJump=Math.max(interruptJump,delta)
     else interruptMax=Math.max(interruptMax,delta)
     previous=now
     for(const [k,c] of Object.entries(r.slots)){
      if(c.requestedPlant&&!c.planted)interruptMissing++
      interruptFloor=Math.min(interruptFloor,c.clearance/scale)
      if(c.planted&&priorPose?.slots[k]?.planted)interruptFootSlip=Math.max(interruptFootSlip,Math.hypot(c.actual[0]-priorPose.slots[k].actual[0],c.actual[2]-priorPose.slots[k].actual[2])/scale)
     }
     priorPose=r
    }
   }
   const noSession=pose.apply({state:'return',progress:.3,distance:0,returnFrom:.4})
   const safeUnavailable=!noSession.available&&noSession.reason==='return-without-active-presentation'
   const parentMove=actor.position.distanceTo(initial);pose.apply({state:'rise',progress:.3,distance:0});actor.position.x+=scale;actor.updateMatrixWorld(true);const invalidated=pose.apply({state:'cast',progress:.5,distance:0});
   rows.push({interruptJump,interruptMax,interruptMissing,interruptFootSlip,interruptFloor,safeUnavailable,sameMesh,armDeviation,restArm,invalidated:!invalidated.available&&invalidated.reason==='actor-moved-during-visual-transition',scale,slope,missing,minFloor,maxError,maxLength,slip,minHands,headStart,headHigh,headEnd,castHandTravel,stagger,maxAngle,maxWhere,parentMove})
  }
  export {rows}
 `},loader:{'.gz':'binary','.webp':'empty'},bundle:true,write:false,platform:'node',format:'esm'})
 const {rows}=await import('data:text/javascript;base64,'+Buffer.from(out.contents).toString('base64'))
 console.log(JSON.stringify(rows))
 for(const r of rows){
  assert.ok(r.safeUnavailable&&r.interruptJump<.01&&r.interruptMax<24&&r.interruptMissing===0&&r.interruptFootSlip<.025&&r.interruptFloor>-.015,JSON.stringify(r))
  assert.ok(r.sameMesh&&r.armDeviation<1e-8&&r.invalidated&&r.parentMove<1e-9&&r.maxLength<1e-8,JSON.stringify(r))
  assert.ok(r.missing===0&&r.minFloor>-.015&&r.maxError<.025&&r.slip<.025,JSON.stringify(r))
  assert.ok(r.headHigh-r.headStart>.30&&Math.abs(r.headEnd-r.headStart)<.002&&r.stagger>.12&&r.minHands>.08&&r.castHandTravel>.20&&r.maxAngle<24,JSON.stringify(r))
 }
})
