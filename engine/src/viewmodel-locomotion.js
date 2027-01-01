import { MathUtils as M } from 'three'
const clamp = M.clamp
const turn = (a,b) => Math.atan2(Math.sin(b-a),Math.cos(b-a))

// A presentation-only, camera-local response to measured actor travel.
// Native gait remains the distance clock; this never advances a clip or
// moves the actor. Teleports/invalid deltas reset the visual response.
export function viewmodelLocomotion() {
  let last
  const result = {speed:0, move:0, sprint:0, pitch:0, yaw:0, stride:0, stepWeight:1}
  let forward=0, lateral=0
  return {
    update(dt, body, gait, pitch=0) {
      const x=body?.x,z=body?.z, heading=body?.yaw ?? 0
      const current={x,z,heading,pitch}
      const valid = [x,z,heading,pitch,dt].every(Number.isFinite)
      const distance=last && valid ? Math.hypot(x-last.x,z-last.z):0
      if (!last || !valid || dt < 0 || dt>.22 || distance>Math.max(1,dt*14)) {
        last=valid?current:undefined
        forward=lateral=0
        Object.assign(result,{speed:0,move:0,sprint:0,pitch:0,yaw:0,stride:0,stepWeight:body?.grounded===false?0:1})
        return result
      }
      if(dt===0)return result
      const dx=x-last.x,dz=z-last.z
      const f=(dx*Math.sin(heading)-dz*Math.cos(heading))/dt
      const l=(dx*Math.cos(heading)+dz*Math.sin(heading))/dt
      const prevF=forward,prevL=lateral
      forward=M.damp(forward,clamp(f,-12,12),18,dt)
      lateral=M.damp(lateral,clamp(l,-12,12),18,dt)
      const af=clamp((forward-prevF)/dt,-22,22)
      const al=clamp((lateral-prevL)/dt,-22,22)
      const yawRate=clamp(turn(last.heading,heading)/dt,-6,6)
      const pitchRate=clamp((pitch-last.pitch)/dt,-6,6)
      last=current
      result.speed=Math.hypot(forward,lateral)
      result.move=M.smoothstep(result.speed,.08,1.2)
      result.sprint=M.smoothstep(result.speed,4.8,6.6)
      // KCC flight freezes the heel phase. Release that step on both arms
      // without losing horizontal inertia, speed or the master distance clock.
      result.stepWeight=M.damp(result.stepWeight,body.grounded===false?0:1,18,dt)
      result.stride=Math.sin((gait?.phase ?? 0)*Math.PI*2)*result.move*result.stepWeight
      // Low-pass bounded inertia, settled to zero at rest. No free-running
      // oscillator: only displacement, angular rates and the master gait.
      result.pitch=M.damp(result.pitch,clamp(af*.006-pitchRate*.018,-.14,.14),13,dt)
      result.yaw=M.damp(result.yaw,clamp(-al*.005+yawRate*.025,-.16,.16),13,dt)
      return result
    },
  }
}
