import { Quaternion, Vector3 } from 'three'
import { clamp } from '../physics.js'

const V=()=>new Vector3(),Q=()=>new Quaternion()
const up=V().set(0,1,0)

// Rapier 0.19.3: point, separation and normal impulse use the *same*
// geometric index. Solver points have an independent order. A mixed
// manifold gets the lowest reported coefficient, never a shear reading.
export function loadedPatch(out,p,m,flipped,normal,dt){
  let mu=Infinity
  for(let i=0;i<m.numSolverContacts();i++)mu=Math.min(mu,m.solverContactFriction(i))
  if(!Number.isFinite(mu))return
  for(let i=0;i<m.numContacts();i++){
    const signed=m.contactDist(i),ns=m.contactImpulse(i)
    if(!(ns>0)||signed>.002)continue
    const local=flipped?m.localContactPoint2(i):m.localContactPoint1(i)
    if(!local)continue
    const point=V().copy(local).applyQuaternion(Q().copy(p.collider.rotation())).add(p.collider.translation())
    const slip=V().copy(p.body.velocityAtPoint(point)).projectOnPlane(normal).length()
    out.push({id:p.s.id,role:p.role,point,normal:normal.clone(),ns,signed,normalN:ns/dt,mu,slip})
  }
}

// About the moving whole-body COM. Principal quantities are read from
// the instantiated bodies, not inferred from the skin/capsule lengths.
export function momentum(parts,center,velocity,gravity){
  const angular=V(),linear=V()
  let kinetic=0,potential=0
  for(const {body} of parts){
    const mass=body.mass(),r=V().copy(body.worldCom()),v=V().copy(body.linvel())
    const q=Q().copy(body.rotation()).multiply(Q().copy(body.principalInertiaLocalFrame()))
    const omega=V().copy(body.angvel())
    const spin=omega.clone().applyQuaternion(q.clone().invert()).multiply(body.principalInertia()).applyQuaternion(q)
    potential+=mass*gravity*r.y
    kinetic+=(mass*v.lengthSq()+omega.dot(spin))*.5
    linear.addScaledVector(v,mass)
    angular.add(spin).addScaledVector(r.sub(center).cross(v.sub(velocity)),mass)
  }
  return {angular,linear,kinetic,potential}
}

// Project a *request* onto each loaded friction cone. Coordinates are
// world 3D, including walls, hands and patches at different elevations.
// Minimise the six residuals, scaling moments by COM height. The outputs
// are diagnostic/control targets only. No force is applied to the world.
export function supportDemand(parts,patches,center,velocity,angular,mass,gravity,height,control){
  const valid=patches.filter(p=>['sole','knee','palm','elbow'].includes(p.role))
  const pressure=V(),weight=mass*gravity
  let load=0
  for(const p of valid){
    const w=p.normalN*Math.max(0,p.normal.y)
    pressure.addScaledVector(p.point,w)
    load+=w
  }
  if(!load||!weight)return {pressure:null,load,reserve:null,delivery:0}
  pressure.divideScalar(load)
  const h=Math.max(height*.25,center.y-pressure.y),tau=Math.sqrt(h/gravity)
  const force=velocity.clone().setY(0).multiplyScalar(-mass/tau).addScaledVector(up,weight)
  const moment=angular.clone().multiplyScalar(-1/tau)
  const arms=valid.map(p=>p.point.clone().sub(center))
  const deficit=force.clone(),residual=moment.clone()
  const cross=V(),step=V(),delta=V()
  for(const p of valid)p.request=V()
  // Cyclic projected coordinates, regularised toward the measured load
  // distribution. No warm start across changes of support.
  for(let pass=0;pass<6;pass++)for(const [i,p] of valid.entries()){
    const arm=arms[i],n=p.normal
    step.copy(deficit).addScaledVector(cross.crossVectors(residual,arm),1/(h*h))
    const seed=weight*p.normalN/load
    step.addScaledVector(n,seed*.05).addScaledVector(p.request,-.05)
    step.divideScalar(1.05+arm.lengthSq()/(h*h)).add(p.request)
    const normal=clamp(step.dot(n),0,weight)
    step.projectOnPlane(n).clampLength(0,p.mu*normal).addScaledVector(n,normal)
    delta.subVectors(step,p.request)
    p.request.copy(step)
    deficit.sub(delta)
    residual.sub(cross.crossVectors(arm,delta))
  }
  // Sum lever moments before limiting each joint. Four corners of one
  // shoe or a palm plus its elbow cannot each spend a full joint budget.
  const demands=new Map()
  for(const p of valid){
    let link=parts.find(b=>b.s.id===p.id)
    while(link?.joint){
      const mount=link.local.clone().applyQuaternion(Q().copy(link.body.rotation())).add(link.body.translation())
      if(!demands.has(link))demands.set(link,V())
      demands.get(link).add(cross.subVectors(p.point,mount).cross(p.request))
      link=link.parent
    }
  }
  let scale=1
  for(const [link,t] of demands){
    const q=Q().copy(link.parent.body.rotation()).invert()
    const local=t.applyQuaternion(q)
    const demand=link.axes?3*Math.max(Math.abs(local.x),Math.abs(local.y),Math.abs(local.z)):Math.abs(local.dot(link.axis))
    if(demand>0)scale=Math.min(scale,control*link.s.joint.torque/demand)
  }
  for(const p of valid)p.request.multiplyScalar(scale)
  deficit.lerp(force,1-scale)
  residual.lerp(moment,1-scale)
  const delivery=clamp(1-Math.hypot(deficit.length(),residual.length()/h)/weight,0,1)
  // Local capture time for each plane. Report the best directional
  // reach under the requested wrench, not an exact viability certificate.
  const capture=center.clone().addScaledVector(velocity,tau)
  const drift=capture.clone().sub(pressure).setY(0)
  let reserve=-Infinity
  for(const p of valid){
    if(!p.request.lengthSq()||p.normal.y<=0)continue
    const localHeight=Math.max(0,p.normal.dot(cross.subVectors(center,p.point)))
    const t=Math.sqrt(localHeight/(gravity*p.normal.y))
    const error=delta.copy(center).addScaledVector(velocity,t).sub(p.point).projectOnPlane(p.normal)
    reserve=Math.max(reserve,-error.dot(step.copy(drift).projectOnPlane(p.normal).normalize()))
  }
  return {pressure,load,reserve:Number.isFinite(reserve)?reserve:null,delivery,scale,deficit,residual,capture,tau}
}

export function readBalance(parts,patches,center,velocity,mass,gravity,height,control){
  const energy=momentum(parts,center,velocity,gravity)
  const support=supportDemand(parts,patches,center,velocity,energy.angular,mass,gravity,height,control)
  return {...energy,...support,patches}
}
