import {Quaternion,Vector3} from 'three'

// One external manifold. Both local point and impulse use the geometric
// index. Solver contacts may have a different order and even a different
// count. Their minimum coefficient is a bound, never a shear measurement.
export function reactionPatch(part,other,m,flipped,normal){
  const at=new Vector3(),point=new Vector3()
  let normalNs=0,tangent=0,friction=Infinity,solverGap=Infinity
  let signed=Infinity,index=-1
  const spin=new Quaternion().copy(part.collider.rotation())
  const origin=part.collider.translation(),surface=other.parent()
  const floor=part.pad?new Quaternion().copy(other.rotation()):null
  const floorAt=floor?other.translation():null
  let surfaceY=0
  for(let i=0;i<m.numSolverContacts();i++){
    friction=Math.min(friction,m.solverContactFriction(i))
    solverGap=Math.min(solverGap,m.solverContactDist(i))
  }
  if(!Number.isFinite(friction)||friction<0)return null
  for(let i=0;i<m.numContacts();i++){
    const j=m.contactImpulse(i),gap=m.contactDist(i)
    if(!(j>0)||!(gap<=.002))continue
    const local=flipped?m.localContactPoint2(i):m.localContactPoint1(i)
    if(!local)continue
    if(floor){
      const opposite=flipped?m.localContactPoint1(i):m.localContactPoint2(i)
      if(!opposite)continue
      surfaceY+=j*(at.copy(opposite).applyQuaternion(floor).y+floorAt.y)
    }
    if(gap<signed){signed=gap;index=i}
    at.copy(local).applyQuaternion(spin).add(origin)
    point.addScaledVector(at,j)
    const speed=new Vector3().copy(part.body.velocityAtPoint(at))
    if(surface&&!surface.isFixed())speed.sub(surface.velocityAtPoint(at))
    tangent+=j*speed.projectOnPlane(normal).length()
    normalNs+=j
  }
  if(!normalNs)return null
  return {point:point.divideScalar(normalNs),normal:normal.clone(),normalNs,
    pad:!!part.pad,surfaceY:floor?surfaceY/normalNs:null,signed,solverGap,index,impulse:m.contactImpulse(index),
    subshape:flipped?m.subshape1():m.subshape2(),
    feature:flipped?m.contactFid1(index):m.contactFid2(index),
    handle:other.handle,friction,tangent:tangent/normalNs,fixed:!surface||surface.isFixed()}
}

// One fixed face and one geometric contact carry the load. The solver
// check is an additional veto on that manifold, never an index join.
export function soleReaction(row){
  const p=row.patch
  return !!(p?.pad&&p.fixed&&p.handle!=null&&
    row.ns>0&&p.impulse>0&&p.signed<=.002&&p.solverGap<=.002)
}

// A shoe can compress a stair edge during the fold. The motors feel
// that reaction, but only a walkable loaded face can authorize standing.
export function loadedSole(row,slope){
  return soleReaction(row)&&row.patch.normal.y>=slope
}

// One support per sole even on a seam. Use the location of the loaded
// material on the shoe, and the height of the *opposite* fixed face.
// Center minus thickness describes a flat shoe only. On a pitched heel
// it can put the floor above the seated pelvis and change the hip drive.
export function solePressure(id,reactions){
  const point=new Vector3()
  let weight=0,height=0
  for(const row of reactions){
    if(row.id!==id||!soleReaction(row))continue
    point.addScaledVector(row.patch.point,row.ns)
    height+=row.patch.surfaceY*row.ns
    weight+=row.ns
  }
  return weight?point.divideScalar(weight).setY(height/weight):null
}
