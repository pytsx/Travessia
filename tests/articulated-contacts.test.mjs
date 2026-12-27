import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {Vector3} from 'three'
import {segmentDistanceSquared} from '../engine/src/articulated-contacts.js'

test('segment distance handles parallel, crossed, finite endpoints and degenerate segments',()=>{
 const v=(x,y=0,z=0)=>new Vector3(x,y,z)
 assert.equal(segmentDistanceSquared(v(0),v(1),v(0,1),v(1,1)),1)
 assert.equal(segmentDistanceSquared(v(-1),v(1),v(0,-1),v(0,1)),0)
 assert.equal(segmentDistanceSquared(v(0),v(1),v(2),v(3)),1)
 assert.equal(segmentDistanceSquared(v(0),v(0),v(3),v(4)),9)
 assert.equal(segmentDistanceSquared(v(0),v(0),v(2),v(2)),4)
 assert.equal(segmentDistanceSquared(v(0),v(2),v(1),v(3)),0)
})

test('native anatomical contact volumes remove real crouch crossings without changing distal anchors, rig proportions or actor authority',async()=>{
 const {outputFiles:[out]}=await build({stdin:{resolveDir:process.cwd(),contents:`
 import * as T from 'three'
 import {actors,humanRig,skin,fixedClipPose} from './engine/src/humans.js'
 import {createQuadrupedPresentation,extendedCreatureProfile} from './engine/src/quadruped-presentation.js'
 import {createArticulatedContacts,segmentDistanceSquared,humanoidContactProfile} from './engine/src/articulated-contacts.js'
 import {proportionHumanoid,creatureArmProportion} from './engine/src/humanoid-proportion.js'
 const data=await actors(),V=()=>new T.Vector3(),restCrouch={hipHeight:.36,hipForward:-.06,handX:.28,handZ:.48,footX:.19,footZ:.16,enterSeconds:.38,leaveSeconds:.24}
 const rows=[],gaits=[]
 for(const [name,source] of [['man',data.man],['woman',data.woman],['long',proportionHumanoid(data.man,creatureArmProportion)]]){
  for(const scale of [1,1.24,2.03]){
   const parent=new T.Group();parent.scale.setScalar(scale);parent.position.set(2,0,1);parent.rotation.y=.35
   const rig=humanRig(parent,source),mesh=skin(rig.root,rig.skeleton,source.points,source.joints,source.weights,source.indices,source.uv,new T.MeshBasicMaterial())
   parent.updateMatrixWorld(true)
   const at=n=>rig.bones[n].getWorldPosition(V()),clip=k=>fixedClipPose(rig,data.clips[k],data.clips[k].duration*.25)
   const options={rig,mesh,floor:()=>0,profile:{...extendedCreatureProfile,restCrouch},sampleSeated:clip('sit-idle'),sampleCrouched:clip('crouch-idle')}
   const raw=createQuadrupedPresentation({...options,selfContact:false}),contacts=createArticulatedContacts({rig,mesh})
   raw.apply({state:'seated',elapsed:3})
   const matrix=parent.matrixWorld.clone(),root=rig.root.position.clone(),tips=['hand_l','hand_r','foot_l','foot_r'],joints=Object.keys(rig.bones)
   const poses=()=>tips.map(n=>({pos:at(n),q:rig.bones[n].getWorldQuaternion(new T.Quaternion()).normalize()}))
   const lengths=()=>joints.map(n=>rig.bones[n].position.length())
   const positions=poses(),originalLengths=lengths()
   function surface(){
    mesh.skeleton.update();let count=0,max=0
    const shapes=contacts.shapes.filter(s=>/^(thigh|calf)/.test(s.id))
    const position=mesh.geometry.attributes.position
    for(let i=0;i<position.count;i++){
     let id=null
     for(let k=0;k<4;k++)if(source.weights[i*4+k]>.75)id=mesh.skeleton.bones[source.joints[i*4+k]].name
     if(!id||!id.includes('arm'))continue
     const p=mesh.getVertexPosition(i,V()).applyMatrix4(mesh.matrixWorld)
     for(const s of shapes){
      const a=at(s.from),b=at(s.to),lo=a.clone().lerp(b,s.trim),hi=b.clone().lerp(a,s.trim)
      const dep=s.radius*scale-Math.sqrt(segmentDistanceSquared(p,p,lo,hi))
      if(dep>0){count++;max=Math.max(max,dep/scale)}
     }
    }
    return {count,max}
   }
   const surfaceBefore=surface(),resolved=contacts.resolve(),surfaceAfter=surface(),after=poses()
   const endError=Math.max(...after.map((v,i)=>v.pos.distanceTo(positions[i].pos)/scale))
   const orientError=Math.max(...after.map((v,i)=>v.q.angleTo(positions[i].q)))
   const lengthError=Math.max(...lengths().map((v,i)=>Math.abs(v-originalLengths[i])))
   const unchanged=matrix.equals(parent.matrixWorld)&&root.distanceTo(rig.root.position)<1e-9
   const settled=contacts.resolve()
   const neutral=raw.apply({state:'patrol',elapsed:3}),neutralReceipt=contacts.resolve()
   rows.push({name,scale,surfaceBefore,surfaceAfter,resolved,settled,endError,orientError,lengthError,
     unchanged,neutralReceipt,radii:contacts.shapes})
  }
  // Compare precisely the same observed gait movement. Independent rigs so
  // neither A/B branch can accidentally consume the other's state/history.
  if(name==='long')for(const enabled of [false,true]){
   const parent=new T.Group(),rig=humanRig(parent,source),mesh=skin(rig.root,rig.skeleton,source.points,source.joints,source.weights,source.indices,source.uv,new T.MeshBasicMaterial())
   parent.updateMatrixWorld(true)
   const observer=createArticulatedContacts({rig,mesh}),clip=k=>fixedClipPose(rig,data.clips[k],data.clips[k].duration*.25)
   const pose=createQuadrupedPresentation({rig,mesh,floor:()=>0,profile:{...extendedCreatureProfile,restCrouch},sampleSeated:clip('sit-idle'),sampleCrouched:clip('crouch-idle'),selfContact:enabled})
   let previous=null,max=0,total=0,angles=[],times=[],supports=0
   for(let i=0;i<90;i++){
    parent.position.z+=3/60;parent.updateMatrixWorld(true);const matrix=parent.matrixWorld.clone()
    const t=performance.now(),result=pose.apply({state:'gallop',elapsed:i/60,dt:1/60,speed:3,distance:parent.position.z});times.push(performance.now()-t)
    if(!matrix.equals(parent.matrixWorld))throw Error('Actor root moved')
    const d=observer.measure().maxModel;max=Math.max(max,d);total+=d
    const q=Object.values(rig.bones).map(b=>b.quaternion.clone().normalize())
    if(previous)angles.push(Math.max(...q.map((v,i)=>v.angleTo(previous[i]))));previous=q
    supports+=Object.values(result.slots).filter(c=>c.planted).length
   }
   gaits.push({enabled,max,mean:total/90,maxAngle:Math.max(...angles),p95Angle:angles.sort((a,b)=>a-b)[Math.floor(angles.length*.95)],p95Ms:times.sort((a,b)=>a-b)[Math.floor(times.length*.95)],supports})
  }
 }
 export {rows,gaits}
 `},bundle:true,write:false,platform:'node',format:'esm',loader:{'.gz':'binary','.webp':'empty'}})
 const {rows,gaits}=await import('data:text/javascript;base64,'+Buffer.from(out.contents).toString('base64'))
 for(const r of rows){
  console.log(r.name,r.scale,r.resolved.before.maxModel,r.resolved.after.maxModel,r.surfaceBefore.count,r.surfaceAfter.count)
  assert(r.resolved.before.maxModel>.07)
  assert(r.resolved.after.maxModel<.002)
  assert(r.surfaceBefore.count>50);assert.equal(r.surfaceAfter.count,0)
  assert(r.endError<1e-7&&r.orientError<1e-6&&r.lengthError<1e-10&&r.unchanged,JSON.stringify({end:r.endError,orient:r.orientError,length:r.lengthError,unchanged:r.unchanged}))
  assert.equal(r.settled.changed,0);assert.equal(r.neutralReceipt.changed,0)
 }
 const [a,b]=gaits;console.log('Gait contact/continuity A/B',JSON.stringify(gaits))
 assert(a.max>.1&&b.max<a.max*.65&&b.mean<a.mean*.25)
 assert(b.p95Angle<=a.p95Angle+.08&&b.maxAngle<=a.maxAngle+.10)
 assert.equal(a.supports,b.supports)
})
