import {articulatedWake} from './articulated-wake.js'
// Opt-in Dízimo host; the shared articulated controller owns all
// constraints and recovery. The chapter remains the owner of selection and combat.
import * as standard from '@travessia/engine/articulated-body'
import * as research from '@travessia/engine/articulated-research-v1'
import { rigidWorld, rigidStep } from '@travessia/engine/rigid-bodies'
import { Quaternion } from '@travessia/engine/three'
import { gameSpec } from '../game.js'
import { shove } from './dons.js'

export function selectedDizimo(g,a){
  return g.i===1 && !g.connection?.active && a.kind==='guarda' && !a.boss
}

function createActorPilot(cast,shared){
  const g=cast.game
  let live=null
  let serial=0
  let last=null,track=null,released=null
  const spentPushes=new WeakSet()
  const cap=180
  function release(){
    if(!live)return
    const before=live.physics.articulatedJoints
    live.model.dispose()
    const after=live.physics.articulatedJoints
    released={id:live.actor.id,jointsBefore:before-after,jointsAfter:0,worldJointsBefore:before,worldJointsAfter:after}
    live=null
  }
  function before(){
    if(track&&(!g.mobs.includes(track.actor)||(track.actor.hp<=0&&(!live?.model.dynamic||track.actor.fall<=0))||g.character!==track.character||!selectedDizimo(g,track.actor))){
      release();track=null;last=null
    }
  }
  function inputs(a){
    return selectedDizimo(g,a)&&g.character?.surfaces && a.hp>0
  }
  function create(a,slot){
    const started=performance.now()
    const {rig,source,mesh}=slot.run.articulated
    if(!mesh)return null
    const character=g.character,field=g.field
    const {createIntentBody,humanoidBody,fitHumanoidIntentProfile,prepareHumanoidIntentProfile,createArticulatedContacts}=g.motorSession?research:standard
    const authored=fitHumanoidIntentProfile(humanoidBody(rig),rig,source)
    const contacts=createArticulatedContacts({rig,mesh})
    const recipe=prepareHumanoidIntentProfile(authored,rig,mesh,{rocker:true,contacts})
    if(g.motorSession)Object.assign(recipe.recovery,{bilateralReplant:true,loadFeedback:true})
    const physics=shared.physics
    if(!physics||!shared.covers(a))return null
    const fluidProfile=shared.profileFor?structuredClone(shared.profileFor({source,rig,recipe:structuredClone(recipe)})):undefined
    if(shared.profileFor&&!fluidProfile)throw Error('Missing calibrated body fluid profile')
    const physical={...a}
      const toes=authored.supports.map(({bones})=>{
        const foot=rig.bones[bones[2]],toe=rig.bones[foot.name.replace('foot','ball')]
        const bind=b=>rig.skeleton.boneInverses[rig.skeleton.bones.indexOf(b)]
        const local=bind(foot).clone().multiply(bind(toe).clone().invert())
        return {toe,q:new Quaternion().setFromRotationMatrix(local.extractRotation(local))}
      })
      const model=createIntentBody({id:a.id+1,rig,recipe,character,physics,body:physical,...(g.motorSession?{motorPolicy:g.motorSession.policy,adaptiveReach:true}:{}),
        place:slot.run.articulated.place,contacts,planSteps:false,impactFirst:true,
        ...(fluidProfile?{fluidProfile,aquaticRecovery:true}:{}),
        resolveMove:(b,{x,z,dt,impactDisposition})=>{
          let dx=x*dt,dz=z*dt
          const pending=live?.impulse
          if(pending&&impactDisposition&&impactDisposition!=='accepted'){
            const sx=b.x,sz=b.z
            b.push=pending.push;shove(g,b,dt)
            dx+=b.x-sx;dz+=b.z-sz;b.x=sx;b.z=sz
            a.push=b.push
          }
          character.step(b,dt,{dx,dz})
        }})
      if(track?.actor!==a)track={actor:a,character,impacts:0,returns:0,ticks:0,hosts:0,headRiseTicks:0,peakRecoveryPenetration:0}
      track.hosts++
      return {actor:a,slot,physics,model,character,field,physical,recipe,toes,fluidProfile,wake:null,creationMs:performance.now()-started,
        loads:{},stance:0,ticks:0,impulse:null,blocked:false}
  }
  // Only consume an existing, authorized game impulse. An unaccepted request
  // is returned to the normal KCC push path; never duplicate the two motions.
  function takePush(a){
    if(!live||live.actor!==a||!a.push?.impact||spentPushes.has(a.push)||a.wind>0||a.swing>0||a.pulling>0||
      (!live.model.dynamic&&g.field.depth(a.x,a.z)>.08)||
      !live.model.frame||(!live.model.dynamic&&!live.model.frame.contacts.some(c=>c.planted))||
      (!live.model.dynamic&&!shared.covers(a)))return false
    const push=a.push
    const duration=push.duration??.32,length=Math.hypot(push.x,push.z)
    if(!(length>0&&duration>0&&Number.isFinite(length)))return false
    const n=Math.min(cap,length/duration*live.model.frame.mass)
    spentPushes.add(push)
    live.impulse={push,edge:{serial:++serial,segment:live.recipe.root,
      impulse:{x:n*push.x/length,y:0,z:n*push.z/length}}}
    return true
  }
  function acceptsImpact(a){
    return !!(live?.actor===a&&inputs(a)&&Math.hypot(a.x-g.p.x,a.z-g.p.z)<36&&g.field.depth(a.x,a.z)<=.08&&shared.covers(a))
  }
  function dynamic(a){return live?.actor===a&&live.model.dynamic}
  function owns(a){return live?.actor===a&&live.ticks>0&&!live.blocked}
  function step(a,dx,dz,dt){
    const terminal=live?.actor===a&&live.model.dynamic&&a.hp<=0&&a.fall>0&&selectedDizimo(g,a)
    if((!inputs(a)&&!terminal)||Math.abs(dt-rigidStep)>1e-7)return false
    // A distant controlled actor remains on the normal lightweight path.
    // Once a lease is dynamic, only its confirmed handoff or host lifetime
    // can release it; a camera change must never snap its pose.
    if(Math.hypot(a.x-g.p.x,a.z-g.p.z)>=36&&!live?.model.dynamic){release();return false}
    if(live&&live.actor!==a)throw Error('Dízimo pilot identity changed')
    if(!live?.model.dynamic&&!shared.covers(a)){release();return false}
    if(!live){
      const slot=cast.pool.get(a)??cast.pool.acquire(a)
      if(!slot?.run.articulated)return false
      live=create(a,slot)
      if(!live)return false
    }
    const started=performance.now()
    const {model,physical,slot,physics,recipe,toes,loads}=live
    const locked=a.wind>0||a.swing>0||a.hp<=0||a.pulling>0||!a.grounded||Math.max(Math.abs(dx/dt),Math.abs(dz/dt))>8
    const inFlight=model.dynamic
    const oldYaw=physical.yaw
    if(!inFlight)Object.assign(physical,a)
    if(!inFlight&&locked){
      const pending=live.impulse
      model.step({locked:true},()=>{})
      // Continue the ordinary fixed move and let the existing gameplay
      // animation own any active attack/airborne frame.
      live.blocked=true
      live.impulse=null
      if(pending){
        const sx=a.x,sz=a.z
        shove(g,a,dt);dx+=a.x-sx;dz+=a.z-sz;a.x=sx;a.z=sz
        g.character.step(a,dt,{dx,dz})
        return true
      }
      return false
    }
    live.blocked=false
    const before=model.state.returns
    const wasImpact=model.state.impacts
    const push=live.impulse
    if(!inFlight)physical.yaw=a.yaw
    const turnRate=Math.atan2(Math.sin(physical.yaw-oldYaw),Math.cos(physical.yaw-oldYaw))/dt
    let poseBefore=null,poseAfter=null
    model.step({x:inFlight?0:dx/dt,z:inFlight?0:dz/dt,turnRate:Math.max(-8,Math.min(8,-turnRate)),
      impact:terminal?undefined:push?.edge,recover:a.hp>0,locked:!!terminal,important:true,action:terminal?'death':inFlight?'react':a.moving?'walk':'stand'},()=>{
      Object.assign(slot.pose,a,{x:physical.x,y:physical.y,z:physical.z,support:physical.support,
        grounded:physical.grounded,moving:physical.moving,travel:physical.travel,yaw:physical.yaw,
        lookYaw:physical.yaw,lookPitch:0})
      poseBefore=slot.run.articulated.poseClock
      slot.run.articulated.sampleFixed(dt,0,false,true,inFlight&&model.state.returns===before)
      poseAfter=slot.run.articulated.poseClock
      for(const {toe,q} of toes)toe.quaternion.copy(q)
      const gait=slot.run.articulated.rig.root.userData.gait
      let strongest=0
      for(const [i,pad] of recipe.supports.entries()){
        const load=physical.moving>.025?gait.contact(i):1
        loads[pad.bones[2]]=load
        if(load>strongest&&load>=.15){strongest=load;live.stance=i}
      }
      if(!strongest&&physical.grounded&&physical.moving<1.65)loads[recipe.supports[live.stance].bones[2]]=.18
      return loads
    })
    if(push){
      if(model.state.impacts!==wasImpact){
        if(a.push===push.push)a.push=null
        // An attacker already committed before this impact is interrupted
        // by the physical reaction, not by a second combat operation.
        a.wind=0;a.special=false
      }
      live.impulse=null
    }
    shared.finish(()=>{
    if(model.dynamic){
      const delta=model.frame?.displacement
      if(delta){
        a.x=physical.x+delta.x;a.z=physical.z+delta.z
        a.moving=0
      }
    }else{
      for(const k of ['x','z','y','vy','support','grounded','moving','travel'])a[k]=physical[k]
      if(model.state.returns!==before){a.yaw=physical.yaw;a.wind=0}
      if(terminal)live.blocked=true
    }
    if(live.fluidProfile)live.wake=model.dynamic?articulatedWake(shared.fluid,a.id+1,live.fluidProfile):null
    live.ticks++
    track.ticks++
    track.impacts+=model.state.impacts-wasImpact
    track.returns+=model.state.returns-before
    if(model.frame?.state==='rising'){
      if(model.frame.control?.load?.includes('head'))track.headRiseTicks++
      track.peakRecoveryPenetration=Math.max(track.peakRecoveryPenetration,model.frame.penetration??0)
    }
    slot.group.updateMatrixWorld(true)
    last={id:a.id,owner:model.state.owner,phase:model.frame?.state??model.frame?.mode,
      recovery:model.state.recovery,event:model.state.event,acceptedNs:model.state.acceptedNs,center:model.frame?.center?.toArray?.(),velocity:model.frame?.velocity?.toArray?.(),
      mass:model.frame?.mass,spin:model.frame?.spin,tilt:model.frame?.tilt,margin:model.frame?.margin,gap:model.frame?.gap,headingDelta:model.frame?.headingDelta,control:model.frame?.control,
      contacts:model.frame?.contacts?.length??0,contactRows:model.frame?.contacts?.map(c=>({id:c.id,planted:c.planted,error:c.error,signed:c.signed,point:c.point?.toArray?.(),sole:c.sole?.toArray?.(),target:c.target?.toArray?.()})),impacts:track.impacts,returns:track.returns,
      ...(g.motorSession?{penetration:model.frame?.penetration,deepest:model.frame?.deepest,motor:model.frame?.motor,cadence:model.cadence,policy:g.motorSession.fingerprint}:{}),headRiseTicks:track.headRiseTicks,peakRecoveryPenetration:track.peakRecoveryPenetration,joints:model.dynamic?recipe.segments.length-1:0,ticks:track.ticks,hosts:track.hosts,creationMs:live.creationMs,stepMs:performance.now()-started,x:a.x,z:a.z,
      poseClock:poseBefore===null?null:{before:poseBefore,after:poseAfter,slotLast:slot.last,loads:{...loads}}}
    // Expose the same measurements on the existing host in test builds.
    if(typeof __TEST__!=='undefined'&&__TEST__&&!g.motorSession)
      Object.assign(last,{penetration:model.frame?.penetration,deepest:model.frame?.deepest})
    if(live.fluidProfile&&model.dynamic)last.aquatic=model.aquaticReceipt
    })
    return true
  }
  function waterContact(a,field){
    if(!live?.fluidProfile||!dynamic(a))return undefined
    return live.field===field&&field===g.field?live.wake:null
  }
  return {before,step,waterContact,takePush,acceptsImpact,dynamic,owns,resetLease:release,dispose(){release();track=null;last=null},get receipt(){return last&&{...last,owner:live?.model.dynamic?'rapier':live?.blocked?'host':live?.ticks>0?'kcc':'ordinary',joints:live?.model.dynamic?live.recipe.segments.length-1:0}},get releaseReceipt(){return released},get resident(){return !!live}}
}

