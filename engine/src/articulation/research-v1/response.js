import { Vector3, Quaternion } from 'three'
import { clamp } from '../../physics.js'
import { shoulderIntent } from './arm-reach.js'
import { driveAxis } from '../motors.js'
import { loadedSole, soleReaction } from './reaction.js'
import { supportBase } from './support.js'

const V=()=>new Vector3()
const Q=()=>new Quaternion()
const smooth=x=>(x=clamp(x,0,1),x*x*(3-2*x))
const mix=(a,b,t)=>a+(b-a)*t
const hipPitch=(hip,knee,bend)=>-Math.atan2(knee.length*Math.sin(bend),hip.length+knee.length*Math.cos(bend))

// Use the same 2 mm solver tolerance on both sides of the floor.
// A speculative point alone cannot establish a trapped toe.
function seatedPatch(f,p,trapped,slope){
  let distance=Infinity
  for(const c of f.contacts)if(c.id===p.s.id)distance=Math.min(distance,c.signed)
  return distance>=-.002&&distance<=(trapped?0:.002)&&
    f.reactions.some(row=>row.id===p.s.id&&loadedSole(row,slope)&&
      row.patch.signed>=-.002&&row.patch.signed<=(trapped?0:.002)&&
      row.patch.solverGap<=(trapped?0:.002))
}

function landingGap(p,surfaces,slope,scale){
  const q=Q().copy(p.collider.rotation()),h=p.collider.halfExtents(),at=p.collider.translation()
  const range=Math.min(10,p.pad.reach*scale)
  let gap=Infinity
  for(const x of [-h.x,h.x])for(const z of [-h.z,h.z]){
    const point=V().set(x,-h.y,z).applyQuaternion(q).add(at)
    const floor=surfaces.sampleFootprint(point,range,p.radius)
    if(floor&&floor.normal.y>=slope)gap=Math.min(gap,floor.gap)
  }
  return Number.isFinite(gap)?gap:null
}

