import * as T from '@travessia/engine/three'
import {sphericalGraspSample} from '@travessia/engine/spell-hands'
import {brasaSphereGrasp} from './spell-presentation.js'

// A visual contact proxy shares the ray of the rendered point at metric
// camera-local depth. NDC z from the overlay cannot be reinterpreted as
// world NDC z: the near/far planes differ and double the apparent reach.
// Only contact uses this metric map; existing light/flight owner untouched.
export function viewmodelMetricPoint(out,local,overlayCamera,worldCamera){
 out.copy(local).applyMatrix4(overlayCamera.matrixWorldInverse)
 out.x*=overlayCamera.projectionMatrix.elements[0]/worldCamera.projectionMatrix.elements[0]
 out.y*=overlayCamera.projectionMatrix.elements[5]/worldCamera.projectionMatrix.elements[5]
 return out.applyMatrix4(worldCamera.matrixWorld)
}
export function createBrasaArmContact(){
 const local=new T.Vector3(),source=new T.Vector3(),eye=new T.Vector3(),offset=new T.Vector3(),normal=new T.Vector3(),target=new T.Vector3(),center=new T.Vector3(),point=new T.Vector3(),landmarks=Array.from({length:16},()=>new T.Vector3())
 return (viewmodel,worldCamera,castSphere,gain,{charge=0,both=false}={})=>{
  const wrist=viewmodel.bones?.hand_r
  if(!wrist||!viewmodel.active||!castSphere||!(gain>0))return 0
  sphericalGraspSample(brasaSphereGrasp,'r',charge,local)
  local.applyMatrix4(wrist.matrixWorld)
  viewmodelMetricPoint(source,local,viewmodel.camera,worldCamera)
  eye.setFromMatrixPosition(worldCamera.matrixWorld)
  // Separate hand, held source and elbow envelopes: the orb alone cannot
  // discover a side wall intersecting the forearm.
  let amount=0,hit=null
  function query(radius){
   const distance=source.distanceTo(eye);if(!(distance>1e-8))return
   const h=castSphere(eye,source,radius,null,{witness:true})
   if(!h?.blocking||!Number.isFinite(h.fraction)||h.fraction<0||h.fraction>=1)return
   const p=T.MathUtils.clamp((1-h.fraction)*distance/.18,0,1)
   if(p>amount){amount=p;hit=h}
  }
  query(.15)
  for(const side of both?['r','l']:['r']){
   const hand=viewmodel.bones['hand_'+side],elbow=viewmodel.bones['lowerarm_'+side]
   if(hand){hand.getWorldPosition(local);viewmodelMetricPoint(source,local,viewmodel.camera,worldCamera);query(.13)}
   if(elbow){elbow.getWorldPosition(local);viewmodelMetricPoint(source,local,viewmodel.camera,worldCamera);query(.12)}
   // A reaching palm may extend beyond both wrist and elbow after release.
   // Its middle finger is a conservative proxy of the leading hand volume.
   const digit=viewmodel.bones['middle_03_'+side]
   if(digit){digit.getWorldPosition(local);viewmodelMetricPoint(source,local,viewmodel.camera,worldCamera);query(.11)}
  }
  if(!hit)return 0
  normal.set(0,0,-1)
  const n=hit.contactNormal
  if(n&&[n.x,n.y,n.z].every(Number.isFinite))
   normal.set(n.x,n.y,n.z).transformDirection(worldCamera.matrixWorldInverse).transformDirection(viewmodel.camera.matrixWorld)
  // Recoil toward chest, with a bounded adjustment in the local plane
  // away from the measured collider surface instead of a tree rule.
  offset.set(T.MathUtils.clamp(-.05+.25*normal.x,-.15,.15),T.MathUtils.clamp(.05+.22*normal.y+.30*(n?.y??0),-.16,.23),-.215)
  // Recheck the resolved hand's physical envelope. If its anatomy prevents
  // the first target from clearing, refine along residual contact rather
  // than blindly accepting a fixed tuck. Each solve starts from the sampled
  // pose and keeps the same finger quaternions; stop as soon as the envelope clears.
  function adjust(side){
   target.copy(offset)
   let moved=viewmodel.tuckArm(side,target,amount,.5)
   if(!moved)return false
   for(let iteration=0;iteration<5;iteration++){
    let residual=0,contact=null
    function collect(center,radius){
     const h=castSphere(eye,center,radius,null,{witness:true})
     if(!h?.blocking||!Number.isFinite(h.fraction)||h.fraction<0||h.fraction>=1)return
     const d=(1-h.fraction)*center.distanceTo(eye)
     if(d>residual){residual=d;contact=h}
    }
    const elbow=viewmodel.bones['lowerarm_'+side]
    if(elbow){elbow.getWorldPosition(local);viewmodelMetricPoint(source,local,viewmodel.camera,worldCamera);collect(source,.045)}
    // Two conservative finger-volume witnesses from the actual articulated
    // landmarks, including distal leaf endpoints. This avoids a query per
    // finger/vertex while covering the actual hand breadth.
    for(const group of [0,1]){
     let count=0;center.set(0,0,0)
     const add=bone=>{
      if(!bone)return
      bone.getWorldPosition(point);viewmodelMetricPoint(landmarks[count],point,viewmodel.camera,worldCamera)
      center.add(landmarks[count++])
     }
     if(!group)add(viewmodel.bones['hand_'+side])
     for(const digit of ['index','middle','ring','pinky','thumb']){
      if(!group)add(viewmodel.bones[digit+'_01_'+side])
      else for(const suffix of ['_02_','_03_','_04_leaf_'])add(viewmodel.bones[digit+suffix+side])
     }
     if(!count)continue
     center.multiplyScalar(1/count)
     let radius=0;for(let i=0;i<count;i++)radius=Math.max(radius,center.distanceTo(landmarks[i]))
     // Broad envelope is only a rejection filter. Refining a broad sphere
     // as if it were actual skin pushes the source needlessly offscreen.
     // The proximal landmarks include the metacarpal pads. Enclose
     // their thicker skin in both the broad and the refined sweep.
     const padding=group===0 ? .034:.015
     const broad=castSphere(eye,center,Math.max(.01,Math.min(.5,radius+padding)))
     if(broad?.blocking)for(let i=0;i<count;i++)collect(landmarks[i],padding)
    }
    if(side==='r'){
     sphericalGraspSample(brasaSphereGrasp,'r',charge,local);local.applyMatrix4(wrist.matrixWorld)
     viewmodelMetricPoint(source,local,viewmodel.camera,worldCamera);collect(source,.055)
    }
    if(!contact)break
    normal.set(0,0,-1)
    const n=contact.contactNormal
    if(n&&[n.x,n.y,n.z].every(Number.isFinite))normal.set(n.x,n.y,n.z).transformDirection(worldCamera.matrixWorldInverse).transformDirection(viewmodel.camera.matrixWorld)
    const extra=Math.min(.075,residual*.85+.008)
    target.x=T.MathUtils.clamp(target.x+normal.x*extra,-.22,.22)
    target.y=T.MathUtils.clamp(target.y+(normal.y+(n?.y??0)*.65)*extra,-.20,.28)
    target.z=Math.max(-.35,target.z-extra)
    moved=viewmodel.tuckArm(side,target,Math.max(amount,T.MathUtils.clamp(residual/.10,0,1)),.5)
   }
   return moved
  }
  const moved=adjust('r')
  if(both)adjust('l')
  return moved?amount:0
 }
}
