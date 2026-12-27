import { Vector3, Quaternion } from 'three'
import { humanoidContactProfile } from '../articulated-contacts.js'

const v = a => new Vector3().fromArray(a)
const valid = (x,lo,hi) => Number.isFinite(x) && x >= lo && x <= hi
const vector = (a,lo=-10,hi=10) => Array.isArray(a) && a.length === 3 && a.every(x=>valid(x,lo,hi))
const unit = a => vector(a) && Math.abs(v(a).length()-1) < .001
const name = x => typeof x === 'string' && /^[A-Za-z][\w-]{0,63}$/.test(x)
function check(condition, path) {
  if (!condition) throw RangeError('Invalid articulated body: '+path)
}

export function validateBody(recipe, rig) {
  check(rig?.bones,'rig')
  return validateBodyDefinition(recipe,rig)
}

// Portable project validation precedes asset loading. Attachment still
// requires validateBody, including the real bone names and ancestry.
export function validateBodyDefinition(recipe,rig) {
  const bone = id => name(id) && (!rig||rig.bones[id]?.isBone)
  const r = recipe
  check(r?.version === 1 && bone(r.root) && bone(r.trunk),'version/rig')
  check(Array.isArray(r.segments) && r.segments.length>0 && r.segments.length<=24,'segments')
  check(valid(r.control,0,1) && valid(r.lod?.near,0,1000) && valid(r.lod.far,r.lod.near,10000),'control/lod')
  if(r.recovery!==undefined){
    const c=r.recovery
    check(valid(c?.seconds,.5,12)&&valid(c.strength,0,1)&&valid(c.slope,.55,1)&&
      (c.ramp===undefined||valid(c.ramp,.3,Math.min(3,c.seconds))),'recovery')
  }
  const ids=new Set(), owners=new Set()
  for (const [i,s] of r.segments.entries()) {
    const path='segments['+i+']'
    check(name(s?.id) && !ids.has(s.id) && bone(s.from) && !owners.has(s.from) &&
      (s.to ? bone(s.to) && s.to!==s.from : vector(s.end) && v(s.end).length()>.001),path+'.bones')
    check(valid(s.mass,.01,2000) && valid(s.radius,.002,2) && valid(s.friction,0,4) &&
      valid(s.damping,0,30) && ['ball','capsule'].includes(s.shape),path+'.volume')
    if (s.com!==undefined || s.inertia!==undefined)
      check(vector(s.com) && vector(s.inertia,.000001,10000),path+'.massProperties')
    if (!i) check(s.from===r.root && s.parent===null,path+'.root')
    else {
      const j=s.joint
      if(j?.gather!==undefined)check(!j.swing&&valid(j.gather,j.min,j.max),path+'.gather')
      check(ids.has(s.parent) && unit(j?.axis) && valid(j.min,-3.14,3.14) &&
        valid(j.max,j.min,3.14) && j.min<j.max && valid(j.torque,0,5000) &&
        valid(j.stiffness,0,5000) && valid(j.damping,0,500),path+'.joint')
      if(j.swing!==undefined){
        check(j.axis[0]===1 && j.axis[1]===0 && j.axis[2]===0 &&
          Array.isArray(j.swing)&&j.swing.length===2&&j.swing.every(pair=>Array.isArray(pair)&&
          pair.length===2&&valid(pair[0],-1.5,0)&&valid(pair[1],0,1.5)&&pair[0]<pair[1]),path+'.swing')
      }
      if(rig){
        const ancestor=rig.bones[r.segments.find(p=>p.id===s.parent).from]
        check(ancestor.getObjectByName(s.from)===rig.bones[s.from],path+'.hierarchy')
      }
    }
    owners.add(s.from)
    ids.add(s.id)
  }
  check(Array.isArray(r.ignore) && r.ignore.length<=276 && r.ignore.every(pair=>
    Array.isArray(pair) && pair.length===2 && pair[0]!==pair[1] && pair.every(id=>ids.has(id))),'ignore')
  check(r.groups && Object.entries(r.groups).every(([id,g])=>name(id) && Array.isArray(g) &&
    g.length<=24 && g.every(k=>ids.has(k))),'groups')
  const tips=new Set()
  check(Array.isArray(r.supports) && r.supports.length<=8,'supports')
  for (const [i,s] of r.supports.entries()) {
    const [a,b,c]=s?.bones??[]
    check(s?.bones?.length===3 && [a,b,c].every(k=>owners.has(k)) && !tips.has(c) &&
      (!rig||(rig.bones[b].parent===rig.bones[a] && rig.bones[c].parent===rig.bones[b])) &&
      unit(s.pole) && unit(s.normal) && vector(s.point) && valid(s.radius,.003,.5) &&
      (s.halfLength===undefined || valid(s.halfLength,.003,.5)) &&
      valid(s.plane,0,1.4) && valid(s.reach,.01,2) && valid(s.minBend,.005,2) &&
      valid(s.maxBend,s.minBend,3.1),'supports['+i+']')
    check(!r.segments.find(p=>p.from===b).joint?.swing,'support hinge')
    tips.add(c)
  }
  check(Array.isArray(r.sockets) && r.sockets.length<=32 &&
    new Set(r.sockets.map(s=>s?.id)).size===r.sockets.length &&
    r.sockets.every(s=>name(s?.id) && bone(s.bone) && vector(s.point)),'sockets')
  return r
}

