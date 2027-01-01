// Generic, deterministic presentation track over the native rig. Authored
// joints and the tool mount are sampled by the same interpolation for
// visualization and contact. No damage, input, movement or game rules.
import * as T from 'three'
import {limbSolver} from './locomotion.js'
import {beginToolSweep} from './tool-sweep.js'
const finite=Number.isFinite
const array=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(finite)
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const ease=v=>{v=clamp(v,0,1);return v*v*(3-2*v)}

export function defineToolAction(data){
  if(data?.version!==1||!Array.isArray(data.joints)||!data.joints.length||data.joints.length>64||
    !Array.isArray(data.frames)||data.frames.length<2||data.frames.length>128||!data.tool)
    throw new TypeError('Invalid native tool action')
  const names=new Set(),nodes=data.joints.map((j,i)=>{
    if(typeof j.id!=='string'||names.has(j.id)||!Number.isInteger(j.parent)||j.parent>=i||j.parent< -1||(i>0&&j.parent===-1))
      throw new TypeError('Invalid tool pose hierarchy')
    names.add(j.id);return {id:j.id,parent:j.parent}
  })
  const pose=data.frames.map((f,i)=>{
    if(!finite(f.phase)||f.phase<0||f.phase>1||(i&&f.phase<=data.frames[i-1].phase)||!finite(f.rootY)||
      !Array.isArray(f.joints)||f.joints.length!==nodes.length||f.joints.some(v=>!array(v,7)))
      throw new TypeError('Invalid tool pose sample')
    return {phase:f.phase,rootY:f.rootY,joints:f.joints.map(v=>({
      p:new T.Vector3(...v.slice(0,3)),q:new T.Quaternion(...v.slice(3)).normalize()
    }))}
  })
  const tool=data.tool,bone=nodes.findIndex(n=>n.id===tool.joint)
  if(bone<0||!array(tool.position,3)||!array(tool.quaternion,4)||!array(tool.scale,3)||
    tool.scale.some(x=>x<=0)||Math.max(...tool.scale)-Math.min(...tool.scale)>1e-10||
    !array(tool.base,3)||!array(tool.tip,3))throw new TypeError('Invalid native tool mount')
  const unit=new T.Vector3(1,1,1),mount=new T.Matrix4().compose(new T.Vector3(...tool.position),
    new T.Quaternion(...tool.quaternion).normalize(),new T.Vector3(...tool.scale))
  const start=pose[0].phase,end=pose.at(-1).phase
  function frame(phase){
    if(!finite(phase))throw new TypeError('Invalid tool phase')
    const t=clamp(phase,start,end)
    let i=1;while(i<pose.length-1&&pose[i].phase<t)i++
    const a=pose[i-1],b=pose[i],k=(t-a.phase)/(b.phase-a.phase)
    return {rootY:T.MathUtils.lerp(a.rootY,b.rootY,k),joints:a.joints.map((j,n)=>({
      p:j.p.clone().lerp(b.joints[n].p,k),q:j.q.clone().slerp(b.joints[n].q,k).normalize()
    }))}
  }
  function weight(phase){return (start===0?1:ease(phase/start))*(end===1?1:ease((1-phase)/(1-end)))}
  function apply(rig,phase,gain=1){
    if(!finite(gain)||gain<0||gain>1)throw new TypeError('Invalid tool pose gain')
    const sample=frame(phase),blend=weight(phase)*gain
    if(!blend)return
    rig.root.position.y=T.MathUtils.lerp(rig.root.position.y,sample.rootY,blend)
    for(let i=0;i<nodes.length;i++){
      const joint=rig.bones[nodes[i].id]
      if(!joint)throw new RangeError('Tool pose rig missing '+nodes[i].id)
      const value=sample.joints[i]
      joint.position.lerp(value.p,blend)
      joint.quaternion.normalize().slerp(value.q,blend).normalize()
    }
    rig.root.updateMatrixWorld(true)
  }
  function toolPose(phase,origin,yaw){
    if(!origin||![origin.x,origin.y,origin.z,yaw].every(finite))throw new TypeError('Invalid tool action origin')
    const sample=frame(phase),baseFrame=new T.Matrix4().compose(
      new T.Vector3(origin.x,origin.y+sample.rootY,origin.z),
      new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),Math.PI-yaw),unit)
    const matrices=[]
    for(let i=0;i<=bone;i++){
      const {p,q}=sample.joints[i],parent=nodes[i].parent
      matrices.push(new T.Matrix4().multiplyMatrices(parent<0?baseFrame:matrices[parent],new T.Matrix4().compose(p,q,unit)))
    }
    return endpoints(matrices[bone].multiply(mount))
  }
  function endpoints(world){
    const point=v=>new T.Vector3(...v).applyMatrix4(world)
    return {base:point(tool.base),tip:point(tool.tip)}
  }
  function mountedPose(object){
    object.updateWorldMatrix(true,false)
    return endpoints(object.matrixWorld)
  }
  return Object.freeze({window:Object.freeze([start,end]),weight,apply,toolPose,mountedPose,
    sampleLocal(phase){if(!finite(phase)||phase<0||phase>1)throw new TypeError('Invalid local tool phase');const s=frame(phase);return {phase,rootY:s.rootY,joints:s.joints.map(j=>[...j.p.toArray(),...j.q.toArray()])}}})
}

