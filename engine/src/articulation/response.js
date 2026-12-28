import { Vector3, Quaternion } from 'three'
import { clamp } from '../physics.js'
import { driveAxis } from './motors.js'

const V=()=>new Vector3()
const Q=()=>new Quaternion()
const smooth=x=>(x=clamp(x,0,1),x*x*(3-2*x))
const mix=(a,b,t)=>a+(b-a)*t

// A policy on top of the same joint motors, active only for the opted-in
// protective anatomy. Use anatomical responsibilities, not bone names.
export function contactResponse(r,parts,basis,dt,scale,gravity,surfaces){
  const guard=r.protection
  const root=parts[0],chest=parts.find(p=>p.s.id===guard.counterpart)
  const weight=parts.reduce((w,p)=>w+p.s.mass,0)*gravity
  const forward=V().fromArray(guard.direction).applyQuaternion(basis)
  const side=V().crossVectors(V().set(0,1,0),forward)
  const groups={}
  function role(p,name){
    p.role=name
    ;(groups[name]??=[]).push(p)
  }
  role(root,'root')
  role(chest,'trunk')
  for(const p of parts){
    if(p.pad){
      role(p,'sole')
      role(p.parent,'knee')
      role(p.parent.parent,'hip')
    }
    if(guard.contact.includes(p.s.id)&&guard.contact.includes(p.parent?.s.id)){
      role(p,'palm')
      role(p.parent,'elbow')
      role(p.parent.parent,'shoulder')
    }
  }
  for(const p of parts)if(!p.role)role(p,'head')
  const reach=Math.min(...groups.sole.map(p=>p.pad.halfLength??p.pad.radius))*scale
  // Nominal K and D at engagement (N m/rad, N m s/rad). Authored
  // joint gains and demand budgets are hard ceilings on these requests.
  const phase={hip:[640,48],knee:[460,34],sole:[160,12],trunk:[620,48],head:[95,7],
    shoulder:[165,12],elbow:[62,5],palm:[12,1]}
  for(const p of parts)if(p.joint){
    const [k,d]=phase[p.role]
    p.tone={...p.s.joint,stiffness:k,damping:d}
    p.sign=Math.sign(p.center.clone().sub(root.center).dot(side))
  }
  let assistNm=0,state,age=0,loss=false,bend=0,recruit=0,shock=0,touch=-1,land=-1
  let direction=0,lateral=0,stage='balance',held=0,progress=0,face=1
  const support=new Set()
  function impact(impulse){
    age=shock=recruit=bend=held=progress=tuck=stand=loadToe=0
    face=1
    touch=land=-1
    stage='balance'
    const v=V().copy(impulse)
    direction=v.dot(forward)/Math.max(.01,v.length())
    lateral=v.dot(side)/Math.max(.01,v.length())
    loss=false
  }
  let riseSide=side,riseForward=forward
  function begin(prone){
    loadToe=tuck=0
    stage='brace'
    held=progress=fold=stand=travel=recoil=0
    stageTime=0
    face=V().copy(forward).applyQuaternion(basis.clone().invert()).applyQuaternion(prone).y<0?1:-1
    riseSide=side
    riseForward=forward
    // Supine recovery after an oblique fall. If the initial heading
    // would exhaust both knee cones, use the pelvis' resting transverse
    // axis for the press. Leave one cone of rotation toward the host.
    if(face<0){
      const horizontal=side.clone().applyQuaternion(basis.clone().invert()).applyQuaternion(prone).setY(0).normalize()
      const angle=side.angleTo(horizontal)
      const cone=r.supports.reduce((sum,p)=>sum+p.plane,0)
      if(horizontal.lengthSq()>.99&&angle>cone){
        horizontal.applyAxisAngle(V().set(0,1,0),Math.sign(horizontal.dot(forward))*cone*.5)
        riseSide=horizontal
        riseForward=V().crossVectors(horizontal,V().set(0,1,0))
      }
    }
  }
  function update(f,current,height){
    assistNm=0
    age+=dt
    state=current
    if(!f)return
    support.clear()
    for(const p of parts)p.loaded=false
    for(const c of f.contacts){
      const p=parts.find(p=>p.s.id===c.id)
      if(!p||c.signed>.002)continue
      support.add(p.role)
      p.loaded=true
    }
    if(current==='rising'){rise(f,height);return}
    if(!loss&&(f.margin<-.115*scale||f.tilt>.36||current==='falling'))loss=true
    if(!loss)return
    for(const p of groups.palm){
      const closing=-p.body.linvel().y
      const floor=closing>0&&!p.loaded&&land<0?surfaces.sample(p.body.translation(),Math.min(10,p.radius+closing*guard.latency),.05*scale):null
      // Sweep at least one tick of approach. Fast hands cross more
      // than a radius between samples. Speculation adds no collision skin.
      const sweep=floor?clamp(closing*dt,p.radius,Math.max(p.radius,p.length)):p.radius
      if(sweep!==(p.sweep??p.radius)){
        p.body.setSoftCcdPrediction(sweep)
        p.sweep=sweep
      }
      p.arrival=floor?(floor.gap-p.radius)/closing:Infinity
    }
    if(touch<0&&(support.has('palm')||support.has('elbow')))touch=age
    if(land<0&&(support.has('root')||support.has('trunk')||support.has('head')))land=age
    // A sprawled body can come to rest across a ledge on the shoulder
    // and thigh without the chest touching. Require sustained real load.
    if(land<0&&touch>=0&&age-touch>guard.timeout&&support.has('shoulder')&&
      (support.has('hip')||support.has('knee')))land=age
    const yieldAt=touch<0?guard.timeout:Math.min(guard.timeout,touch)
    bend=smooth((age-yieldAt)/guard.release)
    recruit=smooth((age-guard.latency)/guard.rise)
    shock=land<0?0:smooth((age-land)/.6)
    stage=current==='resting'?'rest':land>=0?'settle':touch>=0?'yield':'protect'
  }
  let loadToe=0,tuck=0,travel=0,fold=0,recoil=0,stand=0,stageTime=0
  function transition(next){stage=next;stageTime=0}
  function rise(f,height){
    held+=dt
    stageTime+=dt
    const ramp=(r.recovery.ramp??.75)/.75
    progress=smooth(held/((face<0 ? 1.2:.42)*ramp))
    const active=parts.filter(p=>p.loaded&&['palm','elbow','knee','sole'].includes(p.role))
    const hands=support.has('palm')||support.has('elbow')
    const feet=groups.sole.filter(p=>p.loaded).length
    const low=support.has('root')||support.has('hip')||support.has('knee')
    const upper=support.has('head')||support.has('trunk')
    // Edge of the actual loaded base. As in the host's capture
    // margin, project velocity over one inverted-pendulum time constant.
    // A temporary loss of hip contact is not yet permission to extend.
    const trailAtLoad=feet?f.base.pressure.clone().sub(f.center)
      .addScaledVector(f.velocity,-Math.sqrt(Math.max(0,f.center.y-f.base.pressure.y)/gravity)).dot(riseForward):0
    // Still seated after two transfer intervals? Shorten the lever,
    // tuck the heels under the knees and free the hip to pitch over them.
    // Nothing resets the recovery clock or supplies translational force.
    if(face<0&&stage==='transfer'&&stageTime>1.4&&trailAtLoad>reach){
      tuck=Math.min(1,tuck+dt/.48)
    }
    // In prone recovery from a straighter stance the body can instead
    // outrun the toes. Flex hip and ankle to draw the base underneath it.
    if(stage==='transfer'&&face>0&&stageTime>=.69&&feet&&trailAtLoad < -reach){
      loadToe=Math.min(1,loadToe+dt/.38)
    }
    if(stage==='brace'&&held>=(face<0 ? .32:.15)&&(hands||(!upper&&low)))transition('press')
    if(stage==='press'){
      travel=smooth(stageTime/.66)
      if(!upper&&stageTime>=.35&&(feet||low))transition('gather')
    }
    if(stage==='gather'){
      travel=Math.max(travel,smooth((stageTime+.35)/.66))
      fold=smooth(stageTime/.78)
      if(stageTime>=.52&&feet&&!upper)transition('transfer')
    }
    if(stage==='transfer'){
      travel=1
      fold=Math.max(fold,smooth((stageTime+.52)/.78))
      recoil=smooth(stageTime/.65)
      if(trailAtLoad*face>-reach&&stageTime>=.69&&feet===2&&!low&&f.tilt<1.05&&f.velocity.length()<.8*scale)transition('extend')
    }
    if(stage==='extend'){
      recoil=1
      if(feet&&!low)stand=Math.min(1,stand+dt/1.10)
      if(stand>=1)transition('settle-up')
    }
    if(!active.length)return
    const normal=V().set(0,1,0)
    // A seated subject must bring the mass over the feet before
    // straightening. Bias forward only while the capture point trails.
    const trail=face<0&&feet?f.base.pressure.clone().sub(f.center)
      .addScaledVector(f.velocity,-.22).dot(riseForward):0
    const lean=Math.atan2(clamp(trail,0,.35*height),height)
    const pitch=(face===1?mix(1.03,.69,fold):mix(-.38,.69+lean,fold))*(1-smooth(stand))
    const facing=side.clone().applyQuaternion(basis.clone().invert()).applyQuaternion(root.body.rotation()).setY(0).normalize()
    const aim=normal.clone().applyAxisAngle(riseSide,pitch)
    if(stand>0&&feet){
      const center=V()
      for(const p of groups.sole)if(p.loaded)center.add(p.body.translation())
      center.divideScalar(feet)
      // Taper trunk orientation into a balance correction. Use the capture
      // position, not the point at which the subject first fell.
      const error=center.sub(f.center).addScaledVector(f.velocity,-.22).setY(0)
      aim.addScaledVector(error.clampLength(0,height*.26),smooth(stand)*.8/height).normalize()
    }
    const cur=normal.clone().applyQuaternion(basis.clone().invert()).applyQuaternion(root.body.rotation())
    const diff=V().crossVectors(cur,aim)
    const ang=V().copy(root.body.angvel()).lerp(chest.body.angvel(),.35).projectOnPlane(cur)
    // Resist axial spin while the subject has a real contact lever.
    const yaw=V().crossVectors(facing,riseSide).y
    ang.y=root.body.angvel().y
    diff.y=yaw*.32
    const budget=active.reduce((sum,p)=>sum+p.parent.s.joint.torque,0)
    // Use the shorter lever of a seated torso until the feet take load.
    const limit=face<0?Math.min(budget,weight*height*mix(.32,.40,recoil)):budget
    // A second bound on the external balancing moment, independent of
    // how many contacts a compound limb can report. Even with all four
    // limbs loaded, allow at most 45% of weight times root height.
    const torque=diff.multiplyScalar(weight*height*3).addScaledVector(ang,-weight*.35)
      .clampLength(0,Math.min(limit,weight*height*.45)).multiplyScalar(progress*dt*r.control*r.recovery.strength)
    assistNm=torque.length()/dt
    chest.body.applyTorqueImpulse(torque.clone().multiplyScalar(.45),true)
    root.body.applyTorqueImpulse(torque.multiplyScalar(.55),true)
  }
  function goals(p,m,i){
    let goal=0,gain=1
    const supine=face<0
    switch(p.role){
      case 'head':goal=supine ? .42:-.32;break
      case 'trunk':goal=supine ? .48:mix(-.25,.12,fold);gain=2;break
      case 'shoulder':
        goal=i===0?(supine ? .72:mix(-.58,-1.1,travel)):i===2?p.sign*.20:0
        goal=mix(goal,i===0?-1.16:0,recoil)
        gain=1.75;break
      case 'elbow':goal=supine ? .36:mix(1.60,.28,travel);gain=3;break
      case 'palm':goal=-.7;gain=3;break
      case 'hip':goal=supine?mix(-1.15,-1.70,fold):mix(-.35,-1.77,fold);gain=2.5;break
      case 'knee':goal=mix(supine?1.2:1.36,2.35,fold)-p.rest;gain=2.5;break
      case 'sole':goal=mix(.15,-.62,fold);gain=3;break
    }
    if(p.s.joint.gather!=null){
      // A document describes the unloaded fold. Keep the same proportion
      // when adding compression under load. The measured hinge rest is local.
      const nominal={hip:-.75,knee:1.25,sole:-.44}[p.role]
      if(nominal!=null)goal=(goal+p.rest)*(p.s.joint.gather/nominal)-p.rest
    }
    if(loadToe>0&&(p.role==='hip'||p.role==='sole'))goal=mix(goal,p.s.joint.min,smooth(loadToe))
    if(tuck>0){
      // Release the deeper fold in the first third of extension.
      // Holding it into late stance pushes the mass beyond the toes.
      const weight=smooth(tuck)*(1-smooth(stand*3))
      if(p.role==='knee')goal=mix(goal,p.s.joint.max-p.rest,weight)
      if(p.role==='hip')goal+=.38*weight
      if(p.role==='sole')goal=mix(goal,p.s.joint.min,weight)
    }
    goal=mix(m.start,mix(goal,0,smooth(stand)),progress)
    return [goal,gain*(.08+.92*progress)]
  }
  function drive(p,m,i,angle,speed,value){
    const j=p.s.joint,a=p.role,t=p.tone
    const [k,d]=phase[a]
    let aim=value,stiff=k,damp=d,budget=j.torque
    if(state==='rising'){
      const [goal,gain]=goals(p,m,i)
      aim=goal
      stiff=k*gain
      damp=d*Math.sqrt(gain)
    }else if(loss){
      const arms=a==='shoulder'||a==='elbow'||a==='palm'
      const b=j.response
      const joint=x=>Array.isArray(x)?x[i]:x
      if(arms&&b){
        let target=mix(joint(b.start),joint(b.yieldTo),bend)
        if(direction<-.35)target=a==='shoulder'?(i===0 ? .66:i===2?p.sign*.38:0):0
        else if(Math.abs(lateral)>.4)target=a==='shoulder'?(i===0?-.76:i===2?p.sign*.55:0):0
        if(direction>.5&&a==='shoulder'&&i===0)target=mix(-1.32,-.64,bend)
        if(a==='elbow'&&direction<.5)target=.45
        aim=mix(value,target,recruit)
        stiff=mix(k,b.stiffness,recruit)*(1-.57*bend)
        damp=b.damping*(1+.7*bend)
        budget=b.torque
        if(a==='palm'&&!p.loaded&&land<0){
          // Increase wrist damping only within one reflex interval of
          // the surface directly under the hand.
          const arrival=p.arrival??Infinity
          const brace=p.parent.loaded?1-bend:smooth(1-arrival/guard.latency)
          damp+=brace*3
          budget=Math.min(j.torque,budget*(1+2*brace))
        }
        if(direction>.5&&a==='elbow'&&touch>=0){
          // Extensor co-contraction takes the first load, then releases it.
          const load=1-bend
          damp+=load*5
          budget=Math.min(j.torque,budget+load*24)
        }
      }else if(a==='trunk'||a==='head'){
        aim=mix(value,a==='head'?(direction>0?-.32:.35):.22,recruit)
        stiff=k*(1-.62*recruit)
      }else{
        aim=mix(value,a==='knee' ? .42-p.rest:a==='hip'?-.12:0,recruit)
        stiff=k*(1-.88*recruit)
        damp=d*(1-.6*recruit)
      }
      if(land>=0){
        stiff*=1-shock
        damp*=1-.65*shock
      }
      if(state==='resting')stiff=0
    }
    t.stiffness=Math.min(j.stiffness,stiff)
    t.damping=Math.min(j.damping,damp)
    const gain=r.control*(state==='rising'?r.recovery.strength:1)
    const effort=driveAxis(m,t,aim,angle,speed,gain,budget/(p.axes?3:1))
    if(i===0){p.k=m.k;p.d=m.d}
    return effort
  }
  return {impact,begin,update,drive,get committed(){return loss},get settled(){return land>=0&&age-land>.55},
    get strength(){return recruit*(1-bend)},status:()=>({stage,held,face,progress,assistNm,tuck,stand,loadToe,load:[...support]})}
}
