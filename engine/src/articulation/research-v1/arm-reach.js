// Optional lateral protection for an existing contact-transfer lease.
// Never writes to the rig or applies impulses. Only the response motor
// consumes the blended target. The capture estimate is not a foot force.
import {Quaternion,Vector3} from 'three'
import {clamp} from '../../physics.js'
import {momentum} from './centroidal.js'
// Rapier uses the signed quaternion component for each spherical motor row.
function coordinate(q,axis){
  const dot=q.x*axis.x+q.y*axis.y+q.z*axis.z
  return 2*Math.asin(clamp(q.w<0?-dot:dot,-1,1))
}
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
  // The shoulder offset can put a hand beyond a tread or over a void.
  // Confirm the landing lane independently within one palm radius. This
  // is a target only. The following step still needs a native reaction.
  const lane=surfaces.sample(target,palm.radius,palm.radius)
  if(!lane||lane.normal.y<.55)return null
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
  const hit=V(),approach=V()
  let pivotFoot,held=0,lever=0,baseAtReach=null,swept=false
  function impact(impulse,point){
    // Re-sample before *each* authorized edge. A second strike in
    // flight must not inherit the speed of the original walking pose.
    approach.set(0,0,0)
    const center=V()
    let mass=0
    for(const {body} of parts){
      const m=body.mass()
      approach.addScaledVector(body.linvel(),m)
      center.addScaledVector(body.worldCom(),m)
      mass+=m
    }
    approach.setY(0).divideScalar(mass)
    hit.copy(impulse).setY(0)
    // Perpendicular moment arm about the whole-body COM. An eccentric
    // strike spins the trunk instead of sweeping the base away.
    lever=center.divideScalar(mass).sub(point).cross(vec(impulse).normalize()).length()
    plan=null
    pivotFoot=null
    held=0
    baseAtReach=null
    swept=false
    if(head)head.bearing=0
    for(const palm of arms)palm.parent.parent.share=0
  }
  let plan=null,confirm=false
  function decide(frame){
    if(!frame||!r.control||!feet.some(p=>p.normal>0)||!head||!(g>0))return 'native'
    const {center,velocity,mass}=frame
    const bottom=feet.reduce((a,p)=>Math.min(a,p.body.worldCom().y-p.radius),Infinity)
    const h=Math.max(.001,center.y-bottom)
    const {angular}=momentum(parts,center,velocity,g)
    const spin=angular.cross(up).divideScalar(mass*h)
    const sweep=vec(velocity).add(spin)
    const forward=V().crossVectors(right,up)
    if(!supported()){
      // A moving pivot may brake the incoming stride or accelerate a
      // retreat. Preserve the native response once travel has reversed.
      pivotFoot=feet.find(p=>p.normal>0)
      const arm=arms[0]?.parent
      if(arm&&lever<=parts[0].radius&&approach.dot(hit)>0&&
        Math.hypot(sweep.x,sweep.z)*horizon>arm.length+arm.parent.length)return 'sweep'
      // While braking, only redirect the shoulders if transverse travel
      // during reflex latency exceeds the width available on this sole.
      // Pure pitch stays with the established sagittal response.
      const cross=approach.clone().projectOnPlane(hit.clone().normalize())
      // Use the instantaneous free momentum immediately after the hit.
      // A later reversal from a tread reaction is not continuing a stride.
      const residual=approach.clone().addScaledVector(hit,1/mass)
      return residual.dot(hit)<0&&cross.length()*latency>pivotFoot.pad.radius*scale?'brace':'native'
    }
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
    return Math.abs(sweep.dot(right))>Math.abs(sweep.dot(forward))?'catch':'native'
  }
  function prepare(frame,stage){
    // The neck need not go entirely passive while the skull is
    // still bearing weight that a supported thorax can take instead.
    if(swept&&head){
      const load=stage==='settle'&&head.parent.normal?Math.min(1,head.normal/(head.body.mass()*g)):0
      head.bearing=(head.bearing??0)+(load-(head.bearing??0))*rate
    }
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
    // A plan can outlive reflex latency while the ground is still
    // out of reach. A second loaded foot changes the pivot before
    // recruitment. Do not launch a sweep computed on the old base.
    if(pivotFoot&&(held<latency||plan==='sweep'&&baseAtReach===null)){
      if(!pivotFoot.normal||feet.some(f=>f!==pivotFoot&&f.normal)){
        plan='native'
        return
      }
      held+=dt
      if(held<latency)return
    }
    for(const palm of arms){
      const elbow=palm.parent,arm=elbow.parent
      if(palm.normal||elbow.normal){
        arm.share=0
        continue
      }
      const seek=reach(arm,palm,head,surfaces,g,basis,rise)
      if(seek)arm.seek=seek
      const target=!seek?0:plan==='roll'?seek.urgency:clamp(1-seek.time/horizon,0,1)
      // If the body is still travelling into the blow the nominal
      // reach points away from the fall. Recruit over the available
      // muscle rise time and reserve the sensor latency for contact.
      const gain=plan==='brace'?Math.min(1,target*horizon/rise):target
      arm.share=(arm.share??0)*(1-rate)+rate*gain
      if(arm.share>0&&baseAtReach===null){
        baseAtReach=feet.filter(f=>f.normal>0).length
        swept=plan==='sweep'
      }
    }
  }
  return {impact,prepare,
    get singleSupportReach(){return baseAtReach===1},
    get plan(){return plan},
    get active(){return !!plan&&plan!=='native'&&arms.some(p=>p.parent.parent.share>0)}
  }
}

export function shoulderIntent(p,m,aim){
  const desired=coordinate(p.seek.rotation,m.axis)
  return {aim:aim+p.share*(clamp(desired,m.min,m.max)-aim),
    angle:coordinate(rotation(p.parent).invert().multiply(rotation(p)),m.axis)}
}