// A policy on top of the same joint motors, active only for the opted-in
// protective anatomy. Use anatomical responsibilities, not bone names.
export function contactResponse(r,parts,basis,dt,scale,gravity,surfaces,send,probe,motor){
  const guard=r.protection
  const byId=new Map(parts.map(p=>[p.s.id,p]))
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
  // A stride is an acquisition pose, not a stance to restore. Keep
  // the native anchors and limits. Recompute a supported squat from
  // link lengths, the sampled knee bend and the actual sole normals.
  // At mid-stride both feet can trail the mass together, even with very
  // little separation. Test the sagittal footprint at acquisition too.
  const massCenter=V()
  let total=0
  for(const p of parts){
    const mass=p.body.mass()
    total+=mass
    massCenter.addScaledVector(p.body.worldCom(),mass)
  }
  massCenter.divideScalar(total)
  const offsets=groups.sole.map(p=>p.center.clone().sub(massCenter).dot(forward))
  // During a stop the heels can be close together but both behind the
  // trunk. Check the base under the mass, not the most forward toe
  // regardless of its lateral offset. Use the existing stride home and
  // braking in this case too. This measurement never grants support.
  const behind=r.recovery.bilateralReplant&&offsets.every(d=>d<0)&&
    massCenter.clone().sub(supportBase(massCenter,groups.sole.map(p=>({
      point:p.center,radius:p.pad.radius*scale
    }))).pressure).dot(forward)>reach
  const staggered=behind||Math.max(...offsets)-Math.min(...offsets)>reach
  const trailing=groups.sole.every((p,i)=>offsets[i] < -(p.pad.halfLength??p.pad.radius)*scale)
  let split=staggered
  if(staggered||trailing){
    const bend=Math.max(...groups.knee.map(k=>k.rest))
    for(const foot of groups.sole){
      const knee=foot.parent,hip=knee.parent
      const thigh=hip.b.clone().sub(hip.a)
      const pitch=Math.atan2(-thigh.dot(forward),-thigh.y)
      const vertical=hipPitch(hip,knee,bend)
      const normal=V().fromArray(foot.pad.normal).transformDirection(foot.bone.matrixWorld)
      hip.home=vertical-pitch
      knee.home=bend-knee.rest
      foot.home=-Math.atan2(normal.dot(forward),normal.y)-hip.home-knee.home
    }
  }
  let assistNm=0,state,age=0,loss=false,bend=0,recruit=0,shock=0,touch=-1,land=-1
  let direction=0,lateral=0,stage='balance',held=0,progress=0,face=1
  const support=new Set()
  function impact(impulse){
    lead=null
    separate=unsupported=0
    freeLeg=null
    age=shock=recruit=bend=held=progress=tuck=stand=loadToe=replant=0
    face=1
    touch=land=-1
    stage='balance'
    const v=V().copy(impulse)
    direction=v.dot(forward)/Math.max(.01,v.length())
    lateral=v.dot(side)/Math.max(.01,v.length())
    loss=false
  }
  let riseSide=side,riseForward=forward,initialPose
  let lost=0,restarts=0,pressStart=0,replant=0,suspended=0,unroll=0
  function begin(prone,retry=false){
    if(!retry)restarts=0
    lead=null
    separate=unsupported=0
    freeLeg=null
    balance=recenter=edge=lost=0
    loadToe=tuck=replant=suspended=unroll=0
    for(const p of parts)p.reachAngle=0
    for(const knee of groups.knee)knee.lower=0
    stage='brace'
    if(!retry)held=0
    pressStart=held
    progress=fold=stand=travel=recoil=0
    stageTime=0
    face=V().copy(forward).applyQuaternion(basis.clone().invert()).applyQuaternion(prone).y<0?1:-1
    if(retry)orient(prone)
    else initialPose=prone
  }
  function orient(prone){
    riseSide=side
    riseForward=forward
    // Supine recovery after an oblique fall. If the initial heading
    // would exhaust both knee cones, use the pelvis' resting transverse
    // axis for the press. Leave one cone of rotation toward the host.
    if(face<0||split){
      const horizontal=side.clone().applyQuaternion(basis.clone().invert()).applyQuaternion(prone).setY(0).normalize()
      const angle=side.angleTo(horizontal)
      const cone=r.supports.reduce((sum,p)=>sum+p.plane,0)
      if(horizontal.lengthSq()>.99&&(angle>cone)){
        if(face<0||!split)horizontal.applyAxisAngle(V().set(0,1,0),Math.sign(horizontal.dot(forward))*cone*.5)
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
    for(const p of parts){p.loaded=false;p.normal=0}
    for(const row of f.reactions){
      const p=byId.get(row.id)
      if(current==='rising'&&p?.pad&&r.recovery.bilateralReplant&&!soleReaction(row))continue
      if(p)p.normal+=row.ns/dt
    }
    for(const c of f.contacts){
      const p=byId.get(c.id)
      if(!p||c.signed>.002||(current==='rising'&&!p.normal))continue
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
  let lead=null,separate=0,freeLeg=null,unsupported=0
  let balance=0,recenter=0,edge=0,loadToe=0,tuck=0,travel=0,fold=0,recoil=0,stand=0,stageTime=0
  // The two ways of gathering the feet share the existing anatomical
  // release and recruitment rate. Neither changes the recovery budget.
  const seekAngle=.55, seekDelay=.28, foldTime=.78, tuckTime=.68, hipRelease=.38
  function transition(next){stage=next;stageTime=0}
  function adjustLength(p,change,budget){
    const knee=p.parent,hip=knee.parent
    const a=hip.length,b=knee.length
    const rest=knee.rest+(split?knee.home:0)
    const bend=rest+knee.reachAngle
    const length=t=>Math.sqrt(a*a+b*b+2*a*b*Math.cos(t))
    const goal=length(bend)+change
    const target=Math.acos(clamp((goal*goal-a*a-b*b)/(2*a*b),-1,1))
    const limited=clamp(target,Math.max(knee.s.joint.min,rest-seekAngle),Math.min(knee.s.joint.max,rest+seekAngle))
    const next=bend+clamp(limited-bend,-budget,budget)
    hip.reachAngle=hipPitch(hip,knee,next)-hipPitch(hip,knee,rest)
    knee.reachAngle=next-rest
    p.reachAngle=-knee.reachAngle-hip.reachAngle
    return length(next)-length(bend)
  }
  function rise(f,height){
    held+=dt
    stageTime+=dt
    const ramp=(r.recovery.ramp??.75)/.75
    progress=smooth((held-pressStart)/((face<0 ? 1.2:.42)*ramp))
    const feet=groups.sole.filter(p=>p.loaded).length
    // A foot can lose its tread after extension even if both legs
    // completed the first fold. Probe the four physical corners, not
    // the animation pivot. A sweep is a target, never a load.
    const free=r.recovery.loadFeedback&&stage==='settle-up'&&feet===1&&
      f.margin!=null&&f.margin<-.02*scale?groups.sole.find(p=>!p.loaded):null
    unsupported=free&&free===freeLeg?unsupported+dt:0
    freeLeg=free
    if(free&&unsupported>=seekDelay&&suspended<tuckTime){
      const pivot=groups.sole.find(p=>p.loaded)
      if(f.reactions.some(row=>row.id===pivot.s.id&&loadedSole(row,r.recovery.slope)&&row.patch.friction>0)){
        const gap=landingGap(free,surfaces,r.recovery.slope,scale)
        if(gap>0){
          // Extend the swing leg first. If little bend remains, flex
          // the supporting knee to lower the pelvis. Keep both ankles
          // over the same sagittal axis. Hold the angles on touchdown.
          const budget=seekAngle*2.5*dt
          const reach=adjustLength(free,gap,budget)
          adjustLength(pivot,-Math.max(0,gap-reach),budget)
        }
      }
    }
    // Let the unloaded leg reach for a second patch before committing.
    for(const p of groups.sole){
      const seek=stage==='transfer'&&feet===1&&!p.loaded&&stageTime>seekDelay
      p.parent.seekActive=seek
      const knee=p.parent,hip=knee.parent
      // Only follow through on a bilateral search. A brief load change
      // on a normal step or during the original transfer is not a stall.
      const settling=suspended>=tuckTime&&stage==='settle-up'&&stageTime>.5
      const lower=settling&&feet===1&&!p.loaded
      if(!settling||lower)knee.lower=clamp((knee.lower??0)+(seek||lower?dt:-dt)*2.5,0,1)
      // Lengthen the free leg underneath the hip, preserving sole pitch.
      // Hold the correction on contact instead of retracting on each hit.
      if(lower){
        const bend=knee.rest+(split?knee.home:0)
        const open=clamp(seekAngle*smooth(knee.lower),0,Math.max(0,bend-knee.s.joint.min))
        hip.reachAngle=hipPitch(hip,knee,bend-open)-hipPitch(hip,knee,bend)
        knee.reachAngle=-open
        p.reachAngle=open-hip.reachAngle
      }
    }
    const active=parts.filter(p=>p.loaded&&['palm','elbow','knee','sole'].includes(p.role))
    const hands=support.has('palm')||support.has('elbow')
    const low=support.has('root')||support.has('hip')||support.has('knee')
    const upper=support.has('head')||support.has('trunk')
    // Choose the stance once, from the measured supports at brace onset.
    // A prone push off the pelvis or legs needs a new squat when both
    // soles trailed the mass. A supine start gathers the heels instead.
    // A roll can change the press axis, not the acquisition geometry.
    if(initialPose){
      split=staggered||face>0&&trailing&&low
      orient(initialPose)
      initialPose=null
    }
    // If the body rolls back after losing the feet, remeasure the
    // posture instead of driving the old squat into a new support plane.
    lost=(upper||low&&(!feet||stand>.5&&f.tilt>1))&&['transfer','extend','settle-up'].includes(stage)?lost+dt:0
    if(lost>.24){
      for(const p of parts)if(p.joint){
        const current=f.joints.find(j=>j.id===p.s.id)
        if(p.axes)p.axes.forEach((m,i)=>{m.start=current.axes[i].angle})
        else p.start=current.angle-p.rest
      }
      restarts++
      begin(Q().copy(root.body.rotation()),true)
      return
    }
    // Edge of the actual loaded base. As in the host's capture
    // margin, project velocity over one inverted-pendulum time constant.
    // A temporary loss of hip contact is not yet permission to extend.
    const trailAtLoad=feet?f.base.pressure.clone().sub(f.center)
      .addScaledVector(f.velocity,-Math.sqrt(Math.max(0,f.center.y-f.base.pressure.y)/gravity)).dot(riseForward):0
    // Still seated after two transfer intervals? Shorten the lever,
    // tuck the heels under the knees and free the hip to pitch over them.
    // Nothing resets the recovery clock or supplies translational force.
    if(face<0&&stage==='transfer'&&stageTime>.46&&trailAtLoad>reach){
      tuck=Math.min(1,tuck+dt/tuckTime)
    }
    // In prone recovery from a straighter stance the body can instead
    // outrun the toes. Flex hip and ankle to draw the base underneath it.
    // If flexion is exhausted with both feet under load, unfold
    // the trunk to bring the capture point back from beyond the toes.
    if(stage==='transfer'&&face>0&&stageTime>=.69&&feet&&trailAtLoad < -reach){
      if(loadToe>=1&&feet===2)recenter=Math.min(1,recenter+dt/.7)
      loadToe=Math.min(1,loadToe+dt/.38)
    }
    if(stage==='transfer'&&r.recovery.bilateralReplant&&!lead&&groups.sole.length===2){
      const [a,b]=groups.sole,d=f.deepest
      const ready=tuck===1&&feet===2&&trailAtLoad>reach&&d?.own&&d.signed<0
      if(ready||probe?.read){
        const pair=(p,q)=>!!(d?.own&&d.signed<0&&
          (d.a===p.s.id&&d.b===q.s.id||d.b===p.s.id&&d.a===q.s.id))
        const solesJam=pair(a,b)
        const pinned=pair(a,b.parent)?a:pair(b,a.parent)?b:null
        // A shank can trap the opposite shoe. Opening the shank side
        // wedges it further. Wait until the trapped shoe is the light
        // one, in compression, and the pivot has real fixed support.
        const light=a.normal<b.normal?a:b
        const shinJam=pinned===light&&a.normal!==b.normal&&groups.sole.every(p=>seatedPatch(f,p,p===pinned,r.recovery.slope))
        if(probe?.read){
          const soles=groups.sole.map(p=>({
            id:p.s.id,normal:p.normal,loaded:p.loaded,
            signed:f.contacts.filter(c=>c.id===p.s.id).map(c=>c.signed),
            fixed:f.reactions.some(row=>row.id===p.s.id&&loadedSole(row,r.recovery.slope)),
            seated:seatedPatch(f,p,p===pinned,r.recovery.slope)
          }))
          probe.read('releaseGate',{stageTime,tuck,feet,face,reach,trailAtLoad,margin:f.margin,
            penetration:f.penetration,deepest:d,soles,pinned:pinned?.s.id,light:light.s.id,shinJam,
            gates:{gathered:tuck===1,both:feet===2,behind:trailAtLoad>reach,
              own:!!d?.own,overlap:d?.signed<0,solePair:solesJam}})
        }
        if(ready&&(solesJam||shinJam))lead=light
      }
    }
    if(lead)separate=Math.min(1,separate+dt/tuckTime)
    // A prone fold can bottom out on the hip and arm without a foot,
    // or both toes can stay loaded beyond the reach of the trunk.
    // Give the ordinary fold and the free knee time to find ground first.
    // Then shorten the shank lever while opening the hip and unrolling
    // the ankle. No new clock, support credit or external moment.
    const stranded=stage==='gather'&&fold===1&&stageTime>foldTime+seekDelay&&!feet&&(hands||low)
    const overrun=stage==='transfer'&&trailAtLoad < -reach&&
      (recenter===1||(feet===1&&loadToe===1))
    if(face>0&&(stranded||overrun||replant>0))replant=Math.min(1,replant+dt/tuckTime)
    // After a complete replant and one more tuck interval without
    // either sole, flexion itself can hold the shanks off the ground.
    // Ease both knees and roll the ankles toward the gathered angle.
    // Relinquish the same seek as soon as the feet take load.
    if(stranded&&replant===1)suspended+=dt
    if(suspended>=tuckTime)unroll=clamp(unroll+(stage==='gather'?dt:-dt)/tuckTime,0,1)
    if(stage==='brace'&&held-pressStart>=(face<0 ? .32:.15)&&(hands||(!upper&&low)))transition('press')
    if(stage==='press'){
      travel=smooth(stageTime/.66)
      if(!upper&&stageTime>=.35&&(feet||low))transition('gather')
    }
    if(stage==='gather'){
      travel=Math.max(travel,smooth((stageTime+.35)/.66))
      fold=smooth(stageTime/foldTime)
      if(stageTime>=.52&&feet&&!upper)transition('transfer')
    }
    if(stage==='transfer'){
      // Heels above a seated pelvis. Soften the hip against the
      // knee fold and let the ankle unroll earlier on the high tread.
      const high=feet&&f.base.pressure.y>root.body.translation().y-root.radius+reach*.5
      if(face<0&&high&&trailAtLoad>reach)edge=Math.min(1,edge+dt*3)
      travel=1
      fold=Math.max(fold,smooth((stageTime+.52)/foldTime))
      recoil=smooth((stageTime-(face<0 ? .55:0))/.63)
      // Turning around a planted heel can clear the longitudinal test
      // while the capture point is still outside the new stance sideways.
      const withinBase=!lead||(f.margin!=null&&f.margin>=-reach)
      probe?.read?.('transfer',{stageTime,feet,normal:groups.sole.map(p=>[p.s.id,p.normal,p.loaded,p.parent.lower,p.parent.parent.home]),
        pressure:f.base.pressure,center:f.center,velocity:f.velocity,riseForward,reach,trailAtLoad,face,low,upper,hands,
        tilt:f.tilt,speed:f.velocity.length(),scale,lost,deepest:f.deepest,
        gates:{withinBase,forward:trailAtLoad*face>-reach,time:stageTime>=.69,both:feet===2,free:!low,tilt:f.tilt<1.05,slow:f.velocity.length()<.8*scale}})
      if(withinBase&&trailAtLoad*face>-reach&&stageTime>=.69&&feet===2&&!low&&f.tilt<1.05&&f.velocity.length()<.8*scale)transition('extend')
    }
    if(stage==='extend'){
      recoil=Math.min(1,recoil+dt*2)
      if(feet&&!low)stand=Math.min(1,stand+dt/1.10)
      if(stand>=1)transition('settle-up')
    }
    // Express gravity in chest space. Aim the palm behind the shoulder
    // in supine support. Delay arm swing while that side bears weight.
    for(const palm of groups.palm){
      const elbow=palm.parent, arm=elbow.parent
      const axis=Q().copy(arm.parent.body.rotation()).invert()
      const down=V().set(0,-1,0).applyQuaternion(axis)
      const rest=palm.center.clone().sub(arm.a).applyQuaternion(basis.clone().invert())
      const zero=Math.atan2(rest.y*down.z-rest.z*down.y,rest.y*down.y+rest.z*down.z)
      arm.pressure=(arm.pressure??0)+(clamp((palm.normal+elbow.normal)/(.12*weight),0,1)-(arm.pressure??0))*(1-Math.exp(-dt*12))
      arm.pitch=clamp(zero+.26,-.2,1.2)
      arm.abduct=clamp(-Math.atan2(rest.x,Math.hypot(rest.y,rest.z)) + arm.sign*.09,-.6,.6)
    }
    if(!active.length)return
    // A previously level stance may still be off-centre when
    // it settles on a different tread. Use the same feedback as
    // a staggered stance, smoothly, while a loaded base remains.
    if(stage==='settle-up'&&stageTime>.5&&feet&&f.margin!=null&&f.margin<-.02*scale)
      balance=Math.min(1,balance+dt*2)
    const normal=V().set(0,1,0)
    // A seated subject must bring the mass over the feet before
    // straightening. Bias forward only while the capture point trails.
    const trail=face<0&&feet?f.base.pressure.clone().sub(f.center)
      .addScaledVector(f.velocity,-.22).dot(riseForward):0
    const lean=Math.atan2(clamp(trail,0,.35*height),height)
    // Brake forward pitch as the capture point crosses a split stance.
    const braking=split&&face<0&&feet===2&&(stage==='transfer'||stage==='extend')?clamp(1-trail/(2*reach),0,1):0
    const unfold=smooth(Math.max(recenter,replant))
    const pitch=(face===1?mix(1.03,.69-.69*unfold,fold):mix(-.38,.69+lean-.45*braking,fold))*(1-smooth(stand))
    const facing=side.clone().applyQuaternion(basis.clone().invert()).applyQuaternion(root.body.rotation()).setY(0).normalize()
    const aim=normal.clone().applyAxisAngle(riseSide,pitch)
    if((stand>0||braking>0)&&feet){
      const center=V()
      for(const p of groups.sole)if(p.loaded)center.add(p.body.translation())
      center.divideScalar(feet)
      // In a split stance the midpoint can be far from the supported COM.
      // Fade to its projection onto the loaded base (not a force sensor).
      // Once both knees finish extending, keep the same loaded reference
      // for settling even if neither foot needed to be released. Driving
      // back to the shoe midpoint can tip the trunk off a pitched heel.
      if(feet===2&&stand>0&&(lead||r.recovery.bilateralReplant&&stand===1))
        center.lerp(f.base.pressure,smooth(stand))
      // Taper trunk orientation into a balance correction. Use the capture
      // position, not the point at which the subject first fell.
      const error=center.sub(f.center).addScaledVector(f.velocity,-.22).setY(0)
      aim.addScaledVector(error.clampLength(0,height*.26),(split?Math.max(smooth(stand)*2.5,braking):mix(.8,2.5,smooth(balance))*smooth(stand))/height).normalize()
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
      .clampLength(0,Math.min(limit,weight*height*((stand>0||stage==='extend') ? .40:.45))).multiplyScalar(progress*dt*r.control*r.recovery.strength)
    assistNm=torque.length()/dt
    send('rise-trunk',chest.body,torque.clone().multiplyScalar(.45))
    send('rise-root',root.body,torque.multiplyScalar(.55))
  }
  function goals(p,m,i){
    let goal=0,gain=1
    const supine=face<0,home=split?(p.home??0):0
    switch(p.role){
      case 'head':goal=supine ? .42:-.32;break
      case 'trunk':goal=supine ? .48:mix(-.25,.12,fold);gain=2;break
      case 'shoulder':
        goal=i===0?(supine?p.pitch:mix(-.58,-1.1,travel)):i===2?(supine?p.abduct:p.sign*.2):0
        goal=mix(goal,i===0?-1.16:i===2?p.sign*.48:i===1?p.sign*.34:0,recoil*(1-.5*p.pressure*(1-recoil)))
        gain=1.75;break
      case 'elbow':goal=supine ? .12:mix(1.60,.28,travel);gain=3;break
      case 'palm':goal=supine?-.32:-.7;gain=3;break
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
    const gathered=goal
    if(loadToe>0&&(p.role==='hip'||p.role==='sole'))goal=mix(goal,p.s.joint.min,smooth(loadToe))
    if(tuck>0){
      // Release the deeper fold in the first third of extension.
      // Holding it into late stance pushes the mass beyond the toes.
      const weight=smooth(tuck)*(1-smooth(stand*3))
      if(p.role==='knee')goal=mix(goal,p.s.joint.max-p.rest,weight)
      if(p.role==='hip'){
        goal+=hipRelease*weight
        gain*=1-(.76+0.2*edge)*weight
      }
      if(p.role==='sole')goal=mix(goal,mix(p.s.joint.min,0,smooth((stageTime-1.1+0.6*edge)/.6)),weight)
    }
    if(home&&p.role==='hip')goal+=home
    if(p.lower)goal-=seekAngle*smooth(p.lower)
    if(replant){
      const weight=smooth(replant)*(1-smooth(stand))
      if(p.role==='knee')goal=mix(goal,p.s.joint.max-p.rest,weight)
      if(p.role==='hip')goal=mix(goal,gathered+hipRelease+home,weight)
      if(p.role==='sole'){
        goal=mix(goal,home,weight)
        if(unroll)goal=mix(goal,gathered,smooth(unroll))
      }
    }
    // Restore the portion erased by replant. The two searches
    // share a single angular allowance even as support changes.
    if(p.role==='knee'&&replant&&(p.seekActive||unroll))
      goal-=seekAngle*Math.max(p.seekActive?smooth(p.lower):0,smooth(unroll))*smooth(replant)*(1-smooth(stand))
    goal=mix(m.start,mix(goal,home,smooth(stand)),progress)
    // Roll off the selected heel and open its knee toward the measured
    // stance bend. Let the other shin advance over its planted foot.
    // One bounded target per joint. No change to hip limits or gains.
    if(lead){
      const amount=smooth(separate)*(1-smooth(stand))
      if(p===lead.parent)goal=mix(goal,home,amount)
      if(p.role==='sole')goal=mix(goal,p===lead?m.max:m.min,amount)
    }
    if(p.reachAngle)goal+=p.reachAngle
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
        stiff*=1-shock*(1-(p.bearing??0))
        damp*=1-.65*shock
      }
      if(state==='resting')stiff=0
    }
    t.stiffness=Math.min(j.stiffness,stiff)
    t.damping=Math.min(j.damping,damp)
    const gain=r.control*(state==='rising'?r.recovery.strength:1)
    const cap=budget/(p.axes?3:1)
    if(p.share>0)({aim,angle}=shoulderIntent(p,m,aim))
    if(motor)aim=motor.apply(p,m,i,aim,angle,speed)
    const effort=driveAxis(m,t,aim,angle,speed,gain,cap)
    probe?.issue(p,m,i,aim,angle,speed,effort,cap)
    if(i===0){p.k=m.k;p.d=m.d}
    return effort
  }
  return {impact,begin,update,drive,get stage(){return stage},get pressing(){return face>0&&r.recovery.loadFeedback===true},get committed(){return loss},get settled(){return land>=0&&age-land>.55},
    get strength(){return recruit*(1-bend)},status:()=>({stage,held,face,progress,assistNm,...(freeLeg?{unloaded:freeLeg.s.id,unsupported}:{}),...(lead?{lead:lead.s.id,separate}:{}),tuck,stand,loadToe,restarts,split,replant,recenter,edge,balance,load:[...support]})}
}