// A bounded displacement request over an action's own clock. The host passes
// the delta to its existing collision controller once, never replays blocked
// distance or integrates a new position. Direction is immutable at acceptance.
export function beginActionAdvance({distance,duration},start,yaw){
  if(![distance,duration,start,yaw].every(finite)||distance<0||distance>2||duration<=0||duration>2||start<0)
    throw new TypeError('Invalid action advance')
  let prior=0,cancelled=false
  return Object.freeze({
    cancel(){cancelled=true},
    request(now){
      if(!finite(now)||now<start+prior-1e-9)throw new RangeError('Action advance clock reversed')
      if(cancelled)return {dx:0,dz:0}
      const next=clamp(now-start,0,duration)
      // Uniform native request; no late catch-up or speed spike.
      const delta=distance*(next-prior)/duration;prior=next
      return {dx:Math.sin(yaw)*delta,dz:-Math.cos(yaw)*delta}
    }
  })
}

// Target adaptation over an existing authored marker track. The authored
// pelvis, torso, legs and every local translation stay untouched. Only the
// existing length-preserving limb solver may alter upperarm/lowerarm/hand rotations.
// This predicts a requested contact pose; actual native sweep is still the
// sole authority for a hit. A standing short tool may legitimately fail.
export function planToolContact(data,{origin,target,yaw,side='r',normal=null,
  maxError=.035,maxCorrection=.6,duration,fixedStep,contactFraction=null,contactWindow=null}={}){
  if(!origin||!target||![origin.x,origin.y,origin.z,target.x,target.y,target.z,yaw,maxError,maxCorrection].every(finite)||
     !['r','l'].includes(side)||maxError<=0||maxError>.1||maxCorrection<0||maxCorrection>.6||
     ![duration,fixedStep].every(finite)||duration<=0||duration>2||fixedStep<=0||fixedStep>duration||duration/fixedStep>128||
     contactFraction!==null&&(!finite(contactFraction)||contactFraction<0||contactFraction>1)||
     contactWindow!==null&&(!array(contactWindow,2)||contactWindow[0]<0||contactWindow[1]>1||contactWindow[0]>=contactWindow[1])||
     normal!==null&&(![normal.x,normal.y,normal.z].every(finite)||Math.abs(Math.hypot(normal.x,normal.y,normal.z)-1)>1e-3))
    throw new TypeError('Invalid tool contact intent')
  const original=defineToolAction(data),names=data.joints.map(j=>j.id)
  const [armIndex,elbowIndex,handIndex]=['upperarm_','lowerarm_','hand_'].map(n=>names.indexOf(n+side))
  if(armIndex<0||elbowIndex<0||handIndex<0||data.tool.joint!==names[handIndex]||
     data.joints[elbowIndex].parent!==armIndex||data.joints[handIndex].parent!==elbowIndex)
    throw new TypeError('Invalid anatomical tool chain')
  const root=new T.Group(),nodes=data.joints.map(j=>new T.Object3D())
  for(let i=0;i<nodes.length;i++)(data.joints[i].parent<0?root:nodes[data.joints[i].parent]).add(nodes[i])
  const arm=nodes[armIndex],elbow=nodes[elbowIndex],hand=nodes[handIndex],tool=new T.Object3D()
  hand.add(tool);tool.position.fromArray(data.tool.position);tool.quaternion.fromArray(data.tool.quaternion).normalize();tool.scale.fromArray(data.tool.scale)
  root.rotation.y=Math.PI-yaw
  const goal=new T.Vector3(target.x,target.y,target.z),normalVector=normal&&new T.Vector3(normal.x,normal.y,normal.z)
  const localPoint=new T.Vector3(),base=new T.Vector3(...data.tool.base),tip=new T.Vector3(...data.tool.tip)
  if(base.distanceToSquared(tip)<1e-10)throw new TypeError("Empty tool contact segment")
  const wrist=new T.Vector3(),orientation=new T.Quaternion(),actual=new T.Vector3(),solve=limbSolver()
  function load(phase){
    const row=original.sampleLocal(phase)
    root.position.set(origin.x,origin.y+row.rootY,origin.z)
    nodes.forEach((node,i)=>{node.position.fromArray(row.joints[i]);node.quaternion.fromArray(row.joints[i],3).normalize()})
    root.updateMatrixWorld(true)
    return row
  }
  function contact(fraction){return actual.copy(localPoint.copy(base).lerp(tip,fraction)).applyMatrix4(tool.matrixWorld)}
  function adjust(phase,fraction,requested){
    const row=load(phase),angles=[armIndex,elbowIndex,handIndex].map(i=>nodes[i].quaternion.clone())
    hand.getWorldQuaternion(orientation)
    for(let pass=0;pass<4;pass++){
      hand.getWorldPosition(wrist);tool.updateWorldMatrix(true,false)
      wrist.add(requested.clone().sub(contact(fraction)))
      solve(arm,elbow,hand,wrist,orientation,undefined,{minBend:.10,maxBend:2.42},fixedStep)
      root.updateMatrixWorld(true)
      if(contact(fraction).distanceTo(requested)<.001)break
    }
    for(const i of [armIndex,elbowIndex,handIndex])row.joints[i]=[...nodes[i].position.toArray(),...nodes[i].quaternion.toArray()]
    const jointDelta=Math.max(...[armIndex,elbowIndex,handIndex].map((i,n)=>nodes[i].quaternion.angleTo(angles[n])))
    return {row,point:contact(fraction).clone(),jointDelta}
  }
  // Use real authored segment positions, not an invented arm length/target ray.
  const [open,close]=contactWindow??original.window,candidates=[]
  if(open<original.window[0]||close>original.window[1])throw new RangeError("Contact window outside authored pose")
  for(let i=Math.floor(open*duration/fixedStep)+1;i*fixedStep<close*duration-1e-10;i++){
    const phase=i*fixedStep/duration,p=original.toolPose(phase,origin,yaw),edge=p.tip.clone().sub(p.base)
    const fraction=contactFraction??clamp(goal.clone().sub(p.base).dot(edge)/edge.lengthSq(),0,1)
    const point=p.base.clone().addScaledVector(edge,fraction),error=point.distanceTo(goal)
    if(error<=maxCorrection)candidates.push({phase,fraction,point,error})
  }
  candidates.sort((a,b)=>a.error-b.error||a.phase-b.phase)
  let best=null
  for(const candidate of candidates.slice(0,6)){
    const hit=candidate.error<=maxError?{point:candidate.point,jointDelta:0}:adjust(candidate.phase,candidate.fraction,goal),error=hit.point.distanceTo(goal)
    if(hit.jointDelta>.65)continue
    if(!best||error<best.error)best={...candidate,error,point:hit.point,unchanged:hit.jointDelta===0}
    if(error<=maxError)break
  }
  const denied=(reason,errorM=best?.error??null)=>Object.freeze({reachable:false,reason,errorM})
  if(!best||best.error>maxError)return denied('anatomical-reach')
  const delta=goal.clone().sub(original.toolPose(best.phase,origin,yaw).base.lerp(original.toolPose(best.phase,origin,yaw).tip,best.fraction))
  const phases=[...new Set([...data.frames.map(f=>f.phase),open,close,best.phase])].sort((a,b)=>a-b)
  if(!best.unchanged&&phases.length>128)return denied('pose-budget')
  let excessive=false
  const frames=best.unchanged?data.frames:phases.map(phase=>{
    if(phase<=open||phase>=close)return original.sampleLocal(phase)
    const k=ease(phase<=best.phase?(phase-open)/(best.phase-open):(close-phase)/(close-best.phase))
    const p=original.toolPose(phase,origin,yaw),requested=p.base.lerp(p.tip,best.fraction).addScaledVector(delta,k)
    const result=adjust(phase,best.fraction,requested)
    if(result.jointDelta>.65)excessive=true
    return result.row
  })
  if(excessive&&!best.unchanged)return denied('joint-limit')
  const pose=best.unchanged?original:defineToolAction({...data,frames})
  const point=phase=>{const p=pose.toolPose(phase,origin,yaw);return p.base.lerp(p.tip,best.fraction)}
  const witness=point(best.phase),error=witness.distanceTo(goal)
  if(error>maxError)return denied('interpolated-reach',error)
  const dt=fixedStep/duration,travel=point(best.phase).sub(point(Math.max(0,best.phase-dt)))
  if(travel.lengthSq()<1e-8||normalVector&&travel.clone().normalize().dot(normalVector)>=-.05)return denied('approach',error)
  return Object.freeze({reachable:true,reason:null,errorM:error,phase:best.phase,fraction:best.fraction,
    point:Object.freeze({x:witness.x,y:witness.y,z:witness.z}),direction:Object.freeze({x:travel.x/travel.length(),y:travel.y/travel.length(),z:travel.z/travel.length()}),pose})
}

