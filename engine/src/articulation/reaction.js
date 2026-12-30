import {Quaternion,Vector3} from 'three'

// One external manifold. Both local point and impulse use the geometric
// index. Solver contacts may have a different order and even a different
// count. Their minimum coefficient is a bound, never a shear measurement.
export function reactionPatch(part,other,m,flipped,normal){
  const at=new Vector3(),point=new Vector3()
  let normalNs=0,tangent=0,friction=Infinity
  const spin=new Quaternion().copy(part.collider.rotation())
  const origin=part.collider.translation(),surface=other.parent()
  for(let i=0;i<m.numSolverContacts();i++)
    friction=Math.min(friction,m.solverContactFriction(i))
  if(!Number.isFinite(friction)||friction<0)return null
  for(let i=0;i<m.numContacts();i++){
    const j=m.contactImpulse(i)
    if(!(j>0)||m.contactDist(i)>.002)continue
    const local=flipped?m.localContactPoint2(i):m.localContactPoint1(i)
    if(!local)continue
    at.copy(local).applyQuaternion(spin).add(origin)
    point.addScaledVector(at,j)
    const speed=new Vector3().copy(part.body.velocityAtPoint(at))
    if(surface&&!surface.isFixed())speed.sub(surface.velocityAtPoint(at))
    tangent+=j*speed.projectOnPlane(normal).length()
    normalNs+=j
  }
  if(!normalNs)return null
  return {point:point.divideScalar(normalNs),normal:normal.clone(),normalNs,
    handle:other.handle,friction,tangent:tangent/normalNs,fixed:!surface||surface.isFixed()}
}
