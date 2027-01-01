import {Quaternion,Vector3} from 'three'
import {clamp} from '../physics.js'

const V=()=>new Vector3()
const mix=(a,b,t)=>a+(b-a)*t
const approach=(a,b,delta)=>a+clamp(b-a,-delta,delta)

// One set of targets for the existing driveAxis rows. Gravity in the
// shoulder frame changes throughout a roll. A probe can redirect a hand
// but cannot authorize extension, which requires measured reactions.
export function riseFeedback({groups,guard,basis,surfaces,gravity,scale,dt,weight}){
  const root=groups.root[0],trunk=groups.trunk[0],feet=groups.sole
  const front=V().fromArray(guard.direction)
  const side=V().crossVectors(V().set(0,1,0),front)
  const arms=groups.palm.map(palm=>{
    const elbow=palm.parent,shoulder=elbow.parent
    const rest=palm.center.clone().sub(shoulder.a).normalize().applyQuaternion(basis.clone().invert())
    return {palm,elbow,shoulder,rest,length:shoulder.length+elbow.length+palm.length*.5}
  })
  const support=p=>p.loaded
  let face,fold,press,stand,tuck,shift,lead,replans,effort,stage,previous,blocked,deficit
  function reset(){
    face=lead=1
    fold=press=stand=tuck=shift=replans=effort=deficit=0
    stage='brace'
    previous=null
    blocked=false
  }
  reset()
  let current
  function update(f,height){
    current=f
    const rotation=new Quaternion().copy(trunk.body.rotation())
    const inv=rotation.clone().invert()
    const ventral=front.clone().applyQuaternion(rotation)
    const transverse=side.clone().applyQuaternion(rotation)
    const prone=-ventral.y
    if(!previous||Math.abs(prone)>.45)face=prone>=0?1:-1
    if(!previous)lead=transverse.y>0?1:-1
    const feetOn=feet.filter(support)
    const armLoad=arms.reduce((s,a)=>s+a.palm.normal+a.elbow.normal,0)
    const head=groups.head?.some(support)
    const low=root.loaded||groups.hip.some(support)||groups.knee.some(support)
    const upper=head||trunk.loaded
    const base=f.base.pressure
    const capture=V().copy(f.center)
    if(feetOn.length)capture.addScaledVector(f.velocity,Math.sqrt(Math.max(0,capture.y-base.y)/gravity))
    const lean=feetOn.length?capture.sub(base).setY(0).length()/height:1
    const bilateral=feetOn.length===feet.length&&!low&&!upper
    const ready=bilateral&&lean<.20&&f.tilt<1.04&&f.velocity.length()<.8*scale
    // Only unload arms once the projected mass has reached the feet.
    const supported=armLoad>.04*weight||low||feetOn.length>0
    const push=supported&&(armLoad>0||!upper)
    press=approach(press,push?1:0,dt*1.75)
    const gather=push&&(!upper||armLoad>.16*weight)&&(face<0||f.tilt<1.31)
    fold=approach(fold,gather?1:0,dt*1.45)
    const trailing=feetOn.length&&lean>.16
    tuck=approach(tuck,fold>.8&&trailing?1:0,dt*1.8)
    stand=approach(stand,ready?1:0,dt*(ready?.92:1.6))
    stage=ready?stand>=1?'settle-up':'extend':feetOn.length&&fold>.6?'transfer':gather?'gather':push?'press':'brace'
    deficit=lean+Math.min(2,f.tilt)+Number(!!upper)+Number(low)
    // Accumulate *unsuccessful motor demand*, not elapsed pose time.
    // A change of loading or actual progress invalidates that evidence.
    const signature=[...f.loaded.values()].filter(p=>p.ns>.025*weight*dt).map(p=>p.id).sort().join('|')
    if(previous&&signature===previous.signature&&deficit>=previous.best-.035&&
      f.velocity.length()<.08*scale&&f.spin<1.6&&!ready){
      const demand=f.joints.reduce((sum,j)=>sum+j.effort,0)
      effort+=dt*demand/(weight*height)
    }else{
      previous={signature,best:deficit}
      effort=0
    }
    if(effort>.16){
      if(replans>=3)blocked=true
      else{
        // Free the lighter arm, draw up that knee, then try the other
        // diagonal. Preserve the planted side and the original lease.
        lead=replans?-lead:arms.reduce((a,b)=>a.palm.normal+a.elbow.normal<b.palm.normal+b.elbow.normal?a:b).shoulder.sign
        replans++
        previous=null
      }
      effort=0
    }
    shift=approach(shift,ready||!replans?0:lead,dt*2.4)
    if(blocked)stage='blocked'
    for(const {palm,elbow,shoulder,rest,length} of arms){
      const origin=shoulder.anchor.clone().applyQuaternion(rotation).add(trunk.body.translation())
      const lane=origin.clone().addScaledVector(transverse,shift*.15*scale)
      lane.y=origin.y
      const hit=surfaces.sample(lane,Math.min(10,1.6*length),.10*scale)
      const direction=hit&&hit.normal.y>=.55?V().copy(hit.point).sub(origin).normalize():V().set(0,-1,0)
      const target=new Quaternion().setFromUnitVectors(rest,direction.applyQuaternion(inv))
      const free=Math.max(0,shift*shoulder.sign)
      shoulder.pitch=clamp(2*Math.atan2(target.x,target.w)+(face>0?.45:.14-.25*tuck)-free*.53,-1.96,1.4)
      shoulder.roll=clamp(2*Math.asin(clamp(target.z,-1,1))+shoulder.sign*(.12+.36*free),-.62,.62)
      elbow.flex=mix(1.06,face>0?.08:-.2,press)+free*.62
      if(head&&palm.loaded)elbow.flex=Math.min(.15,elbow.flex)
    }
  }
  function goal(p,i){
    const supine=face<0
    const side=shift*p.sign
    switch(p.role){
      case 'head':return [i?0:supine?.42:-.32,1]
      case 'trunk':return [supine?.52:-.28,2.6]
      case 'shoulder':return [i===0?p.pitch:i===2?p.roll:0,5]
      case 'elbow':return [p.flex,5]
      case 'palm':return [supine?.22:-.46,3]
      case 'hip':return [(supine?mix(-.86,-1.30,fold)-.65*tuck:mix(-.72,-1.94,fold))-.45*side,2.5]
      case 'knee':return [mix(supine?1.1:1.72,2.38,fold)+.26*tuck+.52*side-p.rest,2.5]
      case 'sole':return [mix(supine?.22:-.45,-.32,fold)-.45*tuck-.13*side,3]
    }
  }
  function moment(p,m){
    // Map a desired compressive reaction to a joint moment via J^T.
    // Only the PD request is changed. The solver chooses actual loads.
    if(face<0||p.role!=='shoulder'&&p.role!=='elbow'&&p.role!=='trunk')return 0
    const origin=p.anchor.clone().applyQuaternion(new Quaternion().copy(p.parent.body.rotation())).add(p.parent.body.translation())
    const axis=m.axis.clone().applyQuaternion(new Quaternion().copy(p.parent.body.rotation()))
    let torque=0
    for(const {palm,elbow,shoulder} of arms){
      if(p!==trunk&&p!==shoulder&&p!==elbow)continue
      const patch=current.loaded.get(palm.s.id)??current.loaded.get(elbow.s.id)
      if(!patch)continue
      const radius=V().copy(patch.point).sub(origin)
      torque-=radius.cross(patch.normal).dot(axis)*weight*.34*(1-stand)
    }
    return torque
  }
  return {reset,update,goal,moment,get blocked(){return blocked},
    status:()=>({stage,face,stand,tuck,replans,shift,deficit,blocked})}
}
