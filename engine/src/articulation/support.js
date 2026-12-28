import { strideContacts } from './stride-contacts.js'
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
  if(s.ballCenter){
    center.fromArray(s.ballCenter.point).applyMatrix4(rig.bones[s.ballCenter.bone].matrixWorld)
    b.copy(center).multiplyScalar(2).sub(a)
  }
  return {a,b,center,bone}
}

// Small convex base (<= 8 pads). Find barycentric loads at the projected
// center, or the closest attainable center of pressure on its boundary.
// Average equivalent triangles to avoid privileging a diagonal on four feet.
export function supportBase(center, pads) {
  const n=pads.length, weights=new Array(n).fill(0),d=V(),e=V(),f=V(),closest=V()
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
    const a=pads[i].point
    d.subVectors(center,a)
    consider(a,i,1)
    for(let j=i+1;j<n;j++) {
      e.subVectors(pads[j].point,a)
      const t=clamp(dot(e,d)/Math.max(1e-12,dot(e,e)),0,1)
      consider(closest.copy(a).addScaledVector(e,t),i,1-t,j,t)
      for(let k=j+1;k<n;k++) {
        f.subVectors(pads[k].point,a)
        const det=cross(e,f)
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

export function createBodySupport({rig,recipe,surfaces,contacts,skinClearance}) {
  const r=validateBody(structuredClone(recipe),rig)
  if (!surfaces?.sample) throw TypeError('Missing native surfaces')
  const root=rig.bones[r.root], trunk=rig.bones[r.trunk], solve=limbSolver()
  const shapes=contacts?.shapes??[]
  const pads=r.supports.map(s=>{
    const [a,b,c]=s.bones.map(id=>rig.bones[id])
    const bind=rig.skeleton?.boneInverses?.[rig.skeleton.bones.indexOf(c)]
    const along=bind?from(s.pole).transformDirection(bind):from(s.pole)
    const shank=shapes.find(v=>v.from===b.name&&v.to===c.name)?.radius??s.radius
    return {...s,a,b,c,along,shank,id:c.name,local:from(s.point),up:from(s.normal),forward:from(s.pole),anchor:null}
  })
  const stride=pads.length===2?strideContacts(pads,surfaces):null
  const mass=r.segments.reduce((n,s)=>n+s.mass,0)
  const actorRotation=Q(), shift=V(),drift=V()
  let lastCenter,twist=0,drop=0
  function rotate(bone,axis,angle){
    const parent=bone.parent.getWorldQuaternion(Q())
    const delta=Q().setFromAxisAngle(axis,angle)
    bone.quaternion.premultiply(parent.clone().invert().multiply(delta).multiply(parent))
    bone.updateWorldMatrix(true,true)
  }
  let fresh=true, last=null, previousY
  const freeTips=new Set()
  const poleLimits=new Map(),releaseAxes=new Map()
  const unloaded=r.sockets.filter(s=>!pads.some(p=>p.id===s.bone)).map(s=>s.bone)
  function measure(detail=false,includeSockets=false) {
    const center=V(), volumes=[], scale=detail?rig.root.getWorldScale(V()).y:1
    for(const s of r.segments) {
      const f=segmentFrame(rig,s)
      if(s.com)f.center.add(from(s.com).applyQuaternion(actorRotation))
      center.addScaledVector(f.center,s.mass/mass)
      if(detail)volumes.push({id:s.id,a:f.a,b:f.b,radius:s.radius*scale,mass:s.mass})
    }
    const sockets=includeSockets?Object.fromEntries(r.sockets.map(s=>[s.id,from(s.point).applyMatrix4(rig.bones[s.bone].matrixWorld)])):null
    return {center,volumes,sockets}
  }
  function reset(resume=false) {
    stride?.reset(resume)
    lastCenter=undefined
    twist=drop=0
    drift.setScalar(0)
    previousY=resume?pos(root).y:undefined
    for(const p of pads) {p.anchor=p.lock=null;p.flexion=undefined;p.lastTip=undefined;p.lastOrientation=undefined}
    shift.setScalar(0)
    fresh=!resume
    contacts?.reset()
  }
  function probe(p,load,scale,continuous) {
    const tip=pos(p.c), sample=p.local.clone().applyMatrix4(p.c.matrixWorld)
    const range=p.reach*scale
    if (load<.15) p.anchor=null
    const point=sample.clone()
    if (p.anchor) {
      const frame=surfaces.frame(p.handle)
      if (frame) {
        const locked=p.anchor.clone().applyQuaternion(frame.rotation).add(frame.position)
        if (xz(locked,sample)<range*.55 && Math.abs(locked.y-sample.y)<range){
          // A native gait already anchors its loaded foot. Fade only
          // the residual lock as it rolls off, before freeing the toe.
          const gain=continuous?load*clamp((range*.55-xz(locked,sample))/(range*.4),0,1):1
          point.lerp(locked,gain)
        }
        else p.anchor=null
      } else p.anchor=null
    }
    const hit=surfaces.sample(point,range)
    if (!hit || hit.normal.y<.64) {p.anchor=null;return null}
    const normal=V().copy(hit.normal), q=p.c.getWorldQuaternion(Q())
    // A native contact-aware sampler can provide a better patch than
    // the authored proxy (including the moving fingers and toes). Keep
    // the achieved orientation when the skin already touches this plane.
    let planeAt=skinClearance?(x,z)=>hit.point.y-
      ((x-hit.point.x)*normal.x+(z-hit.point.z)*normal.z)/normal.y:null
    const witness=skinClearance?V():null
    let skinGap=skinClearance?.(p.id,witness,planeAt)
    if(witness && Number.isFinite(skinGap)){
      // A palm or long sole may span two different triangles. Check the
      // lowest weighted vertex where this locked tip would actually land.
      witness.x+=point.x-sample.x
      witness.z+=point.z-sample.z
      const surface=surfaces.sample(witness,range)
      if(surface && surface.normal.y>=.64){
        skinGap=witness.y-surface.point.y
        const h=surface.point,n=surface.normal
        planeAt=(x,z)=>h.y-((x-h.x)*n.x+(z-h.z)*n.z)/n.y
      }
    }
    const calibrated=Number.isFinite(skinGap)&&Math.abs(skinGap)<range
    const rotate=calibrated?Q():Q().setFromUnitVectors(p.up.clone().applyQuaternion(q),normal)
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
    let rise=0,edgeHit
    for (const dir of [right,along]) for(const sign of [-1,1]) {
      const length=dir===along&&p.halfLength?p.halfLength*scale:radius
      const edge=contact.clone().addScaledVector(dir,sign*length)
      const h=surfaces.sample(edge,range)
      if (h && h.normal.y>=.64 && -h.gap>rise){
        rise=-h.gap
        if(p.halfLength)edgeHit=h
      }
    }
    contact.y+=rise+.001
    const target=contact.clone().sub(sample.sub(tip).applyQuaternion(rotate))
    if(calibrated)target.y=tip.y-skinGap+.001
    // A swing foot may be clear here but penetrate after the common
    // pelvis descent. Recheck its clearance in the fitted frame below.
    if (load<.15 && target.y<=tip.y && !continuous) return null
    if(rise<.002)edgeHit=null
    return {p,point:edgeHit?V().copy(edgeHit.point):contact,normal,radius,target,orientation,
      handle:edgeHit?.handle??hit.handle,edgeHit,load,calibrated,planeAt}
  }
  function report(active,detail) {
    const {center,volumes,sockets}=measure(detail,true)
    const rows=active.map(({p,point,normal,target,handle,radius,load,calibrated,planeAt,edgeHit})=>{
      const a=pos(p.a), b=pos(p.b), c=pos(p.c)
      const sole=p.local.clone().applyMatrix4(p.c.matrixWorld)
      const projected=skinClearance?.(p.id,calibrated?sole:undefined,planeAt)
      const surface=calibrated?surfaces.sample(sole,radius*2):null
      const skin=surface?.gap??projected
      const axis=V().subVectors(c,a).normalize()
      const front=p.forward.clone().applyQuaternion(actorRotation).projectOnPlane(axis)
      const plane=b.clone().sub(a).projectOnPlane(axis).angleTo(front)
      const bend=b.clone().sub(a).angleTo(c.clone().sub(b))
      const patch=edgeHit?V().copy(point).add(c).sub(target):sole.clone()
      const signed=surfaces.clearance(handle,patch.addScaledVector(normal,radius),radius,.5,normal)
      const error=target.distanceTo(c)
      return {id:p.id,handle,point,normal,sole,radius,plane,bend,signed,error,skin,target,
        planted:load>=.15 && (skin===undefined||Math.abs(skin)<.012) && error<.008 && signed!=null && Math.abs(signed)<.012,weight:0}
    })
    const planted=rows.filter(p=>p.planted)
    const base=supportBase(center,planted)
    planted.forEach((p,i)=>p.weight=base.weights[i])
    const mode=!planted.length?'unsupported':base.margin<-.005?'unbalanced':'supported'
    return {center,volumes:detail?volumes:[],sockets,contacts:rows,base,mode,mass,shift:shift.clone()}
  }
  function catchBalance(input){
    if(!last||!r.protection)return
    return stride?.catchBalance({...input,recipe:r,frame:last,rotation:actorRotation,scale:rig.root.getWorldScale(V()).y})
  }
  function sample({loads={},grounded=true,locked=false,dt=1/60,distance=0,inspect=false,continuous=false,travel=null,yields}={}) {
    if (!Number.isFinite(dt)||dt<=0||dt>.25||!Number.isFinite(distance)||distance<0) throw RangeError('Invalid body sample')
    if (locked || !grounded) {reset();return last=null}
    rig.root.updateWorldMatrix(true,true)
    rig.root.getWorldQuaternion(actorRotation)
    if(yields?.length&&!inspect){
      // Repeated small hits share one angular envelope at each mount.
      const response=new Map()
      for(const y of yields)if(y.age>0){
        const entry=response.get(y.bone)??{vector:V(),cap:y.cap}
        entry.vector.addScaledVector(y.axis,y.rate*y.age*Math.exp(-y.frequency*y.age))
        response.set(y.bone,entry)
      }
      for(const [bone,{vector,cap}] of response){
        const angle=Math.min(cap,vector.length())
        if(angle)rotate(bone,vector.normalize(),angle)
      }
    }
    const scale=rig.root.getWorldScale(V()).y
    const planned=travel&&stride&&!inspect?stride.plan({...travel,drift,origin:rig.root.parent.getWorldPosition(V())},actorRotation,scale,dt):null
    const active=planned??[]
    freeTips.clear()
    if(planned){
      for(const h of active)if(!h.load)freeTips.add(h.p.id)
    }else for(const source of pads) {
      const p=inspect?{...source,anchor:null}:source
      const load=loads[p.id]??1
      if (!Number.isFinite(load)||load<0||load>1) throw RangeError('Invalid support load')
      const hit=probe(p,load,scale,continuous)
      if(load<.15 && (!hit||continuous))freeTips.add(p.id)
      if(hit)active.push(hit)
    }
    const detail=distance<=r.lod.near
    if(inspect) return report(active,true)
    const bearing=active.filter(a=>a.load>=.15)
    const steering=planned&&travel.coordinated
    const constrained=steering||planned&&travel.returning
    poleLimits.clear()
    releaseAxes.clear()
    if(constrained){
      // A planned swing already has its own collision corridor. Keep
      // the feet on those targets. Unconstrained hands may yield instead.
      freeTips.clear()
      if(travel.freeHands){
        const axis=V().set(0,0,1).applyQuaternion(actorRotation)
        for(const id of unloaded){
          freeTips.add(id)
          releaseAxes.set(id,axis)
        }
      }
      for(const p of pads)poleLimits.set(p.id,p.plane-Math.atan(Math.tan(p.plane)*.16))
    }
    const resolve=(preview=false)=>contacts?.resolve({maxChange:Math.min(.45,dt*24),freeTips,preview,poleLimits,releaseAxes})
    // Bound world-space presentation speed even when the capsule climbs
    // a riser in a single tick. IK may release a pad, never lengthen a limb.
    function mount(point){
      if(continuous){
        if(previousY!==undefined)point.y=clamp(point.y,previousY-dt*1.05*scale,previousY+dt*1.05*scale)
        previousY=point.y
      }
      root.position.copy(root.parent.worldToLocal(point))
      root.updateWorldMatrix(true,true)
    }
    if (!bearing.length&&(!continuous||!active.length)) {
      if(continuous){
        shift.multiplyScalar(Math.exp(-dt*10))
        mount(pos(root).add(shift))
      }else{
        fresh=true
        shift.setScalar(0)
      }
      const self=resolve()
      return last={...report(active,detail),self}
    }
    const {center}=measure()
    const base=supportBase(center,bearing)
    const lateral=bearing.length?base.pressure.clone().sub(center).setY(0).clampLength(0,.105*scale):V()
    if(planned){
      const forward=V().set(0,0,1).applyQuaternion(actorRotation)
      lateral.addScaledVector(forward,-lateral.dot(forward)*.86)
    }
    if(steering){
      const forward=V().set(0,0,1).applyQuaternion(actorRotation)
      const side=V().crossVectors(up,forward)
      const width=pos(active[0].p.a).sub(pos(active[1].p.a))
      const sign=Math.sign(width.dot(side))
      const lead=active[0].target.clone().sub(active[1].target).dot(forward)*sign
      const flight=active.find(a=>!a.load)
      const height=Math.max(.1,center.y-base.pressure.y)
      const pendulum=Math.sqrt(height/9.81)
      const speed=Math.hypot(travel.x,travel.z)
      const walk=clamp(speed/scale,0,1)
      const k=1-Math.exp(-dt*16)
      // Estimate motion *relative* to the host. Feed only the residual
      // lean and velocity to the next plant, never back into KCC velocity.
      if(lastCenter){
        const v=last.center.clone().sub(lastCenter).setY(0).divideScalar(dt)
        const error=v.sub(V().set(travel.x,0,travel.z))
        drift.lerp(error.multiplyScalar(pendulum).clampLength(0,width.length()*.35),k*.35)
      }
      lastCenter=last?.center
      // Do not chase the entire pressure displacement with the pelvis.
      // Underway the COM travels between contacts, with the largest load
      // over midstance. Share that displacement with the native weight shift.
      lateral.addScaledVector(side,-lateral.dot(side)*(.48+.28*walk))
      lateral.addScaledVector(side,-drift.dot(side)*.16)
      const yaw=Math.atan2(-width.dot(forward)*sign,Math.abs(width.dot(side)))
      const oblique=Math.atan2(width.y*sign,width.length())
      const weight=flight?Math.sign(pos(flight.p.a).sub(center).dot(side)):0
      const rotation=clamp(-lead/(height*5),-.14,.14)
      twist+=(walk*(rotation-yaw)-twist)*k
      drop+=((-weight*.055-oblique)*walk-drop)*k
      rotate(root,up,twist)
      rotate(root,forward,drop)
      // Remove inherited pelvic rotation at the lumbar mount first.
      // The residual shoulder counter-rotation follows actual leg lead.
      rotate(trunk,forward,-drop)
      rotate(trunk,up,-twist-rotation*walk*.55)
    }
    if(travel?.correction){
      // Counter-rotate the free upper body while the loaded chain
      // takes the weight. The ankle and knee are still solved once below.
      const {velocity,tau,arms}=travel.correction
      const error=V().copy(velocity).setY(0).multiplyScalar(tau)
      const height=Math.max(scale*.1,center.y-base.pressure.y)
      const axis=V().crossVectors(up,error).normalize()
      const lean=Math.atan2(error.length(),height)
      const lever=Math.min(...pads.map(p=>p.radius))*scale
      lateral.add(error.clampLength(0,lever))
      if(lean>0){
        rotate(trunk,axis,-lean*.5)
        if(travel.freeHands)for(const arm of arms)rotate(arm,axis,lean)
      }
    }
    const previous=shift.clone(),initial=fresh
    const k=fresh?1:1-Math.exp(-dt*(planned?8:15))
    const transfer=continuous&&bearing.length>=2?.98:.8
    shift.x+=(lateral.x*transfer-shift.x)*k
    shift.z+=(lateral.z*transfer-shift.z)*k
    // Share the correction with the trunk. Re-read hip/shoulder mounts
    // before intersecting every feasible vertical interval.
    if(lateral.lengthSq()>1e-10) {
      const axis=V().crossVectors(up,V().copy(shift).setY(0)).normalize()
      const parent=trunk.parent.getWorldQuaternion(Q())
      const tilt=Q().setFromAxisAngle(axis,Math.hypot(shift.x,shift.z)*.85/scale)
      trunk.quaternion.premultiply(parent.clone().invert().multiply(tilt).multiply(parent))
      trunk.updateWorldMatrix(true,true)
    }
    const mounts=(planned?active:bearing).map(({p,target})=>{
      const a=pos(p.a),b=pos(p.b),u=a.distanceTo(b),v=b.distanceTo(pos(p.c))
      const lengthSq=angle=>u*u+v*v+2*u*v*Math.cos(angle)
      return {dx:a.x-target.x,dz:a.z-target.z,dy:target.y-a.y,
        short:lengthSq(p.maxBend),long:lengthSq(p.minBend)}
    })
    let lo,hi
    function feasible(x,z){
      lo=-.32*scale
      hi=.25*scale
      for(const m of mounts){
        const d2=(m.dx+x)**2+(m.dz+z)**2
        if(d2>m.long){lo=Infinity;return false}
        lo=Math.max(lo,m.dy+Math.sqrt(Math.max(0,m.short-d2)))
        hi=Math.min(hi,m.dy+Math.sqrt(m.long-d2))
        if(lo>hi)return false
      }
      return true
    }
    // A vertical-only correction can be impossible on a cross slope.
    // Search the nearest admissible mount shift, without moving an anchor
    // or letting the center of pressure leave the base of support.
    if(!feasible(shift.x,shift.z) && bearing.length>=3){
      let best=Infinity,x=shift.x,z=shift.z
      const limit=(fresh ? .105 : Math.min(.105,dt*2))*scale
      for(let ring=1;ring<=4;ring++)for(let i=0;i<16;i++){
        const dx=shift.x+Math.cos(i*Math.PI/8)*limit*ring/4
        const dz=shift.z+Math.sin(i*Math.PI/8)*limit*ring/4
        if(Math.hypot(dx,dz)>.106*scale || !feasible(dx,dz))continue
        const score=Math.hypot(dx-shift.x,dz-shift.z,clamp(shift.y,lo,hi)-shift.y)-Math.min(hi-lo,.05*scale)
        if(score>=best || supportBase(center.clone().add(V().set(dx,0,dz)),bearing).margin<-.005*scale)continue
        best=score;x=dx;z=dz
      }
      shift.x=x;shift.z=z
      feasible(x,z)
    }
    // Incompatible intervals are a failed contact. Do not stretch a bone
    // or move the KCC to make it look reachable.
    if (lo>hi) {
      if(continuous){
        for(const {p} of bearing)p.anchor=null
        shift.multiplyScalar(Math.exp(-dt*10))
        mount(pos(root).add(shift))
      }else reset()
      const self=resolve()
      return last={...report(active,detail),self,mode:'unreachable'}
    }
    // The reference may be a wide crouch. Recompute height for the
    // *actual* foot span. Keep some knee travel for weight acceptance.
    if(steering){
      const weight=bearing.length>1?Math.min(1,Math.hypot(travel.x,travel.z)/scale):0
      const reserve=scale*(.009+.012*weight)
      let desired=hi-reserve
      for(const h of active)if(h.ceiling!=null)desired=Math.min(desired,h.ceiling-pos(h.p.a).y)
      shift.y=clamp(desired,lo,hi)
    }else shift.y=clamp(shift.y*(1-k),lo,hi)
    fresh=false
    const original=pos(root)
    // Four fixed tips still leave a small pelvis workspace. If the
    // standard stance folds a limb into the trunk, ask #258 to rank
    // alternatives without committing any angle or history. Each trial
    // starts from identical clip rotations and uses the same native IK.
    if(contacts && bearing.length>=3 && bearing.length===active.length){
      const saved=active.map(({p})=>[p.a.quaternion.clone(),p.b.quaternion.clone(),p.c.quaternion.clone()])
      function restore(){
        for(let i=0;i<active.length;i++){
          const {a,b,c}=active[i].p
          a.quaternion.copy(saved[i][0])
          b.quaternion.copy(saved[i][1])
          c.quaternion.copy(saved[i][2])
        }
      }
      function overlap(offset){
        restore()
        root.position.copy(root.parent.worldToLocal(original.clone().add(offset)))
        root.updateWorldMatrix(true,true)
        for(const {p,target,orientation} of active){
          p.flexion=undefined
          solve(p.a,p.b,p.c,target.clone(),orientation,p.forward.clone().applyQuaternion(actorRotation),p,dt)
          p.a.updateWorldMatrix(true,true)
        }
        return resolve(true).after.max
      }
      let best=overlap(shift)
      if(best>.002*scale){
        const candidate=V(),winner=shift.clone()
        const radius=(initial ? .105 : Math.min(.105,dt*2.5))*scale
        for(let i=0;i<16;i++){
          const r=radius*(i<8 ? .5 : 1)
          const x=previous.x+r*Math.cos(i*Math.PI/4),z=previous.z+r*Math.sin(i*Math.PI/4)
          if(Math.hypot(x,z)>.106*scale || !feasible(x,z))continue
          candidate.set(x,clamp(0,lo,hi),z)
          if(supportBase(center.clone().add(candidate),bearing).margin<-.005*scale)continue
          const cost=overlap(candidate)+candidate.distanceTo(shift)*.015
          if(cost<best){winner.copy(candidate);best=cost}
          if(best<.0008*scale)break
        }
        shift.copy(winner)
      }
      restore()
    }
    mount(original.add(shift))
    const split=continuous&&active.some(a=>a.edgeHit||a.handle!==active[0].handle)
    for(const {p,target,orientation,calibrated,planeAt,load,normal,handle} of active) {
      if(!planned && continuous && load<.15){
        const tip=pos(p.c),sole=p.local.clone().applyMatrix4(p.c.matrixWorld)
        const height=target.y+p.local.clone().applyQuaternion(orientation).y
        const lower=sole.y-(p.halfLength??p.radius)*scale*
          Math.sqrt(Math.max(0,1-p.up.clone().transformDirection(p.c.matrixWorld).y**2))
        const release=clamp((lower-height)/(.065*scale),0,1)
        target.lerp(tip,release)
        target.y=Math.max(target.y,tip.y)
        orientation.slerp(p.c.getWorldQuaternion(Q()),release)
        if(release<1)freeTips.delete(p.id)
      }
      if(!planned&&continuous&&p.lastTip){
        // On one surface, prioritise reaching the loaded pad. Across
        // a ledge, slow the planted tip and let the free one clear it.
        const speed=split?(load<.15?4:3):(load<.15?3:4)
        const limit=dt*speed*scale
        const dist=xz(target,p.lastTip)
        if(dist>limit){
          target.x=p.lastTip.x+(target.x-p.lastTip.x)*limit/dist
          target.z=p.lastTip.z+(target.z-p.lastTip.z)*limit/dist
          p.anchor=null
        }
        // Blend toe-off vertically as well as horizontally. Only limit
        // the ascent of a released tip. A loaded pad must meet the tread.
        target.y=Math.max(target.y,p.lastTip.y-3.1*scale*dt)
        if(load<.15)target.y=Math.min(target.y,p.lastTip.y+dt*3*scale)
        orientation.copy(p.lastOrientation.clone().rotateTowards(orientation,dt*15))
      }
      const front=p.forward.clone().applyQuaternion(actorRotation)
      // Near extension the clip pole becomes ill-conditioned. Bias it
      // towards the anatomical plane before the same bounded #258 solve.
      p.poleWeight=constrained?.16:1
      p.flexion=undefined // exact feasible length, no second per-leg rate clamp
      solve(p.a,p.b,p.c,target.clone(),orientation,front,p,dt)
      p.a.updateWorldMatrix(true,true)
      if(steering&&load&&contacts?.soleVertex){
        // Hold the same patch of skin tangentially until another vertex
        // takes over. Fit the ankle again with native IK, never translate a
        // bone. Clear the lock at landing even if the handle is unchanged.
        const lock=p.lock,now=V()
        for(let pass=0;pass<2&&lock&&lock.handle===handle;pass++){
          contacts.soleVertex(p.id,normal,now,lock.index)
          const slip=lock.point.clone().sub(now).projectOnPlane(normal)
          if(slip.lengthSq()<1e-12)break
          const trim=lock.trim.clone().add(slip).clampLength(0,p.radius*scale*.25)
          if(trim.distanceToSquared(lock.trim)<1e-12)break
          target.add(trim).sub(lock.trim)
          lock.trim.copy(trim)
          p.poleWeight=1 // keep the plane selected in the first pass
          p.flexion=undefined
          solve(p.a,p.b,p.c,target.clone(),orientation,front,p,dt)
          p.a.updateWorldMatrix(true,true)
        }
        const index=contacts.soleVertex(p.id,normal,now)
        if(index!=null)p.lock={index,point:now,handle,trim:lock?.trim??V()}
      }
      if(calibrated){
        // Mixed skin weights move the contact vertex as the limb bends.
        // Reuse the same constrained IK for one bounded refinement.
        const vertex=V()
        const projected=skinClearance(p.id,vertex,planeAt)
        const hit=surfaces.sample(vertex,p.reach*scale)
        const gap=hit?.normal.y>=.64?hit.gap:projected
        if(Math.abs(gap-.001)>.0001 && Math.abs(gap)<.12*scale){
          target.y+=.001-gap
          solve(p.a,p.b,p.c,target.clone(),orientation,front,p,dt)
          p.a.updateWorldMatrix(true,true)
        }
      }
    }
    // Same bounded rate as the shared moving-quadruped contact owner.
    const self=resolve()
    rig.root.updateWorldMatrix(true,true)
    if(continuous)for(const p of pads){
      p.lastTip=pos(p.c)
      p.lastOrientation=p.c.getWorldQuaternion(Q())
    }
    last=report(active,detail)
    last.lod=detail?'near':distance<r.lod.far?'reduced':'far'
    last.self=self
    if(steering)last.plantPhase=stride.phase
    const failed=c=>c.error>.008 && !freeTips.has(c.id)
    if(last.contacts.some(failed)) {
      for(const c of last.contacts) if(failed(c))pads.find(p=>p.id===c.id).anchor=null
      last.mode='unreachable'
    }
    if(distance>=r.lod.far)last.self=undefined
    return last
  }
  return {sample,reset,catchBalance,get frame(){return last}}
}
