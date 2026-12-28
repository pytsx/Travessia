// Opt-in study. No body ownership, scene mutation or world step here.
// The contact-transfer lease supplies one snapshot before its next drive.
import R from '@dimforge/rapier3d-compat'
import {Quaternion,Vector3} from 'three'
import {clamp} from '../physics.js'
import {driveAxis} from './motors.js'
import {coordinate} from './recruitment.js'
import {loadedPatch,momentum} from './centroidal.js'

const V=()=>new Vector3(),Q=()=>new Quaternion()
const vec=p=>V().copy(p)
const rotation=p=>Q().copy(p.body.rotation())
const pivot=p=>p.local.clone().applyQuaternion(rotation(p)).add(p.body.translation())

// Visible (indexed), dominantly weighted points, not the whole shoe AABB.
// Contacting a corner of the box is not sufficient evidence of a planted toe.
function skinMesh(rig){
  let mesh
  rig.root.traverse(o=>{
    if(o.isSkinnedMesh&&o.skeleton===rig.skeleton&&(!mesh||
      o.geometry.attributes.position.count>mesh.geometry.attributes.position.count))mesh=o
  })
  return mesh
}
function rimIndices(mesh,rig,s){
  const {position,skinWeight,skinIndex}=mesh.geometry.attributes
  const indices=new Set(mesh.geometry.index?.array??Array.from({length:position.count},(_,i)=>i))
  const names=[s.from,s.to],rim=[]
  for(const i of indices)for(let j=0;j<4;j++){
    const k=4*i+j
    if(skinWeight.array[k]>=.6&&names.includes(rig.skeleton.bones[skinIndex.array[k]].name)){
      rim.push(i)
      break
    }
  }
  return rim
}
function fittedSole(rig,s,center,basis,rotation,radius){
  const mesh=skinMesh(rig)
  if(!mesh)throw Error('A fitted sole requires indexed skin')
  const inv=basis.clone().multiply(rotation).invert()
  const local=[],v=V()
  let lo=Infinity,hi=-Infinity
  for(const i of rimIndices(mesh,rig,s)){
    mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld).sub(center).applyQuaternion(inv)
    if(v.y>radius)continue
    local.push(v.x,v.y,v.z)
    lo=Math.min(lo,v.z);hi=Math.max(hi,v.z)
  }
  const shape=local.length>=12&&R.ColliderDesc.convexHull(new Float32Array(local))
  if(!shape)throw Error('Degenerate sole')
  return {shape:shape.setRotation(rotation),ends:[0,lo,hi]}
}
function soleProbe(rig,parts){
  const mesh=skinMesh(rig)
  if(!mesh)return ()=>null
  const rims=new Map()
  for(const p of parts)if(p.pad)rims.set(p.s.id,rimIndices(mesh,rig,p.s))
  const v=V()
  return (patch,before)=>{
    const rim=rims.get(patch.id)
    if(!rim?.length)return null
    let gap=Infinity,index
    const point=V()
    for(const i of rim){
      mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld)
      const d=v.dot(patch.normal)-patch.point.dot(patch.normal)
      if(d<gap){gap=d;index=i;point.copy(v)}
    }
    let slip=null
    if(before&&Math.abs(before.gap)<.004){
      mesh.getVertexPosition(before.index,v).applyMatrix4(mesh.matrixWorld)
      if(Math.abs(v.dot(patch.normal)-patch.point.dot(patch.normal))<.004)
        slip=v.sub(before.point).projectOnPlane(patch.normal).length()
    }
    return {gap,index,point,slip}
  }
}

// Ballistic forecast, never counted as contact. Only look as far as the
// current body and the rise time allow. Both palms still have their own ray.
function arrival(p,surfaces,g){
  const x=vec(p.body.worldCom()),v=vec(p.body.linvel())
  const floor=surfaces.sample(x,Math.min(10,p.length+v.length()+g*.5),p.radius)
  if(!floor)return Infinity
  const speed=v.dot(floor.normal),gap=Math.max(0,(floor.gap-p.radius)*floor.normal.y)
  const normalG=g*floor.normal.y
  return (speed+Math.sqrt(speed*speed+2*normalG*gap))/normalG
}

