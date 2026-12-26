// Game-owned visual direction/intensity, not force, aim or simulation rules.
// The existing shared camera impulse accumulator owns timing, damped recovery,
// composition with hits/locomotion, obstruction sweep and reduced-motion policy.
const profile = (forward,up,strength,charged) => Object.freeze({forward,up,strength,charged})
export const castCameraProfiles = Object.freeze({
  fire:profile(-1,.20,.24,1.55),   // recoil from actual launched Brasa
  ice:profile(-.28,-.96,.30,1.45), // heavy grounded Geada discharge
  pull:profile(1,.06,.20,1.55),    // brief tug toward the actual bound target
  heal:profile(0,1,.11,1.30),      // gentle rise, not a shot recoil
  ward:profile(-.64,-.77,.16,1.40),// braced protective stance
  bolt:profile(-.76,.65,.27,1.45), // sharp upward recoil
  gust:profile(-1,.02,.31,1.50),   // broad wind push back
  drain:profile(.78,-.62,.19,1.45),// inward pull with a downward lean
})
const ranks=Object.freeze([1,1.12,1.23])
const unit=({x,y,z})=>{
  const length=Math.hypot(x,y,z)
  return Number.isFinite(length)&&length>1e-6?{x:x/length,y:y/length,z:z/length}:null
}
// `travel` is actual projectile velocity or the selected target vector when
// available; a radial/ritual cast uses the existing authoritative aim basis.
// Return only one transient presentation event for one accepted release.
export function castCameraImpulse(id,{rank,heavy,yaw,pitch,travel=null}={}){
  if(!Object.hasOwn(castCameraProfiles,id)||!Number.isInteger(rank)||rank<1||rank>3||
    typeof heavy!=='boolean'||![yaw,pitch].every(Number.isFinite))return null
  const p=castCameraProfiles[id]
  const heading=travel?unit(travel):unit({x:Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:-Math.cos(yaw)*Math.cos(pitch)})
  if(!heading)return null
  const direction=unit({x:heading.x*p.forward,y:heading.y*p.forward+p.up,z:heading.z*p.forward})
  if(!direction)return null
  return {direction,strength:Math.min(.58,p.strength*ranks[rank-1]*(heavy?p.charged:1)),type:'cast'}
}
