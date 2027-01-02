import {regionTargets,facialTargets} from './body-regions.js'
import * as T from 'three'

// A small analytical pose basis. All measurements are made once on the
// fitted rest surface, before cutouts for clothing or the first-person view.
const plans=new WeakMap(), bindings=new WeakMap()
const {clamp,smoothstep}=T.MathUtils
const vec=a=>new T.Vector3().fromArray(a)
const bell=x=>Math.exp(-x*x)

// Soft markers measure the depth of the muscle envelope, not the hinge.
// Only the shaft's own vertices contribute, so the torso and the opposite
// leg cannot pull a thick limb's attachment points towards themselves.
function envelope(source,index,start,axis,front,length,radius){
  const {points,joints,weights}=source
  let weight=0,total=0
  const v=new T.Vector3()
  for(let i=0,j=0;i<source.bodyCount;i++,j+=4){
    let w=0
    for(let k=j;k<j+4;k++)if(joints[k]===index)w+=weights[k]
    if(!w)continue
    v.fromArray(points,i*3).sub(start)
    const t=v.dot(axis)/length
    if(t<.24||t>.8)continue
    const d=v.dot(front)
    if(d<=0)continue
    // A smooth window rejects the flanks of the cross-section.
    w*=bell((t-.53)/.23)*smoothstep(d/radius,.35,.9)
    total+=w*d
    weight+=w
  }
  return weight?clamp(total/weight,.56*radius,1.45*radius):radius
}

function flexor(source,side,arm,bind,positions){
  const {segments}=source.physics
  const bone=(arm?'upperarm_':'thigh_')+side
  const {target,radius}=segments[bone]
  const parent=source.rig.findIndex(([name])=>name===bone)
  const joint=source.rig.findIndex(([name])=>name===target)
  // A retargeted rig may retain the source skin's measurements while
  // lengthening bones. Read the actual sockets, including the distal one.
  const start=positions[bone],end=positions[target],axis=end.clone().sub(start).normalize()
  const length=start.distanceTo(end)
  const front=new T.Vector3(0,0,arm?1:-1)
  front.addScaledVector(axis,-front.dot(axis)).normalize()
  const surface=source.detail?.rig===source.rig?source.detail:source
  const depth=envelope(surface,parent,start,axis,front,length,radius)
  const origin=start.clone().lerp(end,.08).addScaledVector(front,.38*depth)
  const distal=segments[target]
  const insertion=end.clone().lerp(positions[distal.target],arm?.18:.14).addScaledVector(front,.24*distal.radius)
  const rest=origin.distanceTo(insertion)
  // Two attachment points in joint-local coordinates. Express the proximal
  // marker relative to the hinge in its parent's frame, the distal in the
  // rotating child. A global turn or a twist of the shoulder cancels out.
  const proximal=origin.clone().sub(end).applyQuaternion(bind[parent].clone().invert())
  const distalLocal=insertion.clone().sub(end).applyQuaternion(bind[joint].clone().invert())
  const tendon=rest*(arm?.23:.29)
  const belly=rest-tendon
  const restRadius=depth*(.36+.12*source.tissues.muscle)
  return {id:'flex_'+target,bone,target,parent,joint,start,axis,front,length,depth,arm,origin,insertion,
    proximal,distalLocal,rest,tendon,belly,restRadius}
}

// Constant volume of a fusiform belly implies radius ~ 1/sqrt(length).
// Cap shortening where a straight line would cut through the folded joint.
// This is a kinematic estimate, not a measurement of force or activation.
const tip=new T.Vector3()
export function shortening(unit,rotation){
  const distance=tip.copy(unit.distalLocal).applyQuaternion(rotation).distanceTo(unit.proximal)
  const ratio=clamp((distance-unit.tendon)/unit.belly,.56,1)
  return 1-ratio<1e-7?0:1-ratio
}

// Balance the bulge against the flanks of the same muscle. Integrate
// displacement flux through each affected triangle at half deformation.
// Re-evaluate the normals once after redistribution (a local volume solve).
function redistribute({points,indices},delta,flank){
  const patch=[]
  for(let i=0;i<indices.length;i+=3){
    for(let k=i;k<i+3;k++){
      const j=indices[k]*3
      if(flank[j]||flank[j+1]||flank[j+2]){patch.push(i);break}
    }
  }
  const a=new T.Vector3(),b=new T.Vector3(),n=new T.Vector3(),v=new T.Vector3()
  const midpoint=(p,j)=>p.fromArray(points,j).addScaledVector(v.fromArray(delta,j),.5)
  const dot=(d,j)=>n.x*d[j]+n.y*d[j+1]+n.z*d[j+2]
  for(let step=0;step<2;step++){
    let flux=0,capacity=0
    for(const i of patch){
      const x=3*indices[i],y=3*indices[i+1],z=3*indices[i+2]
      midpoint(a,x)
      midpoint(b,y).sub(a)
      midpoint(n,z).sub(a).cross(b)
      flux+=dot(delta,x)+dot(delta,y)+dot(delta,z)
      capacity+=dot(flank,x)+dot(flank,y)+dot(flank,z)
    }
    if(Math.abs(capacity)<1e-10)break
    const correction=clamp(flux/capacity,-.38,.38)
    for(let i=0;i<delta.length;i++)delta[i]-=flank[i]*correction
  }
}

