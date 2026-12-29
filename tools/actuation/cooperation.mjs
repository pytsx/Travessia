// Test-only ablations and telemetry. No body ownership, scene mutation or world step here.
// The contact-transfer lease supplies one snapshot before its next drive.
import {Quaternion,Vector3} from 'three'
import {clamp} from '../../engine/src/physics.js'
import {reach} from '../../engine/src/articulation/arm-reach.js'
import {driveAxis} from '../../engine/src/articulation/motors.js'
import {coordinate,recruit} from '../../engine/src/articulation/recruitment.js'
import {loadedPatch,momentum} from '../../engine/src/articulation/centroidal.js'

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

// Estimate a reduced inertia about the pivot. Axial projection + parallel
// axis is a local proxy, not the articulated inverse mass matrix.
function leverInertia(p,m){
  const axis=m.axis.clone().applyQuaternion(rotation(p.parent))
  const anchor=pivot(p)
  function inertia({body}){
    const basis=Q().copy(body.rotation()).multiply(Q().copy(body.principalInertiaLocalFrame()))
    const u=axis.clone().applyQuaternion(basis.invert())
    const offset=vec(body.worldCom()).sub(anchor).cross(axis)
    return u.dot(u.clone().multiply(body.principalInertia()))+body.mass()*offset.lengthSq()
  }
  return 1/(1/inertia(p)+1/inertia(p.parent))
}

// The optional observer receives plain SI readings. The policy itself keeps
// only the preceding supports and one continuous weight per arm.
export function motorStudy({mode='observe',record}={}){
  if(!['observe','reach','catch','recruit','adaptive','muscle','reserve','confirmed'].includes(mode))throw Error('Unknown motor study')
  const attach=(r,parts,basis,dt,g,surfaces,rig)=>{
    if(mode!=='observe'&&!r.recovery?.contactTransfer)throw Error('Protective anatomy required')
    const probe=record?soleProbe(rig,parts):()=>null,weight=g*parts.reduce((s,p)=>s+p.body.mass(),0)
    const members=new Map(parts.map(p=>[p.body,p]))
    const impulses=[],axes=[],issued=new Set()
    let stage,patches=[],prior=new Map(),support=0,tick=0,urgency=null
    const useReach=mode!=='observe'&&mode!=='recruit'
    const reserve=mode==='reserve'||mode==='confirmed'
    let confirm=false
    const useSpring=mode==='recruit'||mode==='muscle'
    const right=V().crossVectors(vec({x:0,y:1,z:0}),V().fromArray(r.protection?.direction??[0,0,1]).applyQuaternion(basis))
    const feet=parts.filter(p=>p.pad)
    const zero=V(), spin=V()
    function predict(frame){
      if(!frame||!feet.length)return 0
      const {center,velocity,mass}=frame
      const bottom=feet.reduce((a,p)=>Math.min(a,p.body.worldCom().y-p.radius),Infinity)
      const h=Math.max(.001,center.y-bottom)
      const {angular}=momentum(parts,center,velocity,g)
      // Angular momentum about the CM contributes to the speed of a
      // linear inverted pendulum about the stance. No contact force added.
      spin.copy(angular).cross(vec({x:0,y:1,z:0})).divideScalar(mass*h)
      const capture=zero.copy(velocity).add(spin).multiplyScalar(Math.sqrt(h/g)).add(center).dot(right)
      const lateral=feet.map(p=>vec(p.body.worldCom()).dot(right))
      const radius=Math.max(...feet.map(p=>p.pad.radius))
      const d=Math.max(Math.min(...lateral)-capture,capture-Math.max(...lateral))
      if(reserve){
        // Lateral counterbalance needs a pair of actual foot reactions.
        // Once the predicted mass is over the outside half of a pad,
        // recruit the arms while it can still roll on the stance.
        // Beyond the outer boundary, prioritize a short terminal catch.
        if(!feet.every(p=>p.normal>0)||d<=0)return null
        return d<radius?1:0
      }
      return clamp(d/radius,0,1)
    }
    const rate=-Math.expm1(-dt/(r.protection?.latency??dt))
    return {
      experimental:useReach,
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
        if(stage!=='protect'){urgency=null;confirm=false}
        else if(urgency===null){
          urgency=predict(frame)??-1
          // A delayed response has time to distinguish an isolated strike
          // against the ground from continued loading. Cancel a stale plan.
          confirm=mode==='confirmed'&&urgency===0
        }else if(confirm){
          confirm=false
          if(!feet.every(p=>p.normal>0))urgency=-1
        }
        if(!useReach||urgency===-1)return
        const head=parts.find(p=>p.role==='head')
        for(const palm of parts)if(palm.role==='palm'){
          const elbow=palm.parent,arm=elbow.parent
          const active=head&&stage==='protect'&&!palm.normal&&!elbow.normal
          const seek=active?reach(arm,palm,head,surfaces,g,basis,r.protection.rise):null
          if(seek)arm.seek=seek
          // A time of flight is only a prediction. Keep arms available for
          // balance while there is still time to recruit a normal response.
          const horizon=r.protection.latency+r.protection.rise
          const early=mode==='reach'?1:mode==='catch'?0:urgency
          const delayed=seek?clamp(1-seek.time/horizon,0,1):0
          const desired=seek?early*seek.urgency+(1-early)*delayed:0
          // Hand and forearm load immediately veto a free-space reach.
          arm.share=active?(arm.share??0)*(1-rate)+rate*desired:0
        }
      },
      issue(p,m,i,profile,aim,angle,speed,gain,cap){
        if(issued.has(m))throw Error('Two commands on the same motor axis')
        issued.add(m)
        const sourceAim=aim
        if(useReach&&p.seek&&p.share>0){
          const desired=coordinate(p.seek.rotation,m.axis)
          aim+=p.share*(clamp(desired,m.min,m.max)-aim)
          angle=coordinate(rotation(p.parent).invert().multiply(rotation(p)),m.axis)
        }
        const act=useSpring&&stage==='protect'&&p.role==='shoulder'
        const request=act?recruit(m,profile,aim,angle,speed,gain,cap,leverInertia(p,m),dt)
          :driveAxis(m,profile,aim,angle,speed,gain,cap)
        if(record)axes.push({id:p.s.id,role:p.role,i,sourceAim,aim:clamp(aim,m.min,m.max),angle,speed,
          share:p.share??0,act,urgency,k:m.k,d:m.d,request,cap})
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
            skin:Object.fromEntries(skin),support,stance:1,kinetic,potential,angular,linear,velocity:frame.velocity,
            head:parts.filter(p=>p.role==='head').map(p=>[vec(p.body.worldCom()),vec(p.body.linvel())]),
            center:frame.center,tilt:frame.tilt,margin:frame.margin,gap:frame.gap,pen:frame.penetration,
            facing:vec({x:0,y:1,z:0}).applyQuaternion(basis.clone().invert()).applyQuaternion(rotation(parts[0]))})
        }
        tick++
        patches=[]
      }
    }
  }
  return attach
}
