// Per-lease diagnostic observer. An observer alone uses the same driveAxis
// as a release build. Only the comparison harness supplies a variant.
import {Quaternion,Vector3} from 'three'
import {clamp} from '../physics.js'
import {driveAxis} from './motors.js'
import {recruit} from './recruitment.js'
import {loadedPatch,momentum} from './centroidal.js'

const V=()=>new Vector3(),Q=()=>new Quaternion()
const vec=p=>V().copy(p)
const rotation=p=>Q().copy(p.body.rotation())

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

export function motorObserver({record,variant,mode='observe'}={}){
  if(mode!=='observe')throw Error('Only observation is available in this test build')
  return (r,parts,basis,dt,g,surfaces,rig)=>{
    const ablation=variant?.(r,parts,basis,dt,g,surfaces)
    const probe=record?soleProbe(rig,parts):()=>null,weight=g*parts.reduce((s,p)=>s+p.body.mass(),0)
    const members=new Map(parts.map(p=>[p.body,p]))
    const impulses=[],axes=[],issued=new Set()
    let stage,patches=[],prior=new Map(),support=0,tick=0
    return {
      experimental:!!ablation?.experimental,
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
        ablation?.prepare(frame,stage)
      },
      issue(p,m,i,profile,aim,angle,speed,gain,cap){
        if(issued.has(m))throw Error('Two commands on the same motor axis')
        issued.add(m)
        const sourceAim=aim
        const trial=ablation?.issue(p,m,aim,angle,stage)
        if(trial){aim=trial.aim;angle=trial.angle}
        const act=!!trial?.act,urgency=trial?.urgency??null
        const request=act?recruit(m,profile,aim,angle,speed,gain,cap,trial.reflected,dt)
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
}
