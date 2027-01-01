import {Quaternion,Vector3} from 'three'
import {clamp} from '../physics.js'

const V=()=>new Vector3()
const mix=(a,b,t)=>a+(b-a)*t
const approach=(a,b,delta)=>a+clamp(b-a,-delta,delta)

// One set of targets for the existing driveAxis rows. Gravity in the
// shoulder frame changes throughout a roll. A probe can redirect a hand
// but cannot authorize extension, which requires measured reactions.
export function riseFeedback({groups,guard,basis,surfaces,gravity,scale,dt,weight}){
  const pressUp=kneeTransfer({groups,scale,basis,weight,dt})
  let forwardRise,release
  const root=groups.root[0],trunk=groups.trunk[0],feet=groups.sole
  const front=V().fromArray(guard.direction)
  const side=V().crossVectors(V().set(0,1,0),front)
  const arms=groups.palm.map(palm=>{
    const elbow=palm.parent,shoulder=elbow.parent
    const rest=palm.center.clone().sub(shoulder.a).normalize().applyQuaternion(basis.clone().invert())
    return {palm,elbow,shoulder,rest,length:shoulder.length+elbow.length+palm.length*.5}
  })
  function lighterArm(){
    const load=a=>a.palm.normal+a.elbow.normal
    return arms.reduce((a,b)=>load(a)<load(b)?a:b).shoulder.sign
  }
  const support=p=>p.loaded
  let face,fold,press,stand,tuck,shift,lead,replans,effort,stage,previous,blocked,deficit
  function reset(){
    pressUp.reset()
    forwardRise=undefined
    release=0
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
    forwardRise??=prone>0
    if(forwardRise){
      pressUp.update(f)
      if(!pressUp.stalled)return
      // Lost the press while still on the ground. Return the same joints
      // to the existing diagonal reach, starting on the lighter side.
      forwardRise=false
      release=1
      replans++
      lead=lighterArm()
    }
    release=Math.max(0,release-dt*3)
    if(!previous||Math.abs(prone)>.45)face=prone>=0?1:-1
    if(!previous&&!replans)lead=transverse.y>0?1:-1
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
        lead=replans?-lead:lighterArm()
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
  function diagonal(p,i){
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
  function goal(p,m,i){
    if(forwardRise)return pressUp.goal(p,m,i)
    const next=diagonal(p,i)
    if(!release)return next
    const old=pressUp.goal(p,m,i)
    return [mix(next[0],old[0],release),mix(next[1],old[1],release)]
  }
  function moment(p,m){
    // Map a desired compressive reaction to a joint moment via J^T.
    // Only the PD request is changed. The solver chooses actual loads.
    if(forwardRise||face<0||p.role!=='shoulder'&&p.role!=='elbow'&&p.role!=='trunk')return 0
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
    return torque*(1-release)
  }
  return {reset,update,goal,moment,get pressing(){return !!forwardRise},
    get transferringLoad(){return forwardRise&&pressUp.transferringLoad},
    get blocked(){return blocked},
    status:()=>({stage,face,stand,tuck,replans,shift,deficit,blocked,...(forwardRise?pressUp.status():{})})}
}

// Press through the forearms, bring the knees under the pelvis, then
// rotate around the loaded knees. Rates bound command travel only.
// None of the transitions can be reached by advancing a clock.
function kneeTransfer({groups,scale,basis,weight,dt}){
  const root=groups.root[0],feet=groups.sole
  const arms=[...groups.elbow,...groups.palm]
  const legs=feet.map(foot=>{
    const knee=foot.parent,hip=knee.parent
    const thigh=hip.b.clone().sub(hip.a).applyQuaternion(basis.clone().invert())
    const n=V().set(0,1,0).applyQuaternion(foot.collider.rotation()).applyQuaternion(basis.clone().invert())
    return {foot,knee,hip,offset:Math.atan2(-thigh.z,-thigh.y),pitch:Math.atan2(n.z,n.y)}
  })
  // Nominal joint coordinates in radians, relative to the acquired rig
  // except for the absolute knee bend. Rates are fractions of full
  // recruitment per second. The last row is solved per leg below.
  const posture=(hip,knee,ankle,spine,reach,spread,elbow,wrist,neck,turn,rate)=>
    ({hip,knee,ankle,spine,reach,spread,elbow,wrist,neck,turn,rate})
  const targets={
    brace:posture(.219,.909,-.592,-.28,-1.46,-.105,1.291,.156,.055,.126,2.4),
    gather:posture(-2,2.64,-.797,.354,-1.622,-.03,-.167,.147,-.208,-.24,1/.35),
    kneel:posture(-.802,2.609,-.85,-.144,-.051,.187,.374,-.539,-.284,-.229,3.53),
    transfer:posture(-1.217,2.55,-.413,-.085,-1.006,.546,.153,.113,-.051,-.248,5),
    extend:posture(-.894,1.849,-.29,.143,-1.523,.152,-.18,.585,.02,.281,3),
    'settle-up':posture(0,.74,0,0,-.32,.16,.08,0,0,0,1.25)
  }
  let stage,from,cmd,fraction,load,armLoad,lateral,error,resistance,legBearing,grip
  function reset(){
    stage='brace'
    fraction=load=armLoad=lateral=error=resistance=grip=0
    legBearing=false
    from=cmd=targets.brace
  }
  function update(f){
    const support=feet.filter(p=>p.loaded)
    const bilateral=support.length===feet.length&&f.loaded.size===feet.length
    grip=0
    for(const foot of support){
      const patch=f.loaded.get(foot.s.id)
      const n=patch.normal
      grip+=foot.normal*Math.max(0,patch.friction*n.y-Math.hypot(n.x,n.z))/weight
    }
    const legSupport=groups.hip.some(p=>p.loaded)||groups.knee.some(p=>p.loaded)
    function mean(role){
      let sum=0
      for(const j of f.joints)if(j.role===role)sum+=j.angle
      return sum/groups[role].length
    }
    const bend=mean('knee')
    const mid=V()
    for(const foot of feet)mid.addScaledVector(foot.body.translation(),1/feet.length)
    const across=V().set(1,0,0).applyQuaternion(root.body.rotation()).setY(0).normalize()
    const forward=across.clone().cross(V().set(0,1,0))
    const gap=f.center.clone().sub(mid).setY(0)
    // Project the mass over the new footprint through the initial
    // extension. The independent release check uses the solved height.
    const capture=gap.clone().addScaledVector(f.velocity,.36)
    lateral=capture.dot(across)/scale
    error=capture.dot(forward)/scale
    load=support.reduce((s,p)=>s+p.normal,0)/weight
    armLoad=arms.reduce((s,p)=>s+p.normal,0)/weight
    const enter=next=>{stage=next;from=cmd;fraction=0}
    switch(stage){
      case 'brace':
        if(fraction===1&&armLoad>.15&&Math.abs(f.velocity.y)<.03*scale&&mean('elbow')>.72)enter('gather')
        break
      case 'gather':
        if(bend>2.45&&(armLoad>.04||legSupport||load>.04)&&f.tilt<1.66)enter('kneel')
        break
      case 'kneel':
        legBearing||=legSupport
        if(legBearing&&f.tilt<.71&&bend>2.15)enter('transfer')
        break
      case 'transfer':
        if(bilateral&&grip>0&&load>.5&&f.tilt<.25&&gap.length()<.23*scale)enter('extend')
        break
      case 'extend':
        if(bilateral&&grip>0&&bend<2.3&&f.tilt<.42)enter('settle-up')
        break
    }
    // Static opposition after full recruitment and no useful sole load.
    // Any real movement clears the evidence of a trapped configuration.
    if(fraction===1&&load<.12&&f.loaded.size&&f.velocity.length()<.05*scale&&f.spin<1.2){
      resistance+=dt*f.joints.reduce((sum,j)=>sum+j.effort,0)/(weight*scale)
    }else resistance=0
    const target=targets[stage]
    fraction=Math.min(1,fraction+dt*target.rate)
    cmd={}
    for(const key in target)cmd[key]=mix(from[key],target[key],fraction)
    for(const {foot,knee,hip,offset,pitch} of legs){
      hip.command=cmd.hip
      knee.command=cmd.knee
      foot.command=cmd.ankle
      const extension=stage==='extend'||stage==='settle-up'
      if((stage==='transfer'||extension)&&load>.15){
        // Lengthen the leg on the side of the projected mass. Shorten
        // its partner symmetrically. Defer the ankle moment until the
        // advancing knee no longer shares its reaction with the shoe.
        const e=clamp(error,0,.3)
        const r=clamp(-hip.sign*lateral*.8,-.3,.3)
        const w=stage==='settle-up'?1-fraction:1
        hip.command+=w*(e-.5*r)
        knee.command+=w*r
        foot.command+=w*((extension?e*2.5:0)-.5*r)
      }
      if(stage!=='settle-up')continue
      const normal=f.loaded.get(foot.s.id)?.normal
      const slope=normal?Math.atan2(normal.dot(forward),normal.y):0
      const k=target.knee+clamp(-hip.sign*lateral*1.8,-.25,.25)
      const lean=.04
      const h=-Math.atan2(knee.length*Math.sin(k),hip.length+knee.length*Math.cos(k))-offset-lean
      const a=slope-pitch-lean-h-(k-knee.rest)+clamp(4*error+.06,-.52,.52)
      hip.command=mix(from.hip,h,fraction)+(hip.command-cmd.hip)
      knee.command=mix(from.knee,k,fraction)+(knee.command-cmd.knee)
      foot.command=mix(from.ankle,a,fraction)+(foot.command-cmd.ankle)
    }
  }
  function goal(p,m,i){
    let angle,tone
    switch(p.role){
      case 'head':angle=i?0:cmd.neck;tone=1.7;break
      case 'hip':angle=p.command;tone=3;break
      case 'knee':angle=p.command-p.rest;tone=3.4;break
      case 'sole':angle=p.command;tone=5;break
      case 'trunk':angle=cmd.spine;tone=3;break
      case 'shoulder':angle=i===0?cmd.reach:p.sign*(i===1?cmd.turn:cmd.spread);tone=7;break
      case 'elbow':angle=cmd.elbow;tone=8;break
      case 'palm':angle=cmd.wrist;tone=8;break
    }
    return stage==='brace'?[mix(m.start,angle,fraction),mix(.12,tone,fraction)]:[angle,tone]
  }
  return {reset,update,goal,
    get stalled(){return resistance>.16},
    get transferringLoad(){return stage==='transfer'||stage==='extend'||stage==='settle-up'},
    status:()=>({stage,armLoad,soleLoad:load,error,lateral,grip,legBearing,stand:stage==='settle-up'?fraction:0})}
}