// One authored pose clock and world-space sweep for tool work and melee.
// Hosts retain admission, movement, target registry and contact consequences.
export function toolActionPhase(now,start,duration){
  if(![now,start,duration].every(finite)||duration<=0)throw new TypeError('Invalid tool action clock')
  return clamp((now-start)/duration,0,1)
}
export function beginToolActionTrack(pose,{window,radius},start,origin,yaw){
  let previous=pose.toolPose(0,origin,yaw),elapsed=0,interval=null
  const sweep=beginToolSweep({window,radius},start,previous),[open,close]=window
  return Object.freeze({
    cancel(){sweep.cancel();interval=null},
    translate(offset){
      sweep.translate(offset)
      previous.base.add(new T.Vector3(offset.x,offset.y,offset.z))
      previous.tip.add(new T.Vector3(offset.x,offset.y,offset.z))
      interval=null
    },
    advance(now,phase,origin,yaw,query){
      const current=pose.toolPose(phase,origin,yaw),result=sweep.advance(now,current,query),next=now-start
      interval={previous,current,from:elapsed,to:next,result}
      previous=current;elapsed=next
      return result
    },
    // Only the last accepted sweep receipt may describe its actual clipped
    // sphere trajectory. Never construct a ray from the target intent.
    trajectory(event){
      if(!interval||!interval.result.contacts.includes(event)||!event.contactPoint||!event.direction)return null
      const {previous,current,from,to}=interval
      const lo=Math.max(open,from),hi=Math.min(close,to)
      const a=previous.base.clone().lerp(previous.tip,event.sample),b=current.base.clone().lerp(current.tip,event.sample)
      const begin=a.clone().lerp(b,(lo-from)/(to-from)),end=a.clone().lerp(b,(hi-from)/(to-from))
      const xyz=p=>Object.freeze({x:p.x,y:p.y,z:p.z})
      return Object.freeze({from:xyz(begin),to:xyz(end),radius})
    },
  })
}

