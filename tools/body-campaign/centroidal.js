import { Quaternion, Vector3 } from 'three'

const V=()=>new Vector3(),Q=()=>new Quaternion()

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
