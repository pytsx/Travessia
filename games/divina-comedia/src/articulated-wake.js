// One native emitter per actor. A submerged centre alone cannot witness
// a crossing. Compare each measured displaced volume with its calibrated
// maximum and keep the strongest partially immersed segment, not a point
// interpolated between limbs on opposite banks.
export function articulatedWake(rows,id,profile){
  let best=null
  for(const r of rows){
    if(r.body!==id)continue
    const v=profile.segments[r.segment]?.displacedVolume
    if(!(Number.isFinite(v)&&v>0&&Number.isFinite(r.wetVolume)&&r.wetVolume>0&&r.wetVolume<v*(1-1e-9)))continue
    if(!Array.isArray(r.center)||r.center.length!==3||!r.center.every(Number.isFinite))continue
    if(!Number.isFinite(r.dragWork)||r.dragWork>=0)continue
    const [x,,z]=r.center
    // Drag work is dissipated in the water frame. Visual amplitude only.
    const fraction=r.wetVolume/v
    const power=-r.dragWork*4*fraction*(1-fraction)
    if(power>0&&(!best||power>best.power))best={x,z,power}
  }
  return best?Object.freeze({x:best.x,z:best.z,strength:Math.min(1.42,Math.sqrt(best.power))}):null
}

// Undefined leaves the ordinary KCC source untouched. Null explicitly
// suppresses it during a dry, still or fully immersed physical lease.
export function actorWaterContact(game,field,m,time){
  if(!(m.hp>0))return null
  const physical=game.dizimoPilot?.waterContact?.(m,field)
  if(physical!==undefined)return physical
  const depth=field.submerged(m,time,game.climate.state.swell)
  return depth>.01?{x:m.x,z:m.z,strength:Math.min(1.42,.18+m.moving*.27+Math.abs(m.vy)*.14)}:null
}
