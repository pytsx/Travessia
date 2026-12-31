import {motorTier,motorCadence,readMotorPolicy,responsiveContract} from './motor-policy.js'
import { createArticulatedBody } from './controller.js'
import { Vector3 } from 'three'
import { segmentFrame } from './support.js'
import { validateBody } from './recipe.js'
import {createAquaticHostEdges} from '../aquatic-host-edges.js'

const dt=1/60
const finite=(n,limit)=>Number.isFinite(n)&&Math.abs(n)<=limit
const vector=(v,limit)=>v&&[v.x,v.y,v.z].every(x=>finite(x,limit))

// One call per fixed host tick, before the sole shared rigidWorld.step.
// Reference supplies native gait loads by tip name, never a second root.
// Only already-authorized events enter this port. A denied edge is spent.
export function createIntentBody({id,rig,recipe,physics,character,body,place,contacts,skinClearance,planSteps=false,walkingResponse=false,loadGait=false,freeHands=false,adaptiveReach=false,motorPolicy,internalOnly=false,fluidProfile,aquaticRecovery=false,resolveMove,impactFirst=false}){
  if(!Number.isSafeInteger(id)||id<1||!physics?.canAttachBody||!character?.surfaces||
    typeof place!=='function'||!body||(resolveMove!==undefined&&typeof resolveMove!=='function')||
    (resolveMove&&walkingResponse)||typeof impactFirst!=='boolean'||(impactFirst&&!resolveMove))throw TypeError('Invalid body host')
  const profile=validateBody(structuredClone(recipe),rig)
  const model=createArticulatedBody({id,rig,recipe:profile,physics,surfaces:character.surfaces,
    contacts,skinClearance,explicitHandoff:true,adaptiveReach,motorPolicy,internalOnly,fluidProfile,aquaticRecovery})
  let shore=aquaticRecovery?createAquaticHostEdges():null
  const yields=[]
  const velocity={x:0,y:0,z:0}
  let coordinated=false,speedX=0,speedZ=0,serial=0,rest=0,attempted=false,disposed=false
  const state={id,intent:'stand',owner:'kcc',lod:'near',event:null,impacts:0,returns:0,
    recovery:null,velocity,acceptedNs:0}
  let candidate=null,cadence=null,tempo=0
  let trained
  if(motorPolicy?.contract?.schema===responsiveContract.schema&&profile.recovery?.bilateralReplant&&
    profile.recovery.contactTransfer&&profile.supports.length===2){
    try{trained=readMotorPolicy(motorPolicy)}catch{} // dynamic adapter reports invalid weights
  }
  function stride(x,z,turnRate){
    cadence=null
    if(!trained||model.dynamic||model.transferring||!body.grounded||!model.frame||model.frame.revision){
      tempo=0
      return
    }
    const speed=Math.hypot(velocity.x,velocity.z)
    if(speed<.12){tempo=0;return}
    const planted=model.frame.contacts.filter(c=>c.planted).length
    const obs=[speed/4,Math.hypot(x,z)/4,(turnRate??0)/3,Math.min(1,planted/2),tempo]
    const output=motorCadence(trained.weights,obs)
    tempo=output.smooth
    cadence={id:'passo',role:'stride',axis:0,x:obs,base:1,min:.92,max:1.08,...output,delta:output.target-1}
  }
  function probe(delta){
    let descent=0,ramp=false
    const frame=model.frame
    if(frame?.control&&delta.y<0&&character.surfaces?.sample){
      const from=character.surfaces.sample({x:body.x,y:frame.center.y,z:body.z},2,.15)
      const to=character.surfaces.sample({x:body.x+delta.x,y:frame.center.y,z:body.z+delta.z},2,.15)
      if(from&&to){
        descent=Math.max(0,from.point.y-to.point.y)
        // A continuous slope can span more height than one stair.
        const n=from.normal
        ramp=from.handle===to.handle&&n.y>=Math.SQRT1_2&&
          Math.abs(n.x*delta.x+n.z*delta.z-n.y*descent)<.002&&
          n.x*to.normal.x+n.y*to.normal.y+n.z*to.normal.z>.999
      }
    }
    // A custom host without the read-only native port cannot authorize a
    // handoff; never disguise an ordinary movement as a denied query.
    const next=character.probeAdoption?.(body,dt,{dx:delta.x,dz:delta.z,descent,ramp})
    if(!next||!next.grounded||Math.hypot(next.x-body.x-delta.x,next.z-body.z-delta.z)>.012)return false
    candidate={next,heading:frame?.headingDelta}
    return true
  }
  function adopt(){
    // probeAdoption is read-only. Publish movement only after this actor's
    // native lease actually released its joints, regardless of its peers.
    if(model.dynamic||!candidate)throw Error('Unconfirmed body handoff')
    const {next,heading}=candidate
    candidate=null
    Object.assign(body,next,{moving:0,vy:0})
    place(body,heading)
    state.returns++
  }
  function move(x,z,impactDisposition){
    if(resolveMove){
      const a=body.x,b=body.z
      resolveMove(body,{x,z,dt,impactDisposition})
      velocity.x=speedX=(body.x-a)/dt
      velocity.z=speedZ=(body.z-b)/dt
      velocity.y=body.vy??0
      place(body)
      return
    }
    const dx=x-speedX,dz=z-speedZ
    const gain=Math.min(1,dt*3.4/Math.max(1e-8,Math.hypot(dx,dz)))
    speedX+=dx*gain
    speedZ+=dz*gain
    const a=body.x,b=body.z
    character.step(body,dt,{dx:speedX*dt,dz:speedZ*dt})
    velocity.x=(body.x-a)/dt
    velocity.z=(body.z-b)/dt
    velocity.y=body.vy??0
    place(body)
  }
  // The capture point of a *walking* actor already lies in front of
  // the stance foot. Test the additional displacement due to the impulse
  // against the next reachable plant, not the standing support polygon.
  // In the reduced KCC tier J/m is spent exactly once. The angular
  // part is a short, critically damped correction of the *reference*,
  // never a second impulse or an integration of bone positions.
  function localYield(at,point,impulse){
    const add=(bone,s,delay)=>{
      const lever=point.clone().sub(bone.getWorldPosition(new Vector3()))
      const {a,b}=segmentFrame(rig,s)
      const span=a.distanceTo(b)
      const inertia=s.mass*(span*span/3+s.radius*s.radius/2)
      const moment=lever.cross(impulse)
      const k=Math.min(s.joint.stiffness,s.joint.response?.stiffness??s.joint.stiffness)
      if(!moment.lengthSq()||!k)return
      const frequency=Math.sqrt(k/inertia)
      const cap=Math.min(s.joint.torque/k,Math.atan2(s.radius,span))
      const rate=Math.min(moment.length()/inertia,cap*frequency*Math.E)
      if(yields.length===8)yields.shift()
      yields.push({bone,axis:moment.normalize(),rate,frequency,cap,age:-delay})
    }
    const trunk=profile.segments.find(s=>s.id===profile.protection?.counterpart)
    if(!trunk)return
    if(at!==trunk)add(rig.bones[at.from].parent,at,0)
    add(rig.bones[profile.trunk],trunk,at===trunk?0:dt)
  }
  function absorb({point,segment,impulse},x,z,at){
    const f=model.frame
    if(!planSteps||model.dynamic||impulse.y||(!at&&(point||segment!==profile.segments[0].id))||
      !body.grounded||(!loadGait&&body.moving<.12)||!f?.contacts.some(c=>c.planted))return false
    const pad=f.contacts.find(c=>c.planted)
    const time=Math.sqrt(Math.max(0,f.center.y-pad.point.y)/9.81)
    const vx=velocity.x+impulse.x/f.mass,vz=velocity.z+impulse.z/f.mass
    const delta=(loadGait?Math.hypot(impulse.x,impulse.z)/f.mass:Math.hypot(vx-x,vz-z))*time
    const walking=body.moving>=.12
    const room=Math.min(...profile.supports.map(p=>walking?(p.halfLength??p.radius):p.radius))
    if(!time||delta>room)return false
    if(at)localYield(at,point,impulse)
    // Spend this edge once as a velocity change. Keep the ordinary
    // acceleration limit, the KCC sweep and the existing step planner.
    speedX=vx
    speedZ=vz
    return true
  }
  function attemptImpact(impact,x,z,at,wasDynamic){
    const {segment,impulse}=impact
    // Resolve the point *after* reference/IK or the active lease has
    // supplied this tick's pose. World coordinates are never replayed.
    const point=at?(at.id===segment?segmentFrame(rig,at).center:
      rig.bones[at.from].getWorldPosition(new Vector3())):impact.point
    if(walkingResponse&&absorb({segment,impulse,point},x,z,at)){
      state.impacts++
      state.acceptedNs=Math.hypot(impulse.x,impulse.z)
      state.event='stride'
    }else if(!model.dynamic&&!physics.canAttachBody(profile.segments.length))state.event='capacity'
    else if(!model.impact(segment,impulse,point,velocity))state.event='unsupported'
    else{
      state.impacts++
      state.acceptedNs=Math.hypot(impulse.x,impulse.y,impulse.z)
      state.event='accepted'
      if(shore&&!wasDynamic)shore=createAquaticHostEdges()
      attempted=false
      yields.length=0
      coordinated=false
      rest=speedX=speedZ=0
      body.moving=0
      state.recovery=null
    }
    return state.event
  }
  function step({x=0,z=0,turnRate,impact,recover=false,distance=0,important=false,locked=false,action='stand'},reference){
    if(disposed)throw Error('Disposed body')
    if((turnRate!==undefined&&!finite(turnRate,8))||!finite(x,8)||!finite(z,8)||!finite(distance,1e6)||distance<0||typeof reference!=='function'||
      typeof action!=='string'||action.length>64||[recover,important,locked].some(v=>typeof v!=='boolean'))
      throw RangeError('Invalid body intent')
    if(impact&&(!Number.isSafeInteger(impact.serial)||impact.serial<1||!vector(impact.impulse,250)||
      (impact.point!==undefined&&!vector(impact.point,1e5))||
      !profile.segments.some(s=>s.id===impact.segment)))throw RangeError('Invalid body event')
    const at=impact?.anchor===undefined?null:profile.segments.find(s=>s.id===impact.anchor)
    if(impact?.anchor!==undefined&&(!loadGait||!at?.joint||impact.point!==undefined||
      (at.id!==profile.protection?.counterpart&&at.parent!==profile.protection?.counterpart)||
      impact.segment!==profile.protection?.counterpart))throw RangeError('Invalid impact anchor')
    const edge=impact&&impact.serial>serial
    const wasDynamic=model.dynamic
    if(edge)serial=impact.serial
    state.intent=action
    if(motorPolicy&&motorTier({...profile.lod,dynamic:model.dynamic,impact:edge,important,transferring:model.transferring,distance})==='near')distance=0
    const far=distance>=profile.lod.far&&!important
    state.lod=far?'far':distance>profile.lod.near?'reduced':'near'
    // A gameplay writer may veto acquisition. It must wait for a real
    // handoff if already dynamic. Never tear down a falling actor to lock.
    if(locked&&edge)state.event='locked'
    if(!model.dynamic&&locked){
      state.owner='host'
      model.reset()
      yields.length=0
      coordinated=false
      speedX=speedZ=0
      return state
    }
    // An authorized host impact may start from the prior physical witness.
    // If refused, tell that tick's sole native movement invocation.
    const early=!!(impactFirst&&edge&&!locked)
    const disposition=early?(far&&!model.dynamic?(state.event='distance'):attemptImpact(impact,x,z,at,wasDynamic)):undefined
    if(model.dynamic){
      const phase=model.frame?.state
      if(model.frame?.revision){attempted=false;rest=0}
      if(phase==='falling'&&state.recovery==='assisted')state.recovery='blocked'
      rest=phase==='resting'?rest+1:0
      const evidence=model.aquaticReceipt
      shore?.observe(evidence)
      const wetHistory=shore&&evidence&&evidence.decision!=='legacy'
      if(!recover||locked){
        if(phase==='rising'){model.recover(false);state.recovery='revoked'}
      }else if(wetHistory){
        const result=shore.recover(()=>model.recover(true))
        if(result!=='defer')state.recovery=result
      }else if(!attempted&&rest>=24){
        attempted=true
        state.recovery=model.recover(true)?'assisted':'blocked'
      }
      if(phase==='controlled'&&!edge&&!locked){
        if(wetHistory){
          if(shore.mayProbe())state.recovery=model.handoff(delta=>shore.probe(()=>probe(delta)),adopt)?'returned':'blocked'
        }else{
          const returned=model.handoff(probe,adopt)
          if(!returned)shore?.noteLegacyDenial()
          state.recovery=returned?'returned':'blocked'
        }
      }
    }else{
      if(model.transferring&&turnRate!==undefined)x=z=0
      move(x,z,disposition)
    }
    // Opted-in actors must retain the fixed-step support history even when
    // far away. Resetting this history changes the pose and pre-impact
    // velocity on promotion. The support solver drops volumes/self detail
    // at distance. Gait only runs the tiny cadence head, never a rigid lease.
    if(!model.dynamic&&far&&!motorPolicy){
      // Use the host's inexpensive reference at distance. No native
      // segments, detailed IK, reads of skin vertices or delayed impulses.
      yields.length=0
      model.reset()
      reference(body,dt)
      state.owner='kcc'
      if(edge)state.event='distance'
      return state
    }
    // Brake the previous stride before committing weight in reverse.
    const stopping=(x===0&&z===0)||(turnRate!==undefined&&x*speedX+z*speedZ<0)
    if(loadGait&&turnRate!==undefined&&!model.dynamic&&(x||z||turnRate))coordinated=true
    stride(x,z,turnRate)
    const travel=planSteps?{durationScale:cadence?.target,coordinated:coordinated&&turnRate!==undefined,returning:loadGait&&(state.returns>0||state.event==='stride'),freeHands,x:speedX,z:speedZ,turnRate,stopping,cruise:Math.hypot(x,z),acceleration:3.4}:null
    for(let i=yields.length-1;i>=0;i--){
      const y=yields[i]
      y.age+=dt
      if(y.age*y.frequency>8)yields.splice(i,1)
    }
    const gait=rig.root.userData.gait
    if(gait&&cadence&&!planSteps)gait.motorPeriod=cadence.target
    try{model.sample(()=>reference(body,dt),{dt,distance,grounded:body.grounded,continuous:true,travel,yields,desired:motorPolicy?{x,z}:undefined})}
    finally{if(gait&&cadence&&!planSteps)delete gait.motorPeriod}
    if(edge&&!locked&&!early){
      attemptImpact(impact,x,z,at,wasDynamic)
    }
    state.owner=model.dynamic?'rapier':'kcc'
    return state
  }
  return {step,state,get cadence(){return cadence},get frame(){return model.frame},get dynamic(){return model.dynamic},get aquaticReceipt(){return model.aquaticReceipt},
    sectors:model.sectors,rebase:model.rebase,
    dispose(){if(!disposed){disposed=true;model.dispose()}}}
}
