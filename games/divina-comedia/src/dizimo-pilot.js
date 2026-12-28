// A single opt-in live pilot; the shared articulated controller owns all
// constraints and recovery. The chapter remains the owner of selection and combat.
import { createIntentBody, humanoidBody, fitHumanoidIntentProfile,
  prepareHumanoidIntentProfile, createArticulatedContacts } from '@travessia/engine/articulated-body'
import { rigidWorld, rigidStep } from '@travessia/engine/rigid-bodies'
import { Quaternion } from '@travessia/engine/three'
import { gameSpec } from '../game.js'
import { shove } from './dons.js'

export function selectedDizimo(g,a){
  return g.i===1 && !g.connection?.active && a.kind==='guarda' && !a.boss &&
    a.id===(g.data.free?0:100)
}

export function createDizimoPilot(cast){
  const g=cast.game
  let live=null
  let serial=0
  let last=null,track=null,released=null
  const spentPushes=new WeakSet()
  const cap=180
  function release(){
    if(!live)return
    const joints=live.physics.articulatedJoints
    live.model.dispose()
    released={id:live.actor.id,jointsBefore:joints,jointsAfter:live.physics.articulatedJoints}
    live.physics.dispose()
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
    const authored=fitHumanoidIntentProfile(humanoidBody(rig),rig,source)
    const contacts=createArticulatedContacts({rig,mesh})
    const recipe=prepareHumanoidIntentProfile(authored,rig,mesh,{rocker:true,contacts})
    const extent=Math.max(...gameSpec.world.size)/2+(gameSpec.world.margin??0)
    const resolution=gameSpec.rules.collisionResolution
    // Same sampled terrain and cylinder descriptions as the actor KCC.
    // Only solids within 18m of the initial physical lease are necessary
    // for this bounded pilot. Refuse a lease if the region exceeds the budget.
    const local=g.obstacles.length>120
    const solids=local?g.obstacles.filter(o=>Math.hypot(o.x-a.x,o.z-a.z)<18+o.r):g.obstacles
    if(solids.length>120)return null
    const physics=rigidWorld({resolution,step:2*extent/resolution,height:(x,z)=>field.height(x,z)},
      {extent,contactHz:120,bodyLimit:24,jointLimit:23})
    try{
      for(const [i,o] of solids.entries())physics.add({id:i+1,shape:'cylinder',x:o.x,z:o.z,
        y:field.height(o.x,o.z),height:o.stepHeight||o.h||1.2,r:o.r})
      const physical={...a}
      const toes=authored.supports.map(({bones})=>{
        const foot=rig.bones[bones[2]],toe=rig.bones[foot.name.replace('foot','ball')]
        const bind=b=>rig.skeleton.boneInverses[rig.skeleton.bones.indexOf(b)]
        const local=bind(foot).clone().multiply(bind(toe).clone().invert())
        return {toe,q:new Quaternion().setFromRotationMatrix(local.extractRotation(local))}
      })
      const model=createIntentBody({id:a.id+1,rig,recipe,character,physics,body:physical,
        place:slot.run.articulated.place,contacts,planSteps:false,impactFirst:true,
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
      if(track?.actor!==a)track={actor:a,character,impacts:0,returns:0,ticks:0,hosts:0}
      track.hosts++
      return {actor:a,slot,physics,model,character,field,physical,recipe,toes,creationMs:performance.now()-started,
        atX:a.x,atZ:a.z,local,obstacles:g.obstacles,loads:{},stance:0,ticks:0,impulse:null,blocked:false}
    }catch(error){physics.dispose();throw error}
  }
  // Only consume an existing, authorized game impulse. An unaccepted request
  // is returned to the normal KCC push path; never duplicate the two motions.
  function takePush(a){
    if(!live||live.actor!==a||!a.push?.impact||spentPushes.has(a.push)||a.wind>0||a.swing>0||a.pulling>0||
      (!live.model.dynamic&&g.field.depth(a.x,a.z)>.08)||
      !live.model.frame||(!live.model.dynamic&&!live.model.frame.contacts.some(c=>c.planted))||
      (live.local&&Math.hypot(a.x-live.atX,a.z-live.atZ)>6))return false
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
    return !!(live?.actor===a&&inputs(a)&&Math.hypot(a.x-g.p.x,a.z-g.p.z)<36&&g.field.depth(a.x,a.z)<=.08)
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
    if(live&&!live.model.dynamic&&(g.obstacles!==live.obstacles||(live.local&&Math.hypot(a.x-live.atX,a.z-live.atZ)>5)))release()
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
    physics.step()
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
    live.ticks++
    track.ticks++
    track.impacts+=model.state.impacts-wasImpact
    track.returns+=model.state.returns-before
    slot.group.updateMatrixWorld(true)
    last={id:a.id,owner:model.state.owner,phase:model.frame?.state??model.frame?.mode,
      recovery:model.state.recovery,event:model.state.event,acceptedNs:model.state.acceptedNs,center:model.frame?.center?.toArray?.(),velocity:model.frame?.velocity?.toArray?.(),
      mass:model.frame?.mass,spin:model.frame?.spin,tilt:model.frame?.tilt,margin:model.frame?.margin,gap:model.frame?.gap,headingDelta:model.frame?.headingDelta,control:model.frame?.control,
      contacts:model.frame?.contacts?.length??0,contactRows:model.frame?.contacts?.map(c=>({id:c.id,planted:c.planted,error:c.error,signed:c.signed,point:c.point?.toArray?.(),sole:c.sole?.toArray?.(),target:c.target?.toArray?.()})),impacts:track.impacts,returns:track.returns,
      joints:physics.articulatedJoints,ticks:track.ticks,hosts:track.hosts,creationMs:live.creationMs,stepMs:performance.now()-started,x:a.x,z:a.z,
      poseClock:poseBefore===null?null:{before:poseBefore,after:poseAfter,slotLast:slot.last,loads:{...loads}}}
    return true
  }
  return {before,step,takePush,acceptsImpact,dynamic,owns,dispose(){release();track=null;last=null},get receipt(){return last},get releaseReceipt(){return released}}
}
