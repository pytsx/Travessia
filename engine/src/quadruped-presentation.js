import * as T from 'three'
import {limbSolver} from './locomotion.js'
import {createArticulatedContacts} from './articulated-contacts.js'

const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),Q=()=>new T.Quaternion()
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x))
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)}
const slots=['hand_l','foot_r','hand_r','foot_l']
const modes=new Set(['walk','gallop','lunge','recover','seated','patrol','alert','chase','attack'])
const defaults=Object.freeze({walkStride:.31,gallopStride:.92,walkStance:.76,gallopStance:.25,walkLift:.095,gallopLift:.17,hipHeight:.55,hipPitch:.77,frontBase:.59,rearBase:.115,frontWidth:.23,rearWidth:.17,spineA:.94,spineB:1.82,spineC:2.34,neck:.95,head:.18,hipTravel:.032,hipWave:.022,arcWave:.075,stretch:.045,gallopLead:.06})
// The creature rest variant has longer arms and an open, extended stance.
export const extendedCreatureProfile=Object.freeze({...defaults,seatedPalmSupport:true,walkStride:.5,walkPairLead:.035,gallopStride:1.45,walkStance:.73,gallopStance:.29,gallopFrontStance:.38,gallopRearBase:.20,gallopFrontPhase:.45,gallopDiagonalLead:.45,gallopHopHeight:.10,gallopFrontBase:.87,gallopLiftPower:1.45,rearSwingTrail:.24,rearSwingReach:.16,walkLift:.10,gallopLift:.21,hipHeight:.618,hipPitch:1.12,frontBase:.93,rearBase:-.22,frontWidth:.22,rearWidth:.15,spineA:1.36,spineB:1.68,spineC:1.98,neck:.92,head:.10,hipTravel:.075,hipWave:.04,arcWave:.10,stretch:.12,gallopLead:.16})
// Original distance-authored gait. No captured motion, trained model, actor
// rule, AI or simulation decision. All dimensions are native model metres.
export function quadrupedGait(distance,mode='walk',profile={}){
 const p={...defaults,...profile},g=mode==='gallop',stride=g?p.gallopStride:p.walkStride,stance=g?p.gallopStance:p.walkStance
 const frontStance=g?(p.gallopFrontStance??stance):stance
 // Stagger left/right touchdown independently; the extended profile keeps
 // short true aerial intervals without synchronized hand reaches.
 // The extended creature patrol walks in diagonal pairs instead of gallop.
 const frontPhase=p.gallopFrontPhase??.50
 // Chase has the optional asymmetric diagonal cadence: right palm,
 // left hind, left palm, right hind. Unlike the paired patrol, the
 // diagonal hind lands after a real unsupported interval, not in unison.
 const diagonal=p.gallopDiagonalLead
 const offset=g?(diagonal==null?{foot_l:0,foot_r:p.gallopLead,hand_l:frontPhase,hand_r:frontPhase+p.gallopLead}:{hand_r:0,foot_l:1-diagonal,hand_l:.50,foot_r:.50-diagonal}):(p.walkPairLead==null?Object.fromEntries(slots.map((s,i)=>[s,i*.25])):{hand_l:0,foot_r:p.walkPairLead,hand_r:.50,foot_l:.50+p.walkPairLead})
 const pose=Object.fromEntries(slots.map(name=>{
   const front=name.startsWith('hand'),side=name.endsWith('_l')?1:-1,cycle=distance/stride+offset[name],k=Math.floor(cycle),phase=cycle-k,dwell=front?frontStance:stance,planted=phase<=dwell
   // The anterior support catches body weight longer. The world anchor
   // remains fixed during the entire plant window, with a free swing after.
   const swing=planted?0:(phase-dwell)/(1-dwell)
   // Independent gallop hind landing can tuck below the torso; a free
   // hind swing trails at toe-off, transfers forward and retracts to the
   // next plant. The added curve is zero at each contact boundary.
   const base=front?(g?(p.gallopFrontBase??p.frontBase)+.03:p.frontBase):g?(p.gallopRearBase??p.rearBase+.02):p.rearBase
   const trail=g&&!front&&!planted?Math.sin(Math.PI*swing)*((p.rearSwingReach??0)*swing*swing-(p.rearSwingTrail??0)*(1-swing)*(1-swing)):0
   return[name,{x:side*(front?p.frontWidth:p.rearWidth),z:base+(k-offset[name]+smooth(swing))*stride-distance+trail,lift:planted?0:(g?p.gallopLift:p.walkLift)*Math.sin(Math.PI*swing)**(g?(p.gallopLiftPower??2):2),planted}]
 }))
 const phase=((distance/stride)%1+1)%1,flight=Object.values(pose).every(c=>!c.planted)
 // Aerial phase is derived from the actual four independent support
 // windows. The nearest previous release and next touchdown bound a
 // smooth visual hop; no wall clock or simulation root motion.
 let f=0
 if(g&&flight){
   let since=Infinity,until=Infinity
   for(const k of slots){const q=(phase+offset[k])%1,dwell=k.startsWith('hand')?frontStance:stance;since=Math.min(since,q-dwell);until=Math.min(until,1-q)}
   f=clamp(since/Math.max(1e-6,since+until))
 }
 return {pose,phase,flight,hop:g&&flight?Math.sin(Math.PI*f)**2:0}
}
function validateProfile(p){
 for(const k of Object.keys(defaults))if(!Number.isFinite(p[k])||(k==='rearBase'?Math.abs(p[k])>1:p[k]<=0||p[k]>2.5))throw new RangeError('Invalid quadruped '+k)
 for(const k of ['walkStance','gallopStance'])if(p[k]>=1)throw new RangeError('Invalid quadruped '+k)
 if(p.walkPairLead!=null&&(!Number.isFinite(p.walkPairLead)||p.walkPairLead<0||p.walkPairLead>.1||p.walkStance<.5+p.walkPairLead))throw new RangeError('Invalid diagonal walk support')
 if(p.gallopDiagonalLead!=null&&(!Number.isFinite(p.gallopDiagonalLead)||p.gallopDiagonalLead<= (p.gallopFrontStance??p.gallopStance)||p.gallopDiagonalLead>=.50))throw new RangeError('Invalid alternating gallop diagonal lead')
 if(p.gallopFrontPhase!=null&&(!Number.isFinite(p.gallopFrontPhase)||p.gallopFrontPhase<=.3||p.gallopFrontPhase>=.7))throw new RangeError('Invalid gallop front phase')
 if(p.gallopHopHeight!=null&&(!Number.isFinite(p.gallopHopHeight)||p.gallopHopHeight<0||p.gallopHopHeight>.2))throw new RangeError('Invalid visual hop height')
 if(p.gallopFrontBase!=null&&(!Number.isFinite(p.gallopFrontBase)||p.gallopFrontBase<=0||p.gallopFrontBase>2))throw new RangeError('Invalid gallop front placement')
 if(p.gallopLiftPower!=null&&(!Number.isFinite(p.gallopLiftPower)||p.gallopLiftPower<1||p.gallopLiftPower>3))throw new RangeError('Invalid gallop lift curve')
 if(p.gallopRearBase!=null&&(!Number.isFinite(p.gallopRearBase)||Math.abs(p.gallopRearBase)>1))throw new RangeError('Invalid gallop hind placement')
 for(const k of ['rearSwingTrail','rearSwingReach'])if(p[k]!=null&&(!Number.isFinite(p[k])||p[k]<0||p[k]>.5))throw new RangeError('Invalid hind swing '+k)
 if(p.gallopFrontStance!=null&&(!Number.isFinite(p.gallopFrontStance)||p.gallopFrontStance<=0||p.gallopFrontStance>=1-p.gallopLead))throw new RangeError('Invalid front gallop support')
 if(p.gallopLead>=.5-p.gallopStance)throw new RangeError('Invalid gallop phase separation')
}
function skinSubsets(mesh){
 const wt=mesh.geometry.getAttribute('skinWeight'),ids=mesh.geometry.getAttribute('skinIndex')
 return Object.fromEntries(slots.map(name=>{
  const [kind,s]=name.split('_'),allowed=new Set(mesh.skeleton.bones.map((b,i)=>(kind==='hand'?new RegExp('^(hand|thumb_|index_|middle_|ring_|pinky_).*_'+s+'$'):new RegExp('^(foot|ball).*_'+s+'$')).test(b.name)?i:-1).filter(i=>i>=0)),out=[]
  for(let i=0;i<wt.count;i++){let sum=0;for(let j=0;j<4;j++)if(allowed.has(ids.array[i*4+j]))sum+=wt.array[i*4+j];if(sum>.75)out.push(i)}
  if(!out.length)throw new Error('Missing skinned contact subset: '+name)
  return [name,out]
 }))
}
// Exact LBS algebra for an attached, immutable, non-morphed skin:
// worldVertex = Σ weight * boneWorld * inverseBind * bindMatrix * vertex.
// Precompute constant weighted bind-space coordinates, but re-evaluate every
// live vertex and terrain height after each solve. No bounds approximation.
function contactVertexReader(mesh,subsets){
 const geo=mesh.geometry,position=geo.getAttribute('position'),weights=geo.getAttribute('skinWeight'),indices=geo.getAttribute('skinIndex')
 if(mesh.bindMode!=='attached'||Object.values(geo.morphAttributes??{}).some(a=>a.length)||position.isInterleavedBufferAttribute||weights.isInterleavedBufferAttribute||indices.isInterleavedBufferAttribute||position.normalized||weights.normalized||indices.normalized)return null
 const scratch=V(),bone=mesh.skeleton.bones
 const bind=mesh.skeleton.boneInverses.map(m=>m.clone().multiply(mesh.bindMatrix))
 const compiled={}
 for(const [slot,list] of Object.entries(subsets)){
  const start=new Uint32Array(list.length+1),entries=[]
  for(let j=0;j<list.length;j++){
   const i=list[j];start[j]=entries.length/5
   for(let k=0;k<4;k++){
    const w=weights.array[i*4+k];if(w===0)continue
    const b=indices.array[i*4+k]
    scratch.fromBufferAttribute(position,i).applyMatrix4(bind[b]).multiplyScalar(w)
    entries.push(b,scratch.x,scratch.y,scratch.z,w)
   }
  }
  start[list.length]=entries.length/5;compiled[slot]={start,data:Float64Array.from(entries)}
 }
 return (slot,terrain,point)=>{
  const {start,data}=compiled[slot];let min=Infinity
  for(let j=0;j<start.length-1;j++){
   let x=0,y=0,z=0
   for(let k=start[j]*5;k<start[j+1]*5;k+=5){
    const m=bone[data[k]].matrixWorld.elements,a=data[k+1],b=data[k+2],c=data[k+3],w=data[k+4]
    x+=m[0]*a+m[4]*b+m[8]*c+m[12]*w
    y+=m[1]*a+m[5]*b+m[9]*c+m[13]*w
    z+=m[2]*a+m[6]*b+m[10]*c+m[14]*w
   }
   const gap=y-terrain(x,z)
   if(gap<min){min=gap;point?.set(x,y,z)}
  }
  return min
 }
}
/** Dedicated visual rig root must be a child of actor transform. Parent
 * provides authoritative position, yaw and uniform world scale, never changed.
 * floor(x,z) returns actual world terrain/support height. sampleSeated optional
 * native authored seated clip (caller owns clip sampling, no custom clock). */
