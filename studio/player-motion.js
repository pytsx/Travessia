// The laboratory supplies a declarative movement profile; the engine owns
// heading, acceleration, terrain pace and collision. No game-specific combat.
import { locomotion, terrainPace, worldInputDirection } from '@travessia/engine'

export function studioMotion(profile) {
  let pending=null, dash=null, cooldown=0, count=0, last=null, mode='idle'
  function clear(body) {
    pending=dash=null;mode='idle'
    if(body){body.vx=body.vz=0;body.dash=0}
  }
  return {
    clear,
    request(direction) {
      if(profile.dash)pending=[...direction]
    },
    step(body,dt,{x=0,z=0,fast=false,jump=false},field,physics,onContact,waterClock,onSupport) {
      const basin=field.shallowWater??field.riverWater
      if(basin&&!waterClock)throw Error('Water requires the fixed simulation clock')
      const pace=basin?.pace(body,waterClock?.time,waterClock?.swell)??1
      const flow=basin?.drift(body,waterClock?.time,dt,waterClock?.swell)??{dx:0,dz:0}
      const dx=jump?0:flow.dx,dz=jump?0:flow.dz
      cooldown=Math.max(0,cooldown-dt)
      if(pending){
        const direction=worldInputDirection(body.yaw,pending)
        if(direction&&profile.dash&&!dash&&cooldown<=0&&body.grounded!==false&&!(body.vy>0)){
          const {duration,speed,recovery}=profile.dash
          dash={...direction,remaining:duration,speed}
          cooldown=duration+recovery;count++
          last={x:0,z:0,headingX:direction.x,headingZ:direction.z,steps:0}
          body.vx=body.vz=0
        }
        pending=null
      }
      if(dash){
        const beforeX=body.x,beforeZ=body.z,interval=Math.min(dt,dash.remaining)
        body.dash=dash.remaining
        // Every displacement, including a wall contact, is resolved by the
        // same native capsule used by normal walking and NPC collision.
        physics.step(body,dt,{dx:dash.x*dash.speed*interval+dx,dz:dash.z*dash.speed*interval+dz,onContact,onSupport})
        last.x+=body.x-beforeX;last.z+=body.z-beforeZ;last.steps++
        dash.remaining-=interval
        if(dash.remaining<=1e-9){dash=null;body.dash=0}
        mode='dash'
      }else{
        const sprint=fast&&!!(x||z)
        locomotion(body,x,z,(sprint?profile.sprint:profile.walk)*pace*(field.voxelDatum?1:terrainPace(body,field,x,z)),dt,{air:body.grounded===false})
        physics.step(body,dt,{jump,onContact,onSupport,...(basin?{dx:body.vx*dt+dx,dz:body.vz*dt+dz}:{})})
        mode=body.grounded===false?'air':body.moving>.05?(sprint?'run':'walk'):'idle'
      }
    },
    get stats(){return {mode,cooldown,dashCount:count,lastDash:last?{...last}:null}}
  }
}
