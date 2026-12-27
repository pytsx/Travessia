import { Vector3, Quaternion } from 'three'
import { limbSolver } from '../locomotion.js'
import { clamp } from '../physics.js'
import { validateBody } from './recipe.js'

const V=()=>new Vector3(), Q=()=>new Quaternion()
const pos=b=>V().setFromMatrixPosition(b.matrixWorld)
const up=new Vector3(0,1,0)
const xz=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const dot=(a,b)=>a.x*b.x+a.z*b.z
const cross=(a,b)=>a.x*b.z-a.z*b.x
const from=a=>V().fromArray(a)

export function segmentFrame(rig,s) {
  const bone=rig.bones[s.from], a=pos(bone)
  const b=s.to?pos(rig.bones[s.to]):from(s.end).applyMatrix4(bone.matrixWorld)
  const center=a.clone().lerp(b,.5)
  return {a,b,center,bone}
}

// Small convex base (<= 8 pads). Find barycentric loads at the projected
// center, or the closest attainable center of pressure on its boundary.
// Average equivalent triangles to avoid privileging a diagonal on four feet.
export function supportBase(center, pads) {
  const n=pads.length, weights=new Array(n).fill(0)
  let best=Infinity, solutions=0
  function consider(p,i,u,j,v,k,w) {
    const d=xz(center,p)
    if (d > best+1e-6) return
    if (d < best-1e-6) { weights.fill(0); solutions=0; best=d }
    weights[i]+=u
    if(v)weights[j]+=v
    if(w)weights[k]+=w
    solutions++
  }
  for(let i=0;i<n;i++) {
    const a=pads[i].point, d=V().subVectors(center,a)
    consider(a,i,1)
    for(let j=i+1;j<n;j++) {
      const e=V().subVectors(pads[j].point,a)
      const t=clamp(dot(e,d)/Math.max(1e-12,dot(e,e)),0,1)
      consider(a.clone().addScaledVector(e,t),i,1-t,j,t)
      for(let k=j+1;k<n;k++) {
        const f=V().subVectors(pads[k].point,a), det=cross(e,f)
        if (Math.abs(det)<1e-9) continue
        const u=cross(d,f)/det, w=cross(e,d)/det
        if (u>=0 && w>=0 && u+w<=1) consider(center,i,1-u-w,j,u,k,w)
      }
    }
  }
  const pressure=V()
  let radius=0
  pads.forEach((p,i)=>{
    weights[i]/=solutions
    pressure.addScaledVector(p.point,weights[i])
    radius+=weights[i]*p.radius
  })
  return {pressure,weights,margin:n?radius-best:null}
}

