// Optional lateral protection for an existing contact-transfer lease.
// Never writes to the rig or applies impulses. Only the response motor
// consumes the blended target. The capture estimate is not a foot force.
import {Quaternion,Vector3} from 'three'
import {clamp} from '../physics.js'
import {momentum} from './centroidal.js'
import {coordinate} from './recruitment.js'
const V=()=>new Vector3(),Q=()=>new Quaternion()
const vec=p=>V().copy(p)
const rotation=p=>Q().copy(p.body.rotation())
const pivot=p=>p.local.clone().applyQuaternion(rotation(p)).add(p.body.translation())

// The lean of a falling body and the predicted surface under its head
// determine the direction of a protective reach, not the attack label.
export function reach(arm,palm,head,surfaces,g,basis,latency){
  const x=vec(head.body.worldCom()),v=vec(head.body.linvel())
  const horizon=arm.length+arm.parent.length+arm.parent.parent.length+palm.parent.length
  const floor=surfaces.sample(x,Math.min(10,2*horizon),head.radius)
  if(!floor)return null
  const n=vec(floor.normal),gap=Math.max(0,(floor.gap-head.radius)*n.y)
  const vn=v.dot(n),gravity=g*n.y
  const t=(vn+Math.sqrt(vn*vn+2*gravity*gap))/gravity
  const target=vec(x).addScaledVector(v,t)
  target.y-=.5*g*t*t
  const surface=surfaces.sample(target,horizon,horizon)
  if(!surface)return null
  // Use the shoulder's own lane. Do not aim both palms at a single point.
  const shoulder=pivot(arm),side=shoulder.clone().sub(arm.parent.body.worldCom())
  target.y=surface.point.y
  target.add(side.projectOnPlane(vec(surface.normal)))
  const from=palm.center.clone().sub(arm.a).applyQuaternion(basis.clone().invert()).normalize()
  const to=target.sub(shoulder).applyQuaternion(rotation(arm.parent).invert()).normalize()
  const rot=Q().setFromUnitVectors(from,to)
  return {rotation:rot,time:t,urgency:clamp(latency/Math.max(t,latency),0,1)}
}


// A single decision on loss of balance. A reaction that is already
// outside the pad has less time for arm placement. Require sustained
// contact before committing to this deferred response.
export function armReach(r,parts,basis,dt,g,surfaces,scale){
  const feet=parts.filter(p=>p.pad)
  const arms=parts.filter(p=>p.role==='palm')
  const head=parts.find(p=>p.role==='head')
  const up=V().set(0,1,0)
  const right=V().crossVectors(up,V().fromArray(r.protection.direction).applyQuaternion(basis))
  const {rise,latency}=r.protection
  const horizon=latency+rise,rate=-Math.expm1(-dt/latency)
  const supported=()=>feet.length>=2&&feet.every(p=>p.normal>0)
  let plan=null,confirm=false
  function decide(frame){
    if(!frame||!supported()||!head||!(g>0))return 'native'
    const {center,velocity,mass}=frame
    const bottom=feet.reduce((a,p)=>Math.min(a,p.body.worldCom().y-p.radius),Infinity)
    const h=Math.max(.001,center.y-bottom)
    const {angular}=momentum(parts,center,velocity,g)
    const spin=angular.cross(up).divideScalar(mass*h)
    const sweep=vec(velocity).add(spin)
    const capture=sweep.clone().multiplyScalar(Math.sqrt(h/g)).add(center).dot(right)
    let lo=Infinity,hi=-Infinity
    for(const p of feet){
      const x=vec(p.body.worldCom()).dot(right)
      lo=Math.min(lo,x)
      hi=Math.max(hi,x)
    }
    const d=Math.max(lo-capture,capture-hi)
    if(d<=0)return 'native'
    const radius=Math.max(...feet.map(p=>p.pad.radius))*scale
    if(d<radius)return 'roll'
    // Past the pad there is no roll left. Preserve the ordinary brace
    // when the body is pitching faster than it is moving sideways.
    const forward=V().crossVectors(right,up)
    return Math.abs(sweep.dot(right))>Math.abs(sweep.dot(forward))?'catch':'native'
  }
  function prepare(frame,stage){
    if(stage!=='protect'){
      if(plan!==null)for(const palm of arms)palm.parent.parent.share=0
      plan=null
      return
    }
    if(plan===null){
      plan=decide(frame)
      confirm=plan==='catch'
    }else if(confirm){
      confirm=false
      if(!supported())plan='native'
    }
    if(plan==='native'||confirm)return
    for(const palm of arms){
      const elbow=palm.parent,arm=elbow.parent
      if(palm.normal||elbow.normal){
        arm.share=0
        continue
      }
      const seek=reach(arm,palm,head,surfaces,g,basis,rise)
      if(seek)arm.seek=seek
      const target=!seek?0:plan==='roll'?seek.urgency:clamp(1-seek.time/horizon,0,1)
      arm.share=(arm.share??0)*(1-rate)+rate*target
    }
  }
  return {prepare,get plan(){return plan}}
}

export function shoulderIntent(p,m,aim){
  const desired=coordinate(p.seek.rotation,m.axis)
  return {aim:aim+p.share*(clamp(desired,m.min,m.max)-aim),
    angle:coordinate(rotation(p.parent).invert().multiply(rotation(p)),m.axis)}
}
