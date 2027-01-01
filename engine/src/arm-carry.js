import { MathUtils as M } from 'three'

const sides=['l','r']
const bounded=(value,limit)=>Number.isFinite(value)?M.clamp(value,-limit,limit):0

// Presentation only: one set of weighted arm offsets over the native
// locomotion pose. The caller supplies semantic occupancy and the existing
// distance-clocked gait/response. Optional environmental/body offsets are
// actor-local, bounded radians; absent signals contribute exactly zero.
export function createArmCarry() {
  const presentation={l:0,r:0,carry:0,lag:{l:{pitch:0,yaw:0},r:{pitch:0,yaw:0}}}
  let initialized=false
  return {
    update(dt, response, roles, influences=null) {
      const delta=Math.max(0,Number.isFinite(dt)?dt:0)
      const move=M.clamp(response.move,0,1),sprint=M.clamp(response.sprint,0,1)
      const returning=initialized&&response.stepWeight>presentation.stepWeight
      presentation.stepWeight=response.stepWeight??1
      let carry=0
      for(const side of sides) {
        const {occupancy='free',acting=false,equipping=false}=roles[side]
        const sign=side==='r'?-1:1
        const stride=bounded(response.stride,1)*sign
        const peek=M.smoothstep(stride,.78,1)
        const held=occupancy==='held',ready=occupancy==='ready'
        const occupied=held||ready
        const idle=occupied ? .76 : .12
        // A ready but empty hand follows the base gait more freely than a
        // held object. Low carry recedes during one half of the actual step.
        const walk=held ? .72+.13*stride : ready ? .47+.22*stride : .08+.11*Math.max(0,stride)
        const run=.035+peek*.39
        const target=acting ? 1 : equipping ? .9 : M.lerp(M.lerp(idle,walk,move),run,sprint)
        presentation[side]=initialized?M.damp(presentation[side],target,acting?38:equipping?24:12,delta):target
        const passive=!(acting||equipping),lag=presentation.lag[side]
        // The first supported interval is still the landing. Limit only
        // passive camera-local chains, with the same decay as the step.
        lag.landing=passive&&returning?1-presentation.stepWeight:0
        const readyWalk=ready?move*(1-sprint):0
        const readyPitch=readyWalk*(.23-.16*stride)
        const readyYaw=sign*readyWalk*(.10-.06*stride)
        const ground=influences?.surface?.[side],body=influences?.body?.[side]
        const pitch=bounded(response.pitch,.14)+readyPitch+bounded(ground?.pitch,.08)+bounded(body?.pitch,.12)
        const yaw=bounded(response.yaw,.16)+readyYaw+bounded(ground?.yaw,.08)+bounded(body?.yaw,.12)
        // Never move an active chain with peripheral offsets (the action's
        // own IK and grip remain authoritative). Recovery is damped.
        lag.pitch=M.damp(lag.pitch,passive?bounded(pitch,.52):0,passive?14:38,delta)
        lag.yaw=M.damp(lag.yaw,passive?bounded(yaw,.40):0,passive?14:38,delta)
        if(held&&passive)carry=.30*move+.70*sprint
      }
      presentation.carry=initialized?M.damp(presentation.carry,carry,carry?12:38,delta):carry
      initialized=true
      return presentation
    },
  }
}

// On passive→action, blend from the last actually presented intact chain,
// not from the newly sampled pose. The short lead ends before the caller's
// normalized early action window; the action is never retimed. This only
// touches the camera-local arm bones, and a late-phase entry is immediate.
export function createArmEntryBlend(bones) {
  const duration=.065
  const states=Object.fromEntries(sides.map(side=>{
    const chain=['clavicle_','upperarm_','lowerarm_','hand_'].map(name=>bones[name+side])
    return [side,{chain,last:chain.map(b=>b.quaternion.clone()),from:chain.map(b=>b.quaternion.clone()),initialized:false,active:false,previousCarry:0,elapsed:duration}]
  }))
  return (dt,roles)=>{
    for(const side of sides) {
      const state=states[side],role=roles[side]
      const early=role.acting&&(role.phase??0)<.20
      if(state.initialized&&early&&!state.active&&state.previousCarry>.05){
        state.elapsed=0
        state.from.forEach((q,i)=>q.copy(state.last[i]))
      }
      if(!early)state.elapsed=duration
      if(state.elapsed<duration){
        state.elapsed=Math.min(duration,state.elapsed+Math.max(0,Number.isFinite(dt)?dt:0))
        const t=state.elapsed/duration
        state.chain.forEach((bone,i)=>bone.quaternion.slerp(state.from[i],1-t))
      }
      state.chain.forEach((bone,i)=>state.last[i].copy(bone.quaternion))
      state.active=role.acting
      state.previousCarry=role.acting||role.equipping?0:role.carryLead??0
      state.initialized=true
    }
  }
}