// A real fixed-tick aimed action. The caller supplies the native query and
// live admission; the pose used for animation is the same pose swept here.
// A missed or blocked contact is not a material operation.
export function beginAimedToolAction(data,{origin,target,yaw,normal=null,startTick,durationTicks,
 fixedStep,contactWindow,radius=.02,contactFraction=null,maxError=.035,validate=()=>true,originAt=null,query}={}){
 if(!Number.isSafeInteger(startTick)||startTick<0||!Number.isSafeInteger(durationTicks)||durationTicks<2||
    typeof validate!=='function'||(originAt!==null&&typeof originAt!=='function')||typeof query!=='function'||!array(contactWindow,2))throw new TypeError('Invalid aimed action clock')
 const duration=durationTicks*fixedStep,point={...origin},goal={...target}
 const planned=planToolContact(data,{origin:point,target:goal,yaw,normal,duration,fixedStep,contactWindow,contactFraction,maxError})
 if(!planned.reachable)return Object.freeze({accepted:false,reason:planned.reason})
 const pose=planned.pose,window=contactWindow.map(v=>v*duration),track=beginToolActionTrack(pose,{window,radius},0,point,yaw)
 let last=startTick,phase=0,closed=false,delivered=false,endReason=null
 const stop=reason=>{closed=true;endReason=reason;track.cancel()}
 const frame=()=>Object.freeze({phase,yaw,pose})
 return Object.freeze({accepted:true,frame,cancel:()=>stop('cancelled'),get active(){return !closed},get reason(){return endReason},
  advance(tick,live){
   if(closed)return {active:false,reason:endReason}
   if(!Number.isSafeInteger(tick)||tick!==last+1||!validate(live,point,goal,tick)){stop('stale');return {active:false,reason:endReason}}
   const now=(tick-startTick)*fixedStep
   phase=toolActionPhase(tick,startTick,durationTicks)
   last=tick
   let receipt=null
   if(!delivered){
    // Admission and IK keep the accepted origin. A mounted action may
    // follow the resolved body within that admission envelope. The track
    // already retains the previous world endpoints, including KCC drift.
    const at=originAt?originAt(live):point
    if(!at||![at.x,at.y,at.z].every(finite)){stop('stale');return {active:false,reason:endReason}}
    const result=track.advance(now,phase,at,yaw,(a,b,r)=>query(a,b,r,tick))
    if(result.contacts.length||result.obstruction){
     // A first contact that is a start overlap, false witness or obstacle
     // consumes the stroke as a miss; never search past earlier geometry.
     const event=result.contacts[0]
     const trajectory=track.trajectory(event)
     if(trajectory)receipt=Object.freeze({event,trajectory,tick})
     delivered=true;track.cancel()
    }
   }
   if(phase>=1)stop('complete')
   return {active:!closed,receipt,frame:frame(),reason:endReason}
  }
 })
}