// The lean of a falling body and the predicted surface under its head
// determine the direction of a protective reach, not the attack label.
function reach(arm,palm,head,surfaces,g,basis,latency){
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

// The optional observer receives plain SI readings. The policy itself keeps
// only the preceding supports and one continuous weight per arm.
export function motorStudy({mode='observe',record,fitted=false}={}){
  if(!['observe','reach','load','combine','catch','rescue'].includes(mode))throw Error('Unknown motor study')
  const attach=(r,parts,basis,dt,g,surfaces,rig)=>{
    if(mode!=='observe'&&!r.recovery?.contactTransfer)throw Error('Protective anatomy required')
    const probe=(record||mode==='load'||mode==='combine')?soleProbe(rig,parts):()=>null,weight=g*parts.reduce((s,p)=>s+p.body.mass(),0)
    const members=new Map(parts.map(p=>[p.body,p]))
    const impulses=[],axes=[],issued=new Set()
    let stage,patches=[],prior=new Map(),support=0,tick=0
    const useReach=mode==='reach'||mode==='combine'||mode==='catch'||mode==='rescue',useLoad=mode==='load'||mode==='combine'
    const rate=-Math.expm1(-dt/(r.protection?.latency??dt))
    return {
      stance:1,
      impulse(origin,body,value,point,angular){
        if(!record)return
        const p=members.get(body)
        const center=V()
        for(const {body:b} of parts)center.addScaledVector(b.worldCom(),b.mass()*g/weight)
        const at=vec(point??body.worldCom())
        impulses.push({origin,id:p.s.id,linear:angular?[0,0,0]:vec(value).toArray(),
          direct:angular?vec(value).toArray():[0,0,0],at:at.toArray(),
          angular:(angular?vec(value):at.sub(center).cross(value)).toArray()})
      },
      contact(p,m,flip,n){loadedPatch(patches,p,m,flip,n,dt)},
      prepare(frame,state,status){
        stage=status?.stage
        issued.clear()
        this.stance=useLoad?clamp(support/weight,0,1):1
        if(!useReach)return
        const head=parts.find(p=>p.role==='head')
        let first=Infinity
        if(stage==='protect'&&mode==='rescue')for(const p of parts)if(p.role==='palm')
          first=Math.min(first,arrival(p,surfaces,g))
        for(const palm of parts)if(palm.role==='palm'){
          const elbow=palm.parent,arm=elbow.parent
          const active=head&&stage==='protect'&&!palm.normal&&!elbow.normal
          const seek=active?reach(arm,palm,head,surfaces,g,basis,r.protection.rise):null
          if(seek)arm.seek=seek
          // A time of flight is only a prediction. Keep arms available for
          // balance while there is still time to recruit a normal response.
          const horizon=r.protection.latency+r.protection.rise
          const desired=!seek?0:mode==='rescue'?
            clamp((first-seek.time)/r.protection.latency,0,1)*clamp((horizon-seek.time)/r.protection.latency,0,1)
            :mode==='catch'?clamp(1-seek.time/horizon,0,1):seek.urgency
          // Hand and forearm load immediately veto a free-space reach.
          arm.share=active?(arm.share??0)*(1-rate)+rate*desired:0
        }
      },
      issue(p,m,i,profile,aim,angle,speed,gain,cap){
        if(issued.has(m))throw Error('Two commands on the same motor axis')
        issued.add(m)
        const sourceAim=aim
        if(p.seek&&p.share>0){
          const desired=coordinate(p.seek.rotation,m.axis)
          aim+=p.share*(clamp(desired,m.min,m.max)-aim)
          angle=coordinate(rotation(p.parent).invert().multiply(rotation(p)),m.axis)
        }
        const request=driveAxis(m,profile,aim,angle,speed,gain,cap)
        if(record)axes.push({id:p.s.id,role:p.role,i,sourceAim,aim:clamp(aim,m.min,m.max),angle,speed,
          share:p.share??0,k:m.k,d:m.d,request,cap})
        return request
      },
      observe(frame){
        const skin=new Map()
        support=0
        for(const p of patches)if(p.role==='sole'&&p.normal.y>0){
          // A single foot can straddle a tread and an edge. Never let the
          // first plane vouch for another contact. Track slip only once
          // per foot, using the first positive vertical reaction.
          const first=!skin.has(p.id)
          const witness=probe(p,first?prior.get(p.id):null)
          if(first)skin.set(p.id,witness)
          p.skinGap=witness?.gap??null
          if(witness&&Math.abs(witness.gap)<.004)support+=p.normalN*p.normal.y
        }
        prior=skin
        if(record){
          const {angular,linear,kinetic,potential}=momentum(parts,frame.center,frame.velocity,g)
          record({tick,stage,state:frame.state,axes:axes.splice(0),impulses:impulses.splice(0),patches,
            skin:Object.fromEntries(skin),support,stance:this.stance,kinetic,potential,angular,linear,velocity:frame.velocity,
            head:parts.filter(p=>p.role==='head').map(p=>[vec(p.body.worldCom()),vec(p.body.linvel())]),
            center:frame.center,tilt:frame.tilt,margin:frame.margin,gap:frame.gap,pen:frame.penetration,
            facing:vec({x:0,y:1,z:0}).applyQuaternion(basis.clone().invert()).applyQuaternion(rotation(parts[0]))})
        }
        tick++
        patches=[]
      }
    }
  }
  if(fitted)attach.sole=fittedSole
  return attach
}