function field(source,unit){
  const {points,joints,weights,tissues}=source
  const {start,axis,front,length,parent,arm,depth}=unit
  const v=new T.Vector3(),radial=new T.Vector3()
  const delta=new Float32Array(points.length)
  const flank=new Float32Array(points.length)
  const gain=depth*(arm?.29:.22)*(.28+.72*tissues.muscle)*(1-.27*tissues.soft)
  for(let i=0,j=0;i<source.bodyCount;i++,j+=4){
    let w=0
    for(let k=j;k<j+4;k++)if(joints[k]===parent)w+=weights[k]
    if(!w)continue
    v.fromArray(points,3*i).sub(start)
    const t=v.dot(axis)/length
    if(t<=.06||t>=.97)continue
    radial.copy(v).addScaledVector(axis,-t*length).normalize()
    const side=radial.dot(front)
    const medial=arm?1:smoothstep(points[3*i]*Math.sign(start.x),0,.48*depth)
    const mask=w*medial*smoothstep(t,.06,.32)*(1-smoothstep(t,.77,.97))
    // Raise the contracting belly, pull its distal edge proximally and
    // flatten the stretched antagonist. Taper to zero before the tendon.
    const belly=bell((t-(arm?.49:.53))/.24)
    const facing=smoothstep(side,-.26,.94)
    const expansion=facing*(belly-.38*bell((t-.81)/.12))-.24*belly*smoothstep(-side,.08,.94)
    v.copy(radial).multiplyScalar(gain*mask*(1-.6*facing)).toArray(flank,3*i)
    radial.multiplyScalar(expansion).addScaledVector(axis,-.28*belly*facing)
      .multiplyScalar(gain*mask).toArray(delta,3*i)
  }
  redistribute(source,delta,flank)
  return delta
}

function plan(source){
  const result=plans.get(source)
  if(result)return result
  const bind=[],positions={}
  for(const [name,parent,point,rotation] of source.rig){
    const origin=positions[name]=vec(point)
    if(parent>=0)origin.applyQuaternion(bind[parent]).add(positions[source.rig[parent][0]])
    const q=new T.Quaternion().fromArray(rotation).normalize()
    if(parent>=0)q.premultiply(bind[parent])
    bind.push(q)
  }
  const units=[]
  const {points,indices}=source
  // Difference of area-weighted normals on identical connectivity. Use the
  // same LOD for both passes so simplification never creates a normal delta.
  const sample=new T.BufferGeometry()
  const posed=new Float32Array(points.length)
  sample.setAttribute('position',new T.BufferAttribute(posed,3))
  sample.setIndex(indices)
  posed.set(points)
  sample.computeVertexNormals()
  const normals=sample.attributes.normal.array.slice()
  for(const arm of [true,false])for(const side of ['l','r']){
    const u=flexor(source,side,arm,bind,positions)
    u.delta=field(source,u)
    units.push(u)
  }
  const regions=regionTargets(source)
  const targets=[...units,...regions,...facialTargets(source)]
  for(const u of targets){
    for(let i=0;i<points.length;i++)posed[i]=points[i]+u.delta[i]
    sample.computeVertexNormals()
    u.normal=sample.attributes.normal.array.slice()
    for(let i=0;i<points.length;i++)u.normal[i]-=normals[i]
  }
  sample.dispose()
  const profile={targets,units,regions}
  plans.set(source,profile)
  return profile
}

// Native relative targets apply before skinning, including depth/shadow
// passes. Each actor owns its coefficients, even with cached geometry.
class MuscleSkin extends T.SkinnedMesh{
  syncMuscles(){
    if(!this.skeleton||!this.units)return
    for(const u of this.regions){
      const q=this.skeleton.bones[u.joint].quaternion
      const t=smoothstep(q.angleTo(u.rest),1e-6,u.range)
      this.morphTargetInfluences[this.morphTargetDictionary[u.id]]=t
    }
    for(let i=0;i<this.units.length;i++){
      const u=this.units[i]
      const strain=shortening(u,this.skeleton.bones[u.joint].quaternion)
      this.morphTargetInfluences[this.morphTargetDictionary[u.id]]=(1/Math.sqrt(1-strain)-1)/(1/Math.sqrt(.56)-1)
    }
  }
  updateMatrixWorld(force){
    this.syncMuscles()
    super.updateMatrixWorld(force)
  }
  updateWorldMatrix(parents,children){
    this.syncMuscles()
    super.updateWorldMatrix(parents,children)
  }
  copy(other,recursive){
    super.copy(other,recursive)
    this.units=other.units
    this.regions=other.regions
    return this
  }
}

export function articulatedSkin(geometry,material,source){
  if(source?.tissues&&source.physics){
    const profile=plan(source)
    const size=3*geometry.attributes.position.count
    const target=key=>profile.targets.filter(u=>size===source.points.length||!u.id.startsWith('expression_')).map(u=>{
      const attr=new T.BufferAttribute(u[key].subarray(0,size),3)
      attr.name=u.id
      return attr
    })
    geometry.morphTargetsRelative=true
    geometry.morphAttributes.position=target('delta')
    geometry.morphAttributes.normal=target('normal')
    bindings.set(geometry,profile)
  }
  const profile=bindings.get(geometry)
  if(!profile)return new T.SkinnedMesh(geometry,material)
  const mesh=new MuscleSkin(geometry,material)
  mesh.units=profile.units
  mesh.regions=profile.regions
  return mesh
}
