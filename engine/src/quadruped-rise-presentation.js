import * as T from 'three'
import {limbSolver} from './locomotion.js'

const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),Q=()=>new T.Quaternion(),clamp=x=>Math.max(0,Math.min(1,x)),smooth=x=>{x=clamp(x);return x*x*(3-2*x)}
const feet=['foot_l','foot_r'],hands=['hand_l','hand_r'],slots=[...feet,...hands]
const upper=/^(spine_0[123]|neck_01|Head|clavicle_|upperarm_|lowerarm_|hand_|(?:index|middle|ring|pinky|thumb)_)/
// Visual-only transition driven exclusively by caller progress. Original
// procedural weight transfer; authored native clips supply upright torso and
// arm pose. This module never reads a capture, mutates gameplay or emits magic.
export function createQuadrupedRisePresentation({rig,mesh,floor,quadruped,clips}){
 const root=rig?.root,parent=root?.parent,bones=rig?.bones
 if(!root||!parent||!mesh?.isSkinnedMesh||typeof floor!=='function'||typeof quadruped?.apply!=='function')throw new TypeError('Invalid rise presentation rig')
 for(const k of ['crouch-idle','idle','prepare','cast'])if(!clips?.[k]?.tracks?.length)throw new RangeError('Missing authored action: '+k)
 const names=Object.keys(bones),solve=limbSolver(),at=n=>bones[n].getWorldPosition(V()),scratch=V(),scaleV=V()
 const bind=names.map(n=>({p:bones[n].position.clone(),q:bones[n].quaternion.clone(),s:bones[n].scale.clone()}))
 const initialRoot={p:root.position.clone(),q:root.quaternion.clone(),s:root.scale.clone()}
 const tracks=Object.fromEntries(['crouch-idle','idle','prepare','cast'].map(k=>[k,new Map(clips[k].tracks.filter(t=>t.name.endsWith('.quaternion')).map(t=>[t.name.slice(0,-11),t.createInterpolant()]))]))
 const wt=mesh.geometry.getAttribute('skinWeight'),ids=mesh.geometry.getAttribute('skinIndex')
 const subsets=Object.fromEntries(slots.map(n=>{
  const [kind,side]=n.split('_'),allowed=new Set(mesh.skeleton.bones.map((b,i)=>new RegExp((kind==='hand'?'^(hand|thumb_|index_|middle_|ring_|pinky_)':'^(foot|ball)')+'.*_'+side+'$').test(b.name)?i:-1).filter(i=>i>=0)),a=[]
  for(let i=0;i<wt.count;i++){let w=0;for(let k=0;k<4;k++)if(allowed.has(ids.array[i*4+k]))w+=wt.array[i*4+k];if(w>.75)a.push(i)}
  if(!a.length)throw new Error('No contact skin: '+n)
  return[n,a]
 }))
 let session=null
 const world=()=>parent.updateMatrixWorld(true)
 const terrain=(x,z)=>{const h=floor(x,z);if(!Number.isFinite(h))throw new RangeError('Nonfinite terrain');return h}
 function capture(){return {p:root.position.clone(),q:root.quaternion.clone(),bones:names.map(n=>bones[n].quaternion.clone())}}
 function restore(pose){root.position.copy(pose.p);root.quaternion.copy(pose.q);root.scale.copy(initialRoot.s);names.forEach((n,i)=>{const b=bones[n];b.position.copy(bind[i].p);b.scale.copy(bind[i].s);b.quaternion.copy(pose.bones[i])});world()}
 function mix(a,b,w){return {p:a.p.clone().lerp(b.p,w),q:a.q.clone().slerp(b.q,w),bones:a.bones.map((q,i)=>q.clone().slerp(b.bones[i],w))}}
 function clipPose(id,progress){
  const c=clips[id],t=clamp(progress)*c.duration
  return {p:initialRoot.p.clone(),q:initialRoot.q.clone(),bones:names.map((n,i)=>{const track=tracks[id].get(n);return track?Q().fromArray(track.evaluate(t)).normalize():bind[i].q.clone()})}
 }
 function clearance(slot){mesh.skeleton.update();let y=Infinity;for(const i of subsets[slot]){mesh.getVertexPosition(i,scratch).applyMatrix4(mesh.matrixWorld);y=Math.min(y,scratch.y-terrain(scratch.x,scratch.z))}return y}
 function contact(slot,target,orientation,lift,planted){
  const [kind,s]=slot.split('_'),hand=kind==='hand',prox=bones[(hand?'upperarm_':'thigh_')+s],mid=bones[(hand?'lowerarm_':'calf_')+s],tip=bones[slot]
  const p0=at(prox.name),p1=at(mid.name),p2=at(slot),a=p0.distanceTo(p1),b=p1.distanceTo(p2),pole=V(s==='l'?.18:-.18,hand?.1:.55,hand?-1:1).applyQuaternion(parent.getWorldQuaternion(Q()))
  // The native solver clamps unreachable lengths. Re-evaluate real skin
  // clearance at the actual ground, not a hand or foot joint proxy.
  const requested=target.clone()
  solve(prox,mid,tip,target,orientation,pole);world()
  let gap=clearance(slot)
  for(let k=0;k<3&&Math.abs(gap-lift)>.0005*session.scale;k++){target.y+=T.MathUtils.clamp(lift-gap,-.12*session.scale,.12*session.scale);solve(prox,mid,tip,target,orientation,pole);world();gap=clearance(slot)}
  const error=at(slot).distanceTo(target),grounded=planted&&Math.abs(gap)<=.015*session.scale&&error<=.02*session.scale
  return {requestedPlant:planted,planted:grounded,clearance:gap,error,actual:at(slot).toArray(),anchor:requested.toArray(),lengthError:Math.max(Math.abs(at(prox.name).distanceTo(at(mid.name))-a),Math.abs(at(mid.name).distanceTo(at(slot))-b))}
 }
 function placeHip(goal){const current=parent.worldToLocal(at('pelvis')),wanted=parent.worldToLocal(goal.clone());root.position.add(wanted.sub(current));world()}
 function begin(distance){
  const first=quadruped.apply({state:'patrol',distance,speed:0,progress:0})
  if(!first.available||Object.values(first.slots).some(c=>!c.planted))return false
  world();const scale=root.getWorldScale(scaleV).x
  if(!(scale>0)||Math.abs(scaleV.y-scale)>.0001||Math.abs(scaleV.z-scale)>.0001)throw new RangeError('Rise requires uniform scale')
  const origin=parent.getWorldPosition(V()),yaw=parent.getWorldQuaternion(Q()),forward=V(0,0,1).applyQuaternion(yaw).setY(0).normalize()
  const start=capture(),anchors=Object.fromEntries(slots.map(n=>[n,{p:at(n),q:bones[n].getWorldQuaternion(Q()),offset:at(n).y-terrain(at(n).x,at(n).z)}]))
  const stagger=anchors.foot_l.p.clone().addScaledVector(forward,.19*scale)
  stagger.y=terrain(stagger.x,stagger.z)+anchors.foot_l.offset
  const stand=mix(clipPose('crouch-idle',.25),clipPose('idle',.25),.42)
  const startHip=at('pelvis'),mid=stagger.clone().lerp(anchors.foot_r.p,.5)
  const standHip=mid.clone().addScaledVector(forward,-.035*scale)
  standHip.y=terrain(mid.x,mid.z)+.765*scale
  session={distance,scale,origin,yaw,start,stand,anchors,stagger,startHip,standHip}
  return true
 }
 function poseAt(p){
  const {start,stand,startHip,standHip}=session
  // Keep the palms loaded until the staggered step has landed.
  const rise=smooth((p-.25)/.75)
  restore(mix(start,stand,rise));placeHip(startHip.clone().lerp(standHip,rise))
  const result={}
  const step=smooth(p/.25),lift=.075*session.scale*Math.sin(Math.PI*step)
  for(const n of feet){
    const a=session.anchors[n],target=n==='foot_l'?a.p.clone().lerp(session.stagger,step):a.p.clone()
    const stepLift=n==='foot_l'?lift:0
    target.y=terrain(target.x,target.z)+a.offset+stepLift
    result[n]=contact(n,target,a.q,stepLift,n==='foot_r'||step<=.00001||step>=.99999)
  }
  // The non-stepping foot plus both hands support the preparation. Release
  // hands only after the staggered foot has landed; blend to authored pose.
  const release=smooth((p-.25)/.35)
  for(const n of hands){
   const a=session.anchors[n],natural=at(n),q=bones[n].getWorldQuaternion(Q())
   const side=n.at(-1),chain=['upperarm_'+side,'lowerarm_'+side,n].map(k=>[bones[k],bones[k].quaternion.clone()])
   if(release>=.99999){result[n]={planted:false,requestedPlant:false,clearance:clearance(n),actual:natural.toArray(),lengthError:0};continue}
   const target=a.p.clone().lerp(natural,release)
   const h=.06*session.scale*Math.sin(Math.PI*release)
   target.y=Math.max(terrain(target.x,target.z)+a.offset+h,target.y)
   const want=release<=.00001?0:Math.max(0,target.y-terrain(target.x,target.z)-a.offset)
   result[n]=contact(n,target,a.q.clone().slerp(q,release),want,release<=.00001)
   // Fade the contact solution into the authored arm pose before releasing
   // its solver entirely. This removes the elbow-plane discontinuity when
   // the raised wrist crosses over the original quadruped contact.
   const disengage=smooth((release-.08)/.78)
   if(disengage>0){for(const [b,goal] of chain)b.quaternion.slerp(goal,disengage);world();result[n]={...result[n],planted:false,requestedPlant:false,clearance:clearance(n),actual:at(n).toArray()}}
  }
  return result
 }
 function castAt(p,marker){
  restore(session.stand);placeHip(session.standHip)
  const m=T.MathUtils.clamp(marker,.15,.85),a=clipPose('prepare',p/m),b=clipPose('cast',(p-m)/(1-m))
  const release=smooth((p-m+.035)/.07),edge=smooth(p/.15)*(1-smooth((p-.82)/.18)),pose=mix(a,b,release)
  names.forEach((n,i)=>{if(upper.test(n))bones[n].quaternion.slerp(pose.bones[i],edge)})
  world()
  const result={}
  for(const n of feet){const a=session.anchors[n],target=n==='foot_l'?session.stagger.clone():a.p.clone();target.y=terrain(target.x,target.z)+a.offset;result[n]=contact(n,target,a.q,0,true)}
  for(const n of hands)result[n]={requestedPlant:false,planted:false,clearance:clearance(n),actual:at(n).toArray(),lengthError:0}
  return result
 }
 function reset(){session=null;quadruped.reset?.()}
 function apply({state='rise',progress=0,distance=0,marker=.50,returnFrom}={}){
  if(!['rise','cast','return'].includes(state)||![progress,distance,marker].every(Number.isFinite)||
    (returnFrom!==undefined&&!Number.isFinite(returnFrom)))throw new RangeError('Invalid rise frame')
  // An interrupted transition that was never rendered has no known
  // world anchors. Do not invent an upright pose just to return from it.
  if(!session&&state==='return')return {available:false,reason:'return-without-active-presentation',slots:{}}
  if(!session&&!begin(distance))return {available:false,reason:'initial-support-unavailable',slots:{}}
  world()
  if(parent.getWorldPosition(V()).distanceTo(session.origin)>.12*session.scale||parent.getWorldQuaternion(Q()).angleTo(session.yaw)>.25){
   reset();return {available:false,reason:'actor-moved-during-visual-transition',slots:{}}
  }
  const p=clamp(progress)
  let slots,fraction
  if(state==='return'){
   if(session.lastState!=='return'||!session.returnStart){
    const attained=returnFrom===undefined?(session.lastState==='rise'?session.lastProgress??0:1):clamp(returnFrom)
    session.returnStart={fraction:attained,cast:session.lastState==='cast'?session.lastCast:null}
   }
   const start=session.returnStart
   // Partial rises reverse their attained fraction, never start at upright.
   fraction=start.fraction*(1-p)
   slots=poseAt(fraction)
   // The source pose at cast interruption may have a lifted wrist/torso
   // different from the neutral stance. Retain its actual last rendered
   // upper-body articulation, then blend it out before hands can replant.
   // The lower body remains the same world-anchored return solution.
   if(start.cast&&fraction>.60){
    const remain=(1-smooth(p/.22))*smooth((fraction-.60)/.18)
    if(remain>0){
     names.forEach((n,i)=>{if(upper.test(n))bones[n].quaternion.slerp(start.cast.bones[i],remain)})
     world()
     for(const n of hands)slots[n]={...slots[n],planted:false,requestedPlant:false,clearance:clearance(n),actual:at(n).toArray()}
    }
   }
  }else{
   session.returnStart=null
   if(state==='cast'){slots=castAt(p,marker);session.lastCast=capture();fraction=1}
   else{slots=poseAt(p);fraction=p;session.lastCast=null}
  }
  session.lastState=state;session.lastProgress=p
  if(state==='return'&&p===1){restore(session.start);session=null}
  return {available:true,state,progress:p,riseFraction:fraction,slots}
 }
 return {apply,reset,dispose:reset}
}