// Exactly one native rigid world for all resident Dízimos. The existing
// character world retains authoritative ordinary sweeps; dynamic actors
// use native articulated leases, all sampled before the one shared step.
export function createDizimoPilot(cast,{profileFor}={}){
  const g=cast.game
  if(profileFor!==undefined&&(typeof profileFor!=='function'||g.motorSession))throw TypeError('Invalid native fluid calibration')
  if(g.motorSession)g.motorSession=research.motorTrainingDomain.readPreview(g.motorSession)
  const actors=new Map(),pending=[],blocks=new Map(),releases=new Map()
  let physics=null,field=null,character=null,obstacleRef=null,solids=new Map(),anchors=new Map(),worldSteps=0,worldBuilds=0
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
  const stamp=o=>[o.x,o.z,o.r,o.stepHeight||o.h||1.2,g.field.height(o.x,o.z)].join(',')
  const eligible=a=>selectedDizimo(g,a)&&a.hp>0&&dist(a,g.p)<36
  const covered=a=>!!physics&&g.field===field&&g.character===character&&
    g.obstacles.every(o=>dist(o,a)>=18+o.r||solids.get(o)===stamp(o))
  const shared={profileFor,fluid:[],get physics(){return physics},covers:covered,finish:fn=>pending.push(fn)}
  function retire(a,lease){
    lease.dispose();const r=lease.releaseReceipt;if(r)releases.set(a.id,r)
    actors.delete(a)
  }
  function closeWorld(retainActors=false){
    for(const [a,lease] of actors){if(retainActors)lease.resetLease();else retire(a,lease)}
    shared.fluid=[]
    physics?.dispose();physics=null;field=character=obstacleRef=null;solids.clear();anchors.clear()
  }
  function prepareWorld(){
    const near=g.mobs.filter(eligible)
    if(!near.length&&!physics?.articulatedJoints){closeWorld(true);return}
    if(!g.character?.surfaces||g.connection?.active)return
    if(physics&&(field!==g.field||character!==g.character))closeWorld()
    const refresh=!physics||obstacleRef!==g.obstacles||near.some(a=>!covered(a)||!anchors.has(a)||dist(a,anchors.get(a))>5)
    if(!refresh)return
    // Native static object port has no live static-removal operation. Never
    // tear down or mutate an active ragdoll world to admit a new guard.
    if(physics?.articulatedJoints)return
    const wanted=g.obstacles.length<=120?g.obstacles:g.obstacles.filter(o=>near.some(a=>dist(a,o)<24+o.r))
    if(wanted.length>120){closeWorld(true);for(const a of near)blocks.set(a.id,'static-capacity');return}
    closeWorld(true)
    const extent=Math.max(...gameSpec.world.size)/2+(gameSpec.world.margin??0)
    const resolution=gameSpec.rules.collisionResolution
    const next=(g.motorSession?research.motorResearchWorld:rigidWorld)({resolution,step:2*extent/resolution,height:(x,z)=>g.field.height(x,z)},{extent,contactHz:120,bodyLimit:120,jointLimit:115,
      ...(profileFor?{articulatedFluid:{sample:standard.fieldFluidSampler(g.field)}}:{})})
    try{
      for(const [i,o] of wanted.entries())next.add({id:i+1,shape:'cylinder',x:o.x,z:o.z,y:g.field.height(o.x,o.z),height:o.stepHeight||o.h||1.2,r:o.r})
    }catch(error){next.dispose();throw error}
    physics=next;field=g.field;character=g.character;obstacleRef=g.obstacles;worldBuilds++
    solids=new Map(wanted.map(o=>[o,stamp(o)]));anchors=new Map(near.map(a=>[a,{x:a.x,z:a.z}]))
  }
  return {
    before(){
      if(pending.length)throw Error('Unfinished Dízimo native tick')
      blocks.clear()
      for(const [a,lease] of actors){
        if(!g.mobs.includes(a)||!selectedDizimo(g,a)||(a.hp<=0&&(!lease.dynamic(a)||a.fall<=0)))retire(a,lease)
        else lease.before()
      }
      prepareWorld()
    },
    step(a,dx,dz,dt){
      let lease=actors.get(a)
      if(!selectedDizimo(g,a))return false
      if(!lease&&!eligible(a))return false
      const inFlight=lease?.dynamic(a)
      if(inFlight&&!covered(a))blocks.set(a.id,'active-lease-solid-coverage-changed')
      if(!inFlight&&!covered(a)){
        lease?.resetLease()
        if(eligible(a)&&!blocks.has(a.id))blocks.set(a.id,physics?'outside-shared-solid-coverage':'shared-world-unavailable')
        return false
      }
      if(!lease){lease=createActorPilot(cast,shared);actors.set(a,lease)}
      const resolved=lease.step(a,dx,dz,dt)
      if(eligible(a)&&!lease.resident&&!blocks.has(a.id))blocks.set(a.id,'body-presentation-unavailable')
      return resolved
    },
    after(){
      if(!pending.length)return
      if(profileFor){
        physics.step(undefined,{time:g.time,swell:g.climate.state.swell})
        shared.fluid=physics.articulatedFluidReceipt
      }else physics.step()
      worldSteps++
      for(const publish of pending.splice(0))publish()
      for(const [a,lease] of actors)if(lease.receipt?.event==='capacity')blocks.set(a.id,'native-body-capacity')
    },
    waterContact(a,region){return actors.get(a)?.waterContact(a,region)},
    takePush(a){return !!actors.get(a)?.takePush(a)},
    acceptsImpact(a){return covered(a)&&!!actors.get(a)?.acceptsImpact(a)},
    dynamic(a){return !!actors.get(a)?.dynamic(a)},
    owns(a){return !!actors.get(a)?.owns(a)},
    get receipts(){return [...actors.values()].map(lease=>lease.receipt).filter(Boolean).sort((a,b)=>a.id-b.id)},
    get receipt(){return this.receipts[0]??null},
    get releaseReceipt(){return [...releases.values()].at(-1)??null},
    get stats(){return {eligible:g.mobs.filter(eligible).length,resident:[...actors.values()].filter(a=>a.resident).length,
      worlds:Number(!!physics),segmentLimit:120,jointLimit:115,segments:physics?.articulatedCount??0,joints:physics?.articulatedJoints??0,
      solids:solids.size,worldSteps,worldBuilds,blocked:[...blocks].map(([id,reason])=>({id,reason}))}},
    dispose(){pending.length=0;closeWorld();blocks.clear();releases.clear()}
  }
}