export function createBodySupport({rig,recipe,surfaces,contacts}) {
  const r=validateBody(structuredClone(recipe),rig)
  if (!surfaces?.sample) throw TypeError('Missing native surfaces')
  const root=rig.bones[r.root], trunk=rig.bones[r.trunk], solve=limbSolver()
  const pads=r.supports.map(s=>{
    const [a,b,c]=s.bones.map(id=>rig.bones[id])
    return {...s,a,b,c,id:c.name,local:from(s.point),up:from(s.normal),forward:from(s.pole),anchor:null}
  })
  const mass=r.segments.reduce((n,s)=>n+s.mass,0)
  const actorRotation=Q(), shift=V()
  let fresh=true, last=null
  const freeTips=new Set()
  function measure(detail=false,includeSockets=false) {
    const center=V(), volumes=[]
    for(const s of r.segments) {
      const f=segmentFrame(rig,s)
      if(s.com)f.center.add(from(s.com).applyQuaternion(actorRotation))
      center.addScaledVector(f.center,s.mass/mass)
      if(detail)volumes.push({id:s.id,a:f.a,b:f.b,radius:s.radius})
    }
    const sockets=includeSockets?Object.fromEntries(r.sockets.map(s=>[s.id,from(s.point).applyMatrix4(rig.bones[s.bone].matrixWorld)])):null
    return {center,volumes,sockets}
  }
  function reset() {
    for(const p of pads) {p.anchor=null;p.flexion=undefined}
    shift.setScalar(0)
    fresh=true
    contacts?.reset()
  }
  function probe(p,load,scale) {
    const tip=pos(p.c), sample=p.local.clone().applyMatrix4(p.c.matrixWorld)
    const range=p.reach*scale
    if (load<.15) p.anchor=null
    const point=sample.clone()
    if (p.anchor) {
      const frame=surfaces.frame(p.handle)
      if (frame) {
        const locked=p.anchor.clone().applyQuaternion(frame.rotation).add(frame.position)
        if (xz(locked,sample)<range*.55 && Math.abs(locked.y-sample.y)<range) point.copy(locked)
        else p.anchor=null
      } else p.anchor=null
    }
    const hit=surfaces.sample(point,range)
    if (!hit || hit.normal.y<.64) {p.anchor=null;return null}
    const normal=V().copy(hit.normal), q=p.c.getWorldQuaternion(Q())
    const rotate=Q().setFromUnitVectors(p.up.clone().applyQuaternion(q),normal)
    const orientation=q.premultiply(rotate)
    const contact=V().copy(hit.point)
    if (load>=.15 && (!p.anchor || p.handle!==hit.handle)) {
      p.handle=hit.handle
      p.anchor=contact.clone().sub(hit.position).applyQuaternion(Q().copy(hit.rotation).invert())
    }
    const radius=p.radius*scale
    // Sample edges too. A ledge may support only one part of the patch.
    const right=V().set(1,0,0).applyQuaternion(actorRotation).projectOnPlane(normal).normalize()
    const along=V().crossVectors(right,normal)
    let rise=0
    for (const dir of [right,along]) for(const sign of [-1,1]) {
      const edge=contact.clone().addScaledVector(dir,sign*radius)
      const h=surfaces.sample(edge,range)
      if (h && h.normal.y>=.64) rise=Math.max(rise,-h.gap)
    }
    contact.y+=rise+.001
    const target=contact.clone().sub(sample.sub(tip).applyQuaternion(rotate))
    if (load<.15 && target.y<=tip.y) return null
    return {p,point:contact,normal,radius,target,orientation,handle:hit.handle,load}
  }
  function report(active,detail) {
    const {center,volumes,sockets}=measure(detail,true)
    const rows=active.map(({p,point,normal,target,handle,radius,load})=>{
      const a=pos(p.a), b=pos(p.b), c=pos(p.c)
      const sole=p.local.clone().applyMatrix4(p.c.matrixWorld)
      const axis=V().subVectors(c,a).normalize()
      const front=p.forward.clone().applyQuaternion(actorRotation).projectOnPlane(axis)
      const plane=b.clone().sub(a).projectOnPlane(axis).angleTo(front)
      const bend=b.clone().sub(a).angleTo(c.clone().sub(b))
      const signed=surfaces.clearance(handle,sole.clone().addScaledVector(normal,radius),radius,.5,normal)
      const error=target.distanceTo(c)
      return {id:p.id,handle,point,normal,sole,radius,plane,bend,signed,error,
        planted:load>=.15 && error<.008 && signed!=null && Math.abs(signed)<.012,weight:0}
    })
    const planted=rows.filter(p=>p.planted)
    const base=supportBase(center,planted)
    planted.forEach((p,i)=>p.weight=base.weights[i])
    const mode=!planted.length?'unsupported':base.margin<-.005?'unbalanced':'supported'
    return {center,volumes:detail?volumes:[],sockets,contacts:rows,base,mode,mass,shift:shift.clone()}
  }
  function sample({loads={},grounded=true,locked=false,dt=1/60,distance=0,inspect=false}={}) {
    if (!Number.isFinite(dt)||dt<=0||dt>.25||!Number.isFinite(distance)||distance<0) throw RangeError('Invalid body sample')
    if (locked || !grounded) {reset();return last=null}
    rig.root.updateWorldMatrix(true,true)
    rig.root.getWorldQuaternion(actorRotation)
    const scale=rig.root.getWorldScale(V()).y
    const active=[]
    freeTips.clear()
    for(const source of pads) {
      const p=inspect?{...source,anchor:null}:source
      const load=loads[p.id]??1
      if (!Number.isFinite(load)||load<0||load>1) throw RangeError('Invalid support load')
      const hit=probe(p,load,scale)
      if(load<.15 && !hit)freeTips.add(p.id)
      if(hit)active.push(hit)
    }
    const detail=distance<=r.lod.near
    if(inspect) return report(active,true)
    const bearing=active.filter(a=>a.load>=.15)
    const resolve=()=>contacts?.resolve({maxChange:Math.min(.45,dt*24),freeTips})
    if (!bearing.length) {
      fresh=true
      shift.setScalar(0)
      const self=resolve()
      return last={...report(active,detail),self}
    }
    const {center}=measure()
    const base=supportBase(center,bearing)
    const lateral=base.pressure.clone().sub(center).setY(0).clampLength(0,.105*scale)
    const k=fresh?1:1-Math.exp(-dt*15)
    shift.x+=(lateral.x*.8-shift.x)*k
    shift.z+=(lateral.z*.8-shift.z)*k
    // Share the correction with the trunk. Re-read hip/shoulder mounts
    // before intersecting every feasible vertical interval.
    if(lateral.lengthSq()>1e-10) {
      const axis=V().crossVectors(up,V().copy(shift).setY(0)).normalize()
      const parent=trunk.parent.getWorldQuaternion(Q())
      const tilt=Q().setFromAxisAngle(axis,Math.hypot(shift.x,shift.z)*.85/scale)
      trunk.quaternion.premultiply(parent.clone().invert().multiply(tilt).multiply(parent))
      trunk.updateWorldMatrix(true,true)
    }
    let lo=-.32*scale, hi=.25*scale
    for(const {p,target} of bearing) {
      const a=pos(p.a),b=pos(p.b),u=a.distanceTo(b),v=b.distanceTo(pos(p.c))
      const d2=(a.x+shift.x-target.x)**2+(a.z+shift.z-target.z)**2
      const height=angle=>Math.sqrt(Math.max(0,u*u+v*v+2*u*v*Math.cos(angle)-d2))
      lo=Math.max(lo,target.y-a.y+height(p.maxBend))
      hi=Math.min(hi,target.y-a.y+height(p.minBend))
    }
    // Incompatible intervals are a failed contact. Do not stretch a bone
    // or move the KCC to make it look reachable.
    if (lo>hi) {reset();const self=resolve();return last={...report(active,detail),self,mode:'unreachable'}}
    shift.y=clamp(shift.y*(1-k),lo,hi)
    fresh=false
    root.position.copy(root.parent.worldToLocal(pos(root).add(shift)))
    root.updateWorldMatrix(true,true)
    for(const {p,target,orientation} of active) {
      const front=p.forward.clone().applyQuaternion(actorRotation)
      p.flexion=undefined // exact feasible length, no second per-leg rate clamp
      solve(p.a,p.b,p.c,target.clone(),orientation,front,p,dt)
      p.a.updateWorldMatrix(true,true)
    }
    // Same bounded rate as the shared moving-quadruped contact owner.
    const self=resolve()
    rig.root.updateWorldMatrix(true,true)
    last=report(active,detail)
    last.lod=detail?'near':distance<r.lod.far?'reduced':'far'
    last.self=self
    if(last.contacts.some(c=>c.error>.008)) {
      for(const c of last.contacts) if(c.error>.008)pads.find(p=>p.id===c.id).anchor=null
      last.mode='unreachable'
    }
    if(distance>=r.lod.far)last.self=undefined
    return last
  }
  return {sample,reset,get frame(){return last}}
}
