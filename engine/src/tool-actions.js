// Generic, deterministic presentation track over the native rig. Authored
// joints and the tool mount are sampled by the same interpolation for
// visualization and contact. No damage, input, movement or game rules.
import * as T from 'three'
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
  function apply(rig,phase){
    const sample=frame(phase),blend=weight(phase)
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
  return Object.freeze({window:Object.freeze([start,end]),weight,apply,toolPose,mountedPose})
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
