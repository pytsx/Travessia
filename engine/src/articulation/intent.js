import { createArticulatedBody } from './controller.js'
import { validateBody } from './recipe.js'

const dt=1/60
const finite=(n,limit)=>Number.isFinite(n)&&Math.abs(n)<=limit
const vector=(v,limit)=>v&&[v.x,v.y,v.z].every(x=>finite(x,limit))

// One call per fixed host tick, before the sole shared rigidWorld.step.
// Reference supplies native gait loads by tip name, never a second root.
// Only already-authorized events enter this port. A denied edge is spent.
export function createIntentBody({id,rig,recipe,physics,character,body,place,contacts,skinClearance,planSteps=false,walkingResponse=false}){
  if(!Number.isSafeInteger(id)||id<1||!physics?.canAttachBody||!character?.surfaces||
    typeof place!=='function'||!body)throw TypeError('Invalid body host')
  const profile=validateBody(structuredClone(recipe),rig)
  const model=createArticulatedBody({id,rig,recipe:profile,physics,surfaces:character.surfaces,
    contacts,skinClearance,explicitHandoff:true})
  const velocity={x:0,y:0,z:0}
  let speedX=0,speedZ=0,serial=0,rest=0,attempted=false,disposed=false
  const state={id,intent:'stand',owner:'kcc',lod:'near',event:null,impacts:0,returns:0,
    recovery:null,velocity,acceptedNs:0}
  function adopt(delta){
    const next={...body}
    character.step(next,dt,{dx:delta.x,dz:delta.z})
    if(!next.grounded||Math.hypot(next.x-body.x-delta.x,next.z-body.z-delta.z)>.012)return false
    Object.assign(body,next,{moving:0,vy:0})
    place(body)
    state.returns++
    return true
  }
  function move(x,z){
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
  function absorb({point,segment,impulse},x,z){
    const f=model.frame
    if(!planSteps||model.dynamic||point||impulse.y||segment!==profile.segments[0].id||
      !body.grounded||body.moving<.12||!f?.contacts.some(c=>c.planted))return false
    const pad=f.contacts.find(c=>c.planted)
    const time=Math.sqrt(Math.max(0,f.center.y-pad.point.y)/9.81)
    const vx=velocity.x+impulse.x/f.mass,vz=velocity.z+impulse.z/f.mass
    const delta=Math.hypot(vx-x,vz-z)*time
    if(!time||delta>Math.min(...profile.supports.map(p=>p.halfLength??p.radius)))return false
    // Spend this edge once as a velocity change. Keep the ordinary
    // acceleration limit, the KCC sweep and the existing step planner.
    speedX=vx
    speedZ=vz
    return true
  }
  function step({x=0,z=0,turnRate,impact,recover=false,distance=0,important=false,locked=false,action='stand'},reference){
    if(disposed)throw Error('Disposed body')
    if((turnRate!==undefined&&!finite(turnRate,8))||!finite(x,8)||!finite(z,8)||!finite(distance,1e6)||distance<0||typeof reference!=='function'||
      typeof action!=='string'||action.length>64||[recover,important,locked].some(v=>typeof v!=='boolean'))
      throw RangeError('Invalid body intent')
    if(impact&&(!Number.isSafeInteger(impact.serial)||impact.serial<1||!vector(impact.impulse,250)||
      (impact.point!==undefined&&!vector(impact.point,1e5))||
      !profile.segments.some(s=>s.id===impact.segment)))throw RangeError('Invalid body event')
    const edge=impact&&impact.serial>serial
    if(edge)serial=impact.serial
    state.intent=action
    const far=distance>=profile.lod.far&&!important
    state.lod=far?'far':distance>profile.lod.near?'reduced':'near'
    // A gameplay writer may veto acquisition. It must wait for a real
    // handoff if already dynamic. Never tear down a falling actor to lock.
    if(locked&&edge)state.event='locked'
    if(!model.dynamic&&locked){
      state.owner='host'
      model.reset()
      speedX=speedZ=0
      return state
    }
    if(model.dynamic){
      const phase=model.frame?.state
      if(phase==='falling'&&state.recovery==='assisted')state.recovery='blocked'
      rest=phase==='resting'?rest+1:0
      if(!recover||locked){
        if(phase==='rising'){model.recover(false);state.recovery='revoked'}
      }else if(!attempted&&rest>=24){
        attempted=true
        state.recovery=model.recover(true)?'assisted':'blocked'
      }
      if(phase==='controlled'&&!edge){
        state.recovery=model.handoff(adopt)?'returned':'blocked'
      }
    }else{
      if(model.transferring&&turnRate!==undefined)x=z=0
      move(x,z)
    }
    if(!model.dynamic&&far){
      // Use the host's inexpensive reference at distance. No native
      // segments, detailed IK, reads of skin vertices or delayed impulses.
      model.reset()
      reference(body,dt)
      state.owner='kcc'
      if(edge)state.event='distance'
      return state
    }
    // Brake the previous stride before committing weight in reverse.
    const stopping=(x===0&&z===0)||(turnRate!==undefined&&x*speedX+z*speedZ<0)
    const travel=planSteps?{x:speedX,z:speedZ,turnRate,stopping,cruise:Math.hypot(x,z),acceleration:3.4}:null
    model.sample(()=>reference(body,dt),{dt,distance,grounded:body.grounded,continuous:true,travel})
    if(edge&&!locked){
      const {segment,impulse,point}=impact
      if(walkingResponse&&absorb(impact,x,z)){
        state.impacts++
        state.acceptedNs=Math.hypot(impulse.x,impulse.z)
        state.event='stride'
      }else if(!model.dynamic&&!physics.canAttachBody(profile.segments.length))state.event='capacity'
      else if(!model.impact(segment,impulse,point,velocity))state.event='unsupported'
      else{
        state.impacts++
        state.acceptedNs=Math.hypot(impulse.x,impulse.y,impulse.z)
        state.event='accepted'
        attempted=false
        rest=speedX=speedZ=0
        body.moving=0
        state.recovery=null
      }
    }
    state.owner=model.dynamic?'rapier':'kcc'
    return state
  }
  return {step,state,get frame(){return model.frame},get dynamic(){return model.dynamic},
    sectors:model.sectors,rebase:model.rebase,
    dispose(){if(!disposed){disposed=true;model.dispose()}}}
}
