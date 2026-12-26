import { createCameraImpact } from '@travessia/engine'
import { playerImpactProfile, playerHitProfile } from './player-impact.js'

// The accepted damage condition advances in Game.tick. The renderer owns
// only the old, unchanged cosmetic cast/block/parry layer. Compose in metres,
// not by restarting either spring. No separate camera-only damage clock.
export function createPlayerCameraImpact() {
  const cosmetic=createCameraImpact(playerImpactProfile)
  let latest=cosmetic.sample()
  function reset(){cosmetic.reset();latest=cosmetic.sample()}
  function impulse(direction,strength){return cosmetic.impulse(direction,strength)}
  function update(dt,hit,aim,enabled=true){
    const other=cosmetic.update(dt)
    if(!hit || Math.hypot(hit.x,hit.y,hit.z)<1e-7){latest=other;return latest}
    if(!enabled){latest={...other,x:0,y:0,z:0,aimLock:true,roll:0};return latest}
    const max=playerHitProfile.maxTranslation
    const ratio=other.maxTranslation/max
    const x=hit.x+other.x*ratio,y=hit.y+other.y*ratio,z=hit.z+other.z*ratio
    const norm=Math.hypot(x,y,z)
    // Identity below the knee, smooth saturation near the physical visual
    // envelope. Opposing/concurrent hits and spells cancel/add naturally.
    const knee=.85
    const gain=norm>knee?(knee+(1-knee)*Math.tanh((norm-knee)/(1-knee)))/norm:1
    latest={x:x*gain,y:y*gain,z:z*gain,maxTranslation:max,
      maxRotation:other.maxRotation,rotation:{x:other.x,y:other.y,z:other.z},
      aimLock:true,roll:aim.roll}
    return latest
  }
  return {impulse,update,reset,sample:()=>latest}
}