function base(root,trunk) {
  return {version:1,root,trunk,control:.85,lod:{near:12,far:36},segments:[],supports:[],
    sockets:[],groups:{core:[],limbs:[]},ignore:[]}
}
function segment(r,from,to,parent,mass,radius,axis=[1,0,0],min=-1.5,max=1.5) {
  const s={id:from,from,parent,mass,radius,shape:'capsule',friction:.95,damping:1.25}
  if (typeof to==='string') s.to=to
  else s.end=to
  if (parent) s.joint={axis,min,max,stiffness:2450,damping:120,torque:190}
  r.segments.push(s)
  r.groups[parent?'limbs':'core'].push(from)
  return s
}
function patch(r,bones,point,normal,sign,radius) {
  r.supports.push({bones,point,normal,pole:[0,0,sign],plane:.22,radius,
    reach:.38,minBend:.075,maxBend:2.55})
}
const bind = (rig,id) => rig.skeleton.boneInverses[rig.skeleton.bones.indexOf(rig.bones[id])]
const up = () => new Vector3(0,1,0)

// Data adapters only. Imported inverse binds remain valid after a clip sample.
function soleHeight(mesh, names) {
  if(!mesh)return 0
  const {skinIndex,skinWeight,position}=mesh.geometry.attributes
  const indices=new Set(names.map(name=>mesh.skeleton.bones.findIndex(b=>b.name===name)))
  const vertex=new Vector3()
  let height=Infinity
  for(let i=0;i<position.count;i++){
    let weight=0
    for(let j=0;j<4;j++)if(indices.has(skinIndex.array[i*4+j]))weight+=skinWeight.array[i*4+j]
    if(weight>.75)height=Math.min(height,vertex.fromBufferAttribute(position,i).applyMatrix4(mesh.bindMatrix).y)
  }
  check(Number.isFinite(height),'sole skin')
  return height
}
export function humanoidBody(rig,{hands=false,contacts=humanoidContactProfile,mesh}={}) {
  const r=base('pelvis','spine_01')
  segment(r,'pelvis','neck_01',null,30,.16)
  const neck=segment(r,'neck_01',up().multiplyScalar(.225).applyQuaternion(
    new Quaternion().setFromRotationMatrix(bind(rig,'neck_01'))).toArray(),'pelvis',5,.105,[1,0,0],-.58,.58)
  neck.shape='ball'
  for(const side of ['l','r']) {
    const id=s=>s+'_'+side
    for (const arm of [false,true]) {
      const bones=(arm?['upperarm','lowerarm','hand']:['thigh','calf','foot']).map(id)
      const [a,b,c]=bones, sign=arm?-1:1
      const inverse=bind(rig,c)
      const origin=new Vector3().setFromMatrixPosition(inverse.clone().invert())
      const normal=arm?[0,0,1]:up().transformDirection(inverse).toArray()
      const point=arm?[0,0,-.035]:origin.setY(soleHeight(mesh,[c,id('ball')])).setZ(0).applyMatrix4(inverse).toArray()
      segment(r,a,b,r.root,arm?2.5:7,arm?.046:.076,[1,0,0],-2,2)
      segment(r,b,c,a,arm?1.7:4,arm?.04:.056,[sign,0,0],arm?-.4:.01,2.65)
      segment(r,c,arm?id('middle_01'):id('ball'),b,arm?.7:1.15,arm?.036:.044,[1,0,0],-.85,.85)
      if (!arm || hands) patch(r,bones,point,normal,sign,arm?.035:.055)
      r.sockets.push({id:c,bone:c,point:[0,0,0]})
    }
  }
  // Same IDs and attachment exclusions as the shared contact profile.
  if (contacts) {
    const alias=id=>id==='torso'?r.root:id
    r.ignore=contacts.ignore.map(p=>p.map(alias))
    for(const d of contacts.segments) {
      const s=r.segments.find(s=>s.id===alias(d.id))
      if(s && d.radius!=null) s.radius=d.radius
    }
  }
  return validateBody(r,rig)
}
export function quadrupedBody(rig,anatomy) {
  const r=base(anatomy.body,anatomy.body)
  const width=anatomy.pad.width
  segment(r,r.root,anatomy.neck,null,9,width*1.4)
  segment(r,anatomy.neck,anatomy.head,r.root,2,width,[1,0,0],-.8,.8)
  for(const [slot,chain] of Object.entries(anatomy.legs)) {
    const [a,b,c,d]=chain, sign=slot.startsWith('hand')?-1:1
    segment(r,a,b,r.root,1,width*.48)
    segment(r,b,c,a,.7,width*.36,[sign,0,0],.01,2.65)
    segment(r,c,d,b,.32,width*.34)
    patch(r,[a,b,c],rig.bones[d].position.toArray(),[0,1,0],sign,width/2)
    r.sockets.push({id:slot,bone:d,point:[0,0,0]})
  }
  return validateBody(r,rig)
}
