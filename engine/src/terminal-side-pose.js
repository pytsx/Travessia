import * as T from 'three'

const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const Q=()=>new T.Quaternion()
const clamp=x=>Math.max(0,Math.min(1,x))
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)}
const arms=/^(clavicle_|upperarm_|lowerarm_|hand_|(?:index|middle|ring|pinky|thumb)_)/

// A terminal presentation owns only visual transforms. Its host supplies the
// last live pose, existing authored crouch/folded-arm samplers, normalized
// terminal progress and actual terrain. No life/death decision, collision or
// actor transform is modified. Pool owners explicitly reset between leases.
export function createTerminalSidePose({rig,mesh,floor,sampleCrouched,sampleFoldedArms,side=1,settle=.78}={}){
  const root=rig?.root,parent=root?.parent,bones=rig?.bones
  if(!root||!parent||!bones?.pelvis||!mesh?.isSkinnedMesh||typeof floor!=='function'||typeof sampleCrouched!=='function'||typeof sampleFoldedArms!=='function'||![1,-1].includes(side)||!Number.isFinite(settle)||settle<=0||settle>1)throw new TypeError('Invalid terminal side presentation')
  const names=Object.keys(bones),scratch=V(),scaleV=V(),origin=V(),normal=V(),parentQ=Q(),localNormal=Q(),roll=Q().setFromAxisAngle(V(0,0,1),side*Math.PI*.5)
  const capture=()=>({position:root.position.clone(),rotation:root.quaternion.clone(),scale:root.scale.clone(),bones:names.map(n=>({p:bones[n].position.clone(),q:bones[n].quaternion.clone(),s:bones[n].scale.clone()}))})
  const update=()=>parent.updateMatrixWorld(true)
  function restore(pose){root.position.copy(pose.position);root.quaternion.copy(pose.rotation);root.scale.copy(pose.scale);names.forEach((n,i)=>{const b=bones[n],v=pose.bones[i];b.position.copy(v.p);b.quaternion.copy(v.q);b.scale.copy(v.s)});update()}
  const initial=capture()
  // Snapshot actual authored folded arms (including digits/clavicles) and
  // crouch lower body/spine. No synthetic bind-pose or motion asset needed.
  sampleFoldedArms()
  const folded=names.map(n=>bones[n].quaternion.clone())
  restore(initial);sampleCrouched()
  names.forEach((n,i)=>{if(arms.test(n))bones[n].quaternion.copy(folded[i])})
  const crouched=capture();crouched.rotation.normalize();for(const b of crouched.bones)b.q.normalize();restore(initial)
  const terrain=(x,z)=>{const y=floor(x,z);if(!Number.isFinite(y))throw new RangeError('Nonfinite terminal terrain');return y}
  const count=mesh.geometry.getAttribute('position').count
  const clearance=()=>{mesh.skeleton.update();let gap=Infinity;for(let i=0;i<count;i++){mesh.getVertexPosition(i,scratch).applyMatrix4(mesh.matrixWorld);gap=Math.min(gap,scratch.y-terrain(scratch.x,scratch.z))}return gap}
  let start=null,target=null,settledPose=null,settledParent=null,settledGap=0
  function begin(){
    update();start=capture();const startPelvis=parent.worldToLocal(bones.pelvis.getWorldPosition(V()))
    restore(crouched);parent.getWorldPosition(origin);parent.getWorldQuaternion(parentQ)
    root.getWorldScale(scaleV);if(!(scaleV.x>0)||Math.max(Math.abs(scaleV.x-scaleV.y),Math.abs(scaleV.x-scaleV.z))>1e-4)throw new RangeError('Terminal pose requires uniform scale')
    const e=.12*scaleV.x
    normal.set(terrain(origin.x-e,origin.z)-terrain(origin.x+e,origin.z),2*e,terrain(origin.x,origin.z-e)-terrain(origin.x,origin.z+e)).normalize()
    localNormal.copy(parentQ).invert().multiply(Q().setFromUnitVectors(V(0,1,0),normal)).multiply(parentQ)
    root.quaternion.copy(localNormal).multiply(crouched.rotation).multiply(roll).normalize();update()
    const pelvis=parent.worldToLocal(bones.pelvis.getWorldPosition(V()))
    // Remain beside the actual preceding hip, rather than sliding the entity
    // when its crouched upright coordinates become a side-rest pose.
    root.position.x+=startPelvis.x-pelvis.x;root.position.z+=startPelvis.z-pelvis.z
    update();target=capture();restore(start)
  }
  function translateWorldY(value){
    if(!value)return
    const a=parent.worldToLocal(root.getWorldPosition(V())),b=parent.worldToLocal(root.getWorldPosition(V()).add(V(0,value,0)))
    root.position.add(b.sub(a));update()
  }
  function apply(progress){
    if(!Number.isFinite(progress))throw new RangeError('Invalid terminal progress')
    if(!start)begin()
    const weight=smooth(clamp(progress)/settle)
    if(weight===0){restore(start);return {progress:clamp(progress),weight,clearance:clearance(),settled:false}}
    update();if(weight===1&&settledPose&&parent.matrixWorld.equals(settledParent)){restore(settledPose);return {progress:clamp(progress),weight,clearance:settledGap,settled:true}}
    root.position.copy(start.position).lerp(target.position,weight);root.quaternion.copy(start.rotation).slerp(target.rotation,weight);root.scale.copy(start.scale)
    names.forEach((n,i)=>{const b=bones[n],a=start.bones[i],z=target.bones[i];b.position.copy(a.p).lerp(z.p,weight);b.quaternion.copy(a.q).slerp(z.q,weight);if(weight>0)b.quaternion.normalize();b.scale.copy(a.s).lerp(z.s,weight)})
    update();let gap=clearance()
    // Preserve first live frame exactly. During collapse, avoid terrain
    // penetration; positive clearance settles progressively and is eliminated
    // at the terminal pose. Actual skinned vertices are the contact oracle.
    if(weight>0){const desired=.002*root.getWorldScale(scaleV).x,delta=desired-gap,shift=delta>0?delta:delta*weight;translateWorldY(shift);gap+=shift}
    // Vertical world translation leaves every sampled X/Z unchanged, so the
    // exact clearance changes by that same delta (no second skin traversal).
    if(weight===1){settledPose=capture();settledParent=parent.matrixWorld.clone();settledGap=gap}
    return {progress:clamp(progress),weight,clearance:gap,settled:weight===1}
  }
  const reset=()=>{start=target=settledPose=settledParent=null;settledGap=0}
  return {apply,reset,dispose:reset}
}
