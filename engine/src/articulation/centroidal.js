import { Quaternion, Vector3 } from 'three'

const V=()=>new Vector3(),Q=()=>new Quaternion()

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
