import { Vector3 } from 'three'

// Rapier has two different arrays. Impulses belong to geometric points,
// friction and world positions to solver points. Never zip their indices.
// One witness per fixed manifold, even at a multi-point edge of a shoe.
export function supportLoad(manifold,normal,other,id,pad,minY){
  if(other.isSensor()||normal.y<minY)return null
  const parent=other.parent()
  if(parent&&!parent.isFixed())return null
  let ns=0
  for(let i=0;i<manifold.numContacts();i++){
    if(manifold.contactDist(i)<=.002)ns+=Math.max(0,manifold.contactImpulse(i))*normal.y
  }
  if(!(ns>0&&Number.isFinite(ns)))return null
  const point=new Vector3()
  let count=0,friction=Infinity
  for(let i=0;i<manifold.numSolverContacts();i++){
    if(!(manifold.solverContactDist(i)<=.002))continue
    point.add(manifold.solverContactPoint(i))
    friction=Math.min(friction,manifold.solverContactFriction(i))
    count++
  }
  if(!count||!Number.isFinite(friction)||friction<0)return null
  return {id,pad,ns,friction,point:point.divideScalar(count),normal:normal.clone()}
}

// A high-resolution triangle fan does not give a limb extra votes.
// Average by measured *vertical* impulse, not by the number of points.
export function loadedPatches(loads){
  const byId=new Map()
  for(const l of loads){
    let patch=byId.get(l.id)
    if(!patch){
      patch={id:l.id,pad:l.pad,ns:0,friction:l.friction,normal:new Vector3(),point:new Vector3()}
      byId.set(l.id,patch)
    }
    patch.ns+=l.ns
    patch.point.addScaledVector(l.point,l.ns)
    patch.normal.addScaledVector(l.normal,l.ns)
    patch.friction=Math.min(patch.friction,l.friction)
  }
  for(const p of byId.values()){
    p.normal.normalize()
    p.point.divideScalar(p.ns)
  }
  return byId
}