export function createQuadrupedPresentation({rig,bones=rig?.bones,mesh,floor,profile={},sampleSeated,sampleCrouched,selfContact=true}){
 const root=rig?.root??rig,parent=root?.parent
 if(!root||!parent||!bones||!mesh?.isSkinnedMesh||typeof floor!=='function')throw new TypeError('Quadruped requires rig, skinned mesh and floor')
 const p={...defaults,...profile};validateProfile(p)
 const rest=p.restCrouch
 if(rest){
  const limits={hipHeight:[.20,.65],hipForward:[-.30,.30],handX:[.12,.55],handZ:[.15,.85],footX:[.10,.40],footZ:[-.25,.45],enterSeconds:[.15,.60],leaveSeconds:[.12,.35]}
  if(typeof sampleCrouched!=='function'||Object.keys(rest).length!==Object.keys(limits).length||Object.entries(limits).some(([k,[a,b]])=>!Number.isFinite(rest[k])||rest[k]<a||rest[k]>b))throw new RangeError('Invalid crouched rest profile')
 }
 const solve=limbSolver(),subsets=skinSubsets(mesh),original=Object.fromEntries(Object.entries(bones).map(([n,b])=>[n,{position:b.position.clone(),quaternion:b.quaternion.clone(),scale:b.scale.clone()}]))
 const readContact=contactVertexReader(mesh,subsets)
 const owner=selfContact?createArticulatedContacts({rig:{root,bones},mesh}):null
 let self=owner
 const rootPose={position:root.position.clone(),quaternion:root.quaternion.clone(),scale:root.scale.clone()}
 parent.updateMatrixWorld(true)
 const parentInv=parent.getWorldQuaternion(Q()).invert()
 const bind=Object.fromEntries(Object.entries(bones).map(([n,b])=>[n,parentInv.clone().multiply(b.getWorldQuaternion(Q()))]))
 const anchors={},scratch=V(),parentQ=Q(),actor=V()
 let lastDistance=-Infinity,lastMode=null,lastActor=null,lastParentQ=null
 let restTransition=null,visualState=null
 const at=n=>bones[n].getWorldPosition(V())
 function reset(){
  root.position.copy(rootPose.position);root.quaternion.copy(rootPose.quaternion);root.scale.copy(rootPose.scale)
  for(const [n,b] of Object.entries(bones)){b.position.copy(original[n].position);b.quaternion.copy(original[n].quaternion);b.scale.copy(original[n].scale)}
  parent.updateMatrixWorld(true)
 }
 function resetContacts(){for(const n of slots)delete anchors[n];lastDistance=-Infinity;lastMode=null;lastActor=null;lastParentQ=null}
 const terrain=(x,z)=>{const h=floor(x,z);if(!Number.isFinite(h))throw new RangeError('Nonfinite quadruped support height');return h}
 function minClearance(slot,point,surface=terrain){
   if(readContact)return readContact(slot,surface,point)
   mesh.skeleton.update();let min=Infinity
   for(const i of subsets[slot]){mesh.getVertexPosition(i,scratch).applyMatrix4(mesh.matrixWorld);const gap=scratch.y-surface(scratch.x,scratch.z);if(gap<min){min=gap;point?.copy(scratch)}}
   return min
 }
 function tilt(a){return Q().setFromAxisAngle(V(1,0,0),a)}
 function setWorld(n,q){const b=bones[n];b.quaternion.copy(b.parent.getWorldQuaternion(Q()).invert().multiply(q));b.updateWorldMatrix(false,true)}
 function setHip(height,forward=0){
   // Desired pelvis is expressed in actor space; the floor offset is world.
   const goal=parent.worldToLocal(V(actor.x,terrain(actor.x,actor.z),actor.z)).add(V(0,height,forward))
   const current=parent.worldToLocal(at('pelvis'));root.position.add(goal.sub(current));root.updateMatrixWorld(true)
 }
 function planeNormal(target,scale){
   const e=.045*scale,x=target.x,z=target.z
   return V(terrain(x-e,z)-terrain(x+e,z),2*e,terrain(x,z-e)-terrain(x,z+e)).normalize()
 }
 function palm(s){
   const x=V(0,s==='l'?-1:1,0),y=V(0,0,1)
   return Q().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,x.clone().cross(y)))
 }
 function contact(slot,target,lift,scale,plant){
   const [kind,s]=slot.split('_'),hand=kind==='hand',prox=bones[(hand?'upperarm_':'thigh_')+s],mid=bones[(hand?'lowerarm_':'calf_')+s],tip=bones[slot]
   const base=parentQ.clone().multiply(hand?palm(s):bind[slot])
   const q=Q().setFromUnitVectors(V(0,1,0),planeNormal(target,scale)).multiply(base)
   const p0=at(prox.name),p1=at(mid.name),p2=at(slot),upper=p0.distanceTo(p1),lower=p1.distanceTo(p2)
   const pole=V(s==='l'?1:-1,0,0).multiplyScalar(hand?.18:.12).add(V(0,hand?0:.55,hand?-1:1)).applyQuaternion(parentQ)
   // Seed an anatomical bend plane using the existing native solver, without
   // changing any translation or length. All subsequent solves keep it.
   const axis=target.clone().sub(p0).normalize(),hint=pole.clone().projectOnPlane(axis).normalize()
   const desired=axis.clone().multiplyScalar(.75).addScaledVector(hint,.68).normalize()
   const delta=Q().setFromUnitVectors(p1.sub(p0).normalize(),desired)
   setWorld(prox.name,delta.multiply(prox.getWorldQuaternion(Q())))
   solve(prox,mid,tip,target,q,pole);prox.updateWorldMatrix(true,true)
   let clearance=minClearance(slot)
   for(let i=0;i<2;i++){
     const gap=lift-clearance
     if(Math.abs(gap)<.0002*scale)break
     target.y+=clamp(gap,-.09*scale,.09*scale)
     solve(prox,mid,tip,target,q,pole);prox.updateWorldMatrix(true,true)
     clearance=minClearance(slot)
   }
   const error=at(slot).distanceTo(target)
   const grounded=plant&&error<=.02*scale&&Math.abs(clearance)<=.02*scale
   return {planted:grounded,requestedPlant:plant,reason:plant&&!grounded?'unreachable':null,error,clearance,lengthError:Math.max(Math.abs(at(prox.name).distanceTo(at(mid.name))-upper),Math.abs(at(mid.name).distanceTo(at(slot))-lower)),anchor:target.toArray(),actual:at(slot).toArray()}
 }
 // Capture the actual prior articulated visual pose, expressed entirely in
 // actor coordinates. Only the opt-in rest transition uses this history.
 function captureVisual(){
   return {position:root.position.clone(),rotation:root.quaternion.clone(),bones:Object.fromEntries(Object.entries(bones).map(([n,b])=>[n,{p:b.position.clone(),q:b.quaternion.clone(),s:b.scale.clone()}]))}
 }
 function restoreVisual(pose){
   root.position.copy(pose.position);root.quaternion.copy(pose.rotation)
   for(const [n,b] of Object.entries(bones)){b.position.copy(pose.bones[n].p);b.quaternion.copy(pose.bones[n].q);b.scale.copy(pose.bones[n].s)}
   parent.updateMatrixWorld(true)
 }
 function constrain(result,scale,dt=0){
   if(!self)return result
   const contacts=self.resolve(result.state==='gallop'||result.state==='chase'?{maxChange:Math.max(0,Math.min(.45,dt*24))}:{})
   if(contacts.changed)for(const [slot,c] of Object.entries(result.slots)){
     const clearance=minClearance(slot),actual=at(slot)
     // All existing support targets and distal world orientations stay fixed.
     // Re-sample actual skin because mixed bind weights near a joint can shift.
     const planted=c.planted&&Math.abs(clearance)<=.02*scale
     result.slots[slot]={...c,planted,clearance,actual:actual.toArray(),reason:c.planted&&!planted?'self-contact-clearance':c.reason}
   }
   return {...result,selfContact:contacts}
 }
 function finishVisual(result,elapsed,scale,dt){
   result=constrain(result,scale,dt)
   if(!rest)return result
   if(restTransition){
     const {from,duration}=restTransition,phase=clamp(elapsed/duration),w=smooth(phase)
     if(w<1){
       const goal=captureVisual()
       if(w===0)restoreVisual(from)
       else{
         root.position.copy(from.position).lerp(goal.position,w);root.quaternion.copy(from.rotation).slerp(goal.rotation,w)
         for(const [n,b] of Object.entries(bones)){const a=from.bones[n],z=goal.bones[n];b.position.copy(a.p).lerp(z.p,w);b.quaternion.copy(a.q).slerp(z.q,w).normalize();b.scale.copy(a.s).lerp(z.s,w)}
         parent.updateMatrixWorld(true)
       }
       // Interpolating articulated endpoints instead of re-seeding the
       // elbow plane on each intermediate frame prevents bend flips. Only
       // the presentation root is fitted vertically to the actual skin.
       // Intermediate tips are diagnostic observations, not locked anchors.
       let resolved
       if(w>0){
         // A pole correction rotates the wrist around its fixed support.
         // Limit its angular velocity through the blend, as in locomotion.
         const step=Math.max(0,elapsed-(restTransition.last??0))
         restTransition.last=elapsed
         resolved=self?.resolve({maxChange:Math.min(.45,8*step)})
         mesh.skeleton.update();let gap=Infinity
         for(let i=0;i<mesh.geometry.getAttribute('position').count;i++){
           mesh.getVertexPosition(i,scratch).applyMatrix4(mesh.matrixWorld)
           gap=Math.min(gap,scratch.y-terrain(scratch.x,scratch.z))
         }
         const delta=-gap,origin=root.getWorldPosition(V()),a=parent.worldToLocal(origin.clone()),b=parent.worldToLocal(origin.add(V(0,delta,0)))
         root.position.add(b.sub(a));parent.updateMatrixWorld(true)
       }
       const contacts={}
       for(const n of slots){
         const [kind,side]=n.split('_'),hand=kind==='hand',mid=(hand?'lowerarm_':'calf_')+side,prox=(hand?'upperarm_':'thigh_')+side,tip=at(n),gap=minClearance(n),grounded=Math.abs(gap)<.008*scale
         const lengthError=Math.max(Math.abs(at(prox).distanceTo(at(mid))-original[mid].position.length()*scale),Math.abs(at(mid).distanceTo(tip)-original[n].position.length()*scale))
         contacts[n]={requestedPlant:false,planted:false,grounded,clearance:gap,error:null,lengthError,anchor:null,actual:tip.toArray()}
       }
       if(self&&!resolved){const {max,maxModel,active,sum}=self.measure();const observed={max,maxModel,active,sum};resolved={before:observed,after:observed,changed:0}}
       result={...result,slots:contacts,transition:w,...(self?{selfContact:resolved}:null)}
     }else restTransition=null
   }
   return result
 }
 function pose({state='walk',distance=0,speed=0,progress=0,elapsed=0,dt=0}={}){
  if(!modes.has(state)||![distance,speed,progress,elapsed,dt].every(Number.isFinite))throw new RangeError('Invalid quadruped presentation frame')
  if(rest&&visualState!==state){
    parent.updateMatrixWorld(true)
    restTransition=visualState&&(visualState==='seated'||state==='seated')?{from:captureVisual(),duration:state==='seated'?rest.enterSeconds:rest.leaveSeconds}:null
    visualState=state;self?.reset()
  }
  reset();parent.getWorldPosition(actor);parent.getWorldQuaternion(parentQ)
  const sc=root.getWorldScale(V()),scale=sc.x
  if(!(scale>0)||Math.max(Math.abs(sc.y-scale),Math.abs(sc.z-scale))>.0001)throw new RangeError('Quadruped requires uniform scale')
  const family=(state==='gallop'||state==='chase')?'gallop':state==='seated'?'seated':'walk'
  const moved=lastActor?actor.distanceTo(lastActor):0
  const turned=lastParentQ?parentQ.angleTo(lastParentQ):0
  if(lastMode!==family)self?.reset()
  if(lastMode!==family||distance<lastDistance||distance-lastDistance>scale*p.gallopStride*2||
    moved>Math.max(.32*scale,Math.max(0,distance-lastDistance)+.20*scale)||turned>.65)resetContacts()
  lastMode=family;lastDistance=distance;lastActor=actor.clone();lastParentQ=parentQ.clone()
  if(state==='seated'&&rest){
    sampleCrouched(clamp(progress));root.updateMatrixWorld(true)
    setHip(rest.hipHeight,rest.hipForward)
    const result={}
    for(const s of ['l','r'])for(const kind of ['foot','hand']){
      const k=kind+'_'+s,hand=kind==='hand',t=parent.localToWorld(V((s==='l'?1:-1)*(hand?rest.handX:rest.footX),0,hand?rest.handZ:rest.footZ))
      t.y=terrain(t.x,t.z)+(hand?.075:.087)*scale
      result[k]=contact(k,t,0,scale,true)
    }
    return finishVisual({state,available:true,slots:result,scale},elapsed,scale,dt)
  }
  if(state==='seated'){
    if(typeof sampleSeated!=='function')return {state,available:false,slots:{}}
    sampleSeated(clamp(progress));root.updateMatrixWorld(true)
    setHip(.033)
    // Align the actual seated lower torso on the terrain before placing feet.
    // Keep parent immutable; this only shifts the dedicated visual root.
    let gap=Infinity
    mesh.skeleton.update()
    const seatCenter=at('pelvis')
    for(let i=0;i<mesh.geometry.getAttribute('position').count;i++){
      mesh.getVertexPosition(i,scratch).applyMatrix4(mesh.matrixWorld)
      if(Math.hypot(scratch.x-seatCenter.x,scratch.z-seatCenter.z)<.24*scale)gap=Math.min(gap,scratch.y-terrain(scratch.x,scratch.z))
    }
    if(Number.isFinite(gap))root.position.y-=clamp(gap/scale,-.10,.10)
    parent.updateMatrixWorld(true)
    const result={}
    for(const s of ['l','r']){
      const k='foot_'+s,t=parent.localToWorld(V(s==='l'?.18:-.18,0,.55))
      t.y=terrain(t.x,t.z)+.096*scale;result[k]=contact(k,t,0,scale,true)
    }
    // The longer creature arms retain the authored seated reach, but palms
    // need terrain support just like feet instead of burying fingers in soil.
    if(p.seatedPalmSupport)for(const s of ['l','r']){
      const k='hand_'+s,t=at(k)
      t.y=terrain(t.x,t.z)+.045*scale
      result[k]=contact(k,t,0,scale,true)
    }
    return constrain({state,available:true,slots:result},scale)
  }
  const g=quadrupedGait(distance/scale,family,p)
  // At rest, all limbs bear weight; distance is frozen by caller and no
  // time-driven gait or artificial aerial gap survives a stop.
  if(Math.abs(speed)<.035){g.flight=false;g.hop=0;for(const [name,c] of Object.entries(g.pose)){c.lift=0;c.planted=true;c.z=name.startsWith('hand')?p.frontBase-.06:p.rearBase-.025}}
  const attack=(state==='lunge'||state==='attack')?smooth(progress/.32)*(1-smooth((progress-.40)/.60)):0
  const prepare=state==='alert'?smooth(progress):0
  const active=Math.abs(speed)>=.035
  // The pelvis/shoulders follow the distance-driven support beat, never a
  // wall clock. The hind pair drives the stride; the front pair catches it.
  // Longitudinal stretch is pose-only, not bone scale or simulation motion.
  const transfer=active?(family==='gallop'?1:.35)*Math.cos((g.phase-.61)*Math.PI*2):0
  const arch=g.flight?p.arcWave+.06*g.hop:0
  root.quaternion.copy(rootPose.quaternion).multiply(tilt(p.hipPitch+.045*transfer));root.updateMatrixWorld(true)
  const stanceHeight=active||p.seatedPalmSupport?p.hipHeight:Math.min(p.hipHeight,.49)
  const ahead=parent.localToWorld(V(0,0,.25))
  const rise=clamp((terrain(ahead.x,ahead.z)-terrain(actor.x,actor.z))/scale,0,.045)
  setHip(stanceHeight+rise+(p.gallopHopHeight??.060)*g.hop+p.hipWave*transfer-.045*attack-.055*prepare,p.hipTravel*transfer+.125*attack+.035*prepare)
  for(const [n,a] of [['spine_01',p.spineA-arch*.5+p.stretch*(.025/.045)*transfer],['spine_02',p.spineB-arch+p.stretch*(.035/.045)*transfer],['spine_03',p.spineC-arch+p.stretch*transfer],['neck_01',p.neck+.12*prepare+.055*transfer],['Head',p.head+.22*attack+.18*prepare+.035*transfer]])
   setWorld(n,parentQ.clone().multiply(tilt(a)).multiply(bind[n]))
  const result={}
  for(const name of slots){
   const c=g.pose[name],hand=name.startsWith('hand'),planned=parent.localToWorld(V(c.x,0,c.z)),target=planned.clone()
   const previouslyLocked=!!anchors[name]
   if(c.planted){
     if(!anchors[name])anchors[name]=target.clone()
     target.x=anchors[name].x;target.z=anchors[name].z
   }else delete anchors[name]
   target.y=terrain(target.x,target.z)+((hand?.075:.087)+c.lift)*scale
   let solved=contact(name,target,c.lift*scale,scale,c.planted)
   // An old locked world point can become unreachable on sharp turns,
   // fast rushes or uneven terrain. Try the new local stance once instead
   // of falsely reporting a contact on a floating limb. This frame is
   // explicitly a break in continuous planting, even if retry grounds it.
   if(c.planted&&!solved.planted&&previouslyLocked){
     delete anchors[name]
     planned.y=terrain(planned.x,planned.z)+(hand?.075:.087)*scale
     const retry=contact(name,planned,0,scale,true)
     if(retry.planted){anchors[name]=planned.clone();solved={...retry,planted:false,reason:'reanchored'}}
     else solved=retry
   }
   if(c.planted&&!solved.planted&&solved.reason!=='reanchored')delete anchors[name]
   result[name]=solved
  }
  return finishVisual({state,available:true,flight:g.flight,slots:result,scale},elapsed,scale,dt)
 }
 const clearVisual=()=>{restTransition=visualState=null;self?.reset()}
 // Defer #258 until after the native transition and support IK. The
 // same calibrated owner is also used by the original unaided route.
 function apply(input,support){
   if(!support)return pose(input)
   let result
   self=null
   try{result=pose(input)}finally{self=owner}
   if(!result.available)return result
   const loads=Object.fromEntries(Object.entries(result.slots).map(([id,c])=>[id,Number(c.requestedPlant||c.planted)]))
   const body=support.sample({loads,dt:input.dt})
   for(const [id,c] of Object.entries(result.slots)){
     const hit=body.contacts.find(p=>p.id===id)
     c.planted=!!hit?.planted
     c.clearance=minClearance(id)
     c.actual=at(id).toArray()
     if(hit){c.error=hit.error;c.anchor=hit.target.toArray()}
     if(c.planted)c.reason=null
     if(c.requestedPlant&&!c.planted)c.reason='unreachable'
   }
   return {...result,body,selfContact:body.self}
 }
 return {apply,contacts:owner,skinClearance:minClearance,reset(){clearVisual();resetContacts();reset()},dispose(){clearVisual();resetContacts();reset()}}
}
