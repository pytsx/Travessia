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
    check(c?.obliqueRecovery===undefined||typeof c.obliqueRecovery==='boolean','obliqueRecovery')
    const damping=c?.trunkDamping
    if(damping!==undefined)check(valid(damping?.parallel,0,1)&&valid(damping?.staggered,0,1),'trunkDamping')
    check(c?.contactTransfer===undefined||typeof c.contactTransfer==='boolean','contactTransfer')
    check(valid(c?.seconds,.5,12)&&valid(c.strength,0,1)&&valid(c.slope,.55,1)&&
      (c.ramp===undefined||valid(c.ramp,.3,Math.min(3,c.seconds))),'recovery')
  }
  if(r.protection){
    const p=r.protection
    check((!p.counterpart||r.segments.some(s=>s.id===p.counterpart))&&unit(p.direction)&&valid(p.latency,.05,.7)&&valid(p.rise,.05,.8)&&
      valid(p.release,.04,.8)&&valid(p.timeout,p.latency+p.rise,3),'protection')
    check(Array.isArray(p.contact)&&p.contact.length>0&&p.contact.every(id=>r.segments.some(s=>s.id===id)),'protection contacts')
  }
  const ids=new Set(), owners=new Set()
  for (const [i,s] of r.segments.entries()) {
    const path='segments['+i+']'
    check(name(s?.id) && !ids.has(s.id) && bone(s.from) && !owners.has(s.from) &&
      (s.to ? bone(s.to) && s.to!==s.from : vector(s.end) && v(s.end).length()>.001),path+'.bones')
    if(s.ballCenter!==undefined){
      const c=s.ballCenter
      check(s.shape==='ball'&&bone(c?.bone)&&vector(c.point)&&
        (!rig||rig.bones[s.from].getObjectByName(c.bone)===rig.bones[c.bone]),path+'.ballCenter')
    }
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
      if(j.response){
        const c=j.response
        const target=a=>j.swing?vector(a,-3.14,3.14):valid(a,-3.14,3.14)
        check(r.protection && valid(c.stiffness,0,5000)&&valid(c.damping,0,500)&&
          valid(c.torque,0,j.torque)&&target(c.start)&&target(c.yieldTo),path+'.response')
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
      (s.heel===undefined || Array.isArray(s.heel)&&s.heel.length===5&&s.heel.every(v=>valid(v,0,.5))) &&
      (s.rocker===undefined || Array.isArray(s.rocker)&&s.rocker.length===13&&s.rocker.every(v=>valid(v,0,.5))) &&
      valid(s.plane,0,1.4) && valid(s.reach,.01,2) && valid(s.minBend,.005,2) &&
      valid(s.maxBend,s.minBend,3.1),'supports['+i+']')
    check(!r.segments.find(p=>p.from===b).joint?.swing,'support hinge')
    tips.add(c)
  }
  if(r.recovery?.contactTransfer){
    const get=id=>r.segments.find(s=>s.id===id)
    const root=r.segments[0],chest=get(r.protection?.counterpart)
    check(chest?.parent===root.id&&r.supports.length===2,'contact transfer trunk')
    const owned=new Set([root,chest])
    function chain(tip,parent){
      const mid=get(tip?.parent),base=get(mid?.parent)
      check(base?.parent===parent.id,'contact transfer chain')
      for(const s of [tip,mid,base]){
        check(!owned.has(s),'contact transfer overlap')
        owned.add(s)
      }
    }
    for(const s of r.supports)chain(r.segments.find(p=>p.from===s.bones[2]),root)
    const tips=r.protection.contact.filter(id=>r.protection.contact.includes(get(id).parent))
    check(tips.length===2,'contact transfer pair')
    for(const tip of tips)chain(get(tip),chest)
    check(r.segments.every(s=>owned.has(s)||s.parent===chest.id),'contact transfer accessory')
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
  const anatomy=rig.source?.recipe?rig.source.physics:null
  const r=base('pelvis','spine_01')
  segment(r,'pelvis','neck_01',null,30,.16)
  const neck=segment(r,'neck_01',up().multiplyScalar(anatomy?anatomy.height-anatomy.landmarks.neck_01[1]:.225).applyQuaternion(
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
      const sole=!arm&&anatomy?.soles?.[side]
      const point=sole?origin.set(sole.x,sole.floor,(sole.toe+sole.heel)/2).applyMatrix4(inverse).toArray():arm?[0,0,-.035]:origin.setY(soleHeight(mesh,[c,id('ball')])).setZ(0).applyMatrix4(inverse).toArray()
      segment(r,a,b,r.root,arm?2.5:7,arm?.046:.076,[1,0,0],-2,2)
      segment(r,b,c,a,arm?1.7:4,arm?.04:.056,[sign,0,0],arm?-.4:.01,2.65)
      segment(r,c,arm?id('middle_01'):id('ball'),b,arm?.7:1.15,arm?.036:.044,[1,0,0],-.85,.85)
      if (!arm || hands) patch(r,bones,point,normal,sign,sole?sole.radius:arm?.035:.055)
      if(sole)r.supports.at(-1).halfLength=(sole.toe-sole.heel)/2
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
  const measured=anatomy?.segments
  if(measured)for(const segment of r.segments){
    const m=measured[segment.from]
    if(m){segment.mass=m.mass;segment.radius=m.radius}
    if(segment.joint){
      // Geometric similarity to the 1.83 m bind pose. Muscle area × lever
      // gives L³, gravitational stiffness L⁴ and sqrt(stiffness × inertia) L⁴·⁵.
      const length=anatomy.height/1.83
      const j=segment.joint
      j.torque*=length**3
      j.stiffness=Math.min(5000,j.stiffness*length**4)
      j.damping*=length**4.5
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

// Optional human anatomical mapping for the same v1 controller. The lease
// owns this derivative. Keep the author's dimensions and total mass.
export function protectiveBody(recipe){
  const r=structuredClone(recipe)
  const byBone=name=>r.segments.find(s=>s.from===name)
  const hip=byBone('pelvis'), neck=byBone('neck_01')
  if(!hip||hip.to!=='neck_01'||!neck||byBone('spine_02'))throw Error('Incompatible trunk mapping')
  const split=hip.mass*.56
  hip.mass-=split
  hip.to='spine_02'
  const chest=segment(r,'spine_02','neck_01',hip.id,split,hip.radius,[1,0,0],-.28,.52)
  r.segments.splice(1,0,r.segments.pop())
  neck.parent=chest.id
  r.protection={counterpart:chest.id,direction:[0,0,1],latency:.108,rise:.245,release:.24,timeout:1.35,contact:[]}
  // Muscle recruitment changes the motor targets only. After contact the
  // protective chain yields, then loses drive as load transfers to the ground.
  const reflex=(part,start,yieldTo,k,d,limit)=>{
    if(part.joint.swing && typeof start==='number'){start=[start,0,0];yieldTo=[yieldTo,0,0]}
    part.joint.response={start,yieldTo,stiffness:k,damping:d,torque:Math.min(limit,part.joint.torque)}
  }
  reflex(chest,.26,.32,350,34,78)
  reflex(neck,-.24,.14,65,6,14)
  for(const side of ['l','r']){
    const limb=name=>byBone(name+'_'+side)
    const arm=limb('upperarm'), fore=limb('lowerarm'),hand=limb('hand')
    const sign=side==='l'?1:-1
    arm.parent=chest.id
    arm.joint.swing=[[-.72,.72],[-.78,.78]]
    fore.joint.min=-1.56
    fore.joint.max=.48
    reflex(arm,[-1.55,sign*.04,sign*.21],[-.83,sign*.12,sign*.33],185,13,142)
    reflex(fore,-.34,-1.08,48,4,21)
    reflex(hand,-.43,-.54,9,.85,4)
    reflex(limb('thigh'),-.2,-.42,165,14,55)
    reflex(limb('calf'),.37,.75,110,9,36)
    r.protection.contact.push(hand.id,fore.id)
  }
  return r
}
