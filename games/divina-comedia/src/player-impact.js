// Divina's presentation profile; numbers are visual, not physical force.
// Damage strength is based on accepted HP loss; a block/parry uses incoming
// attack severity at a reduced scale. No arbitrary direction at zero distance.
export const playerImpactProfile = Object.freeze({
  attackRate: 30, recoveryRate: 8, maxTranslation: .23, maxRotation: .06, capacity: 3,
})
// Accepted HP damage is heavier than a cosmetic cast/guard response. The
// previously approved cast/guard profile above is deliberately unchanged.
// Angular displacement is an actual temporary aiming condition; its clock
// is fixed-step simulation time, never a render-frame or camera input clock.
export const playerHitProfile = Object.freeze({
  attackRate: 34, recoveryRate: 6.5, maxTranslation: .34, maxRotation: .145, capacity: 3,
  aimRadians: .20,
})
export function isDamageImpact(type) {
  return type === 'melee' || type === 'projectile' || type === 'area'
}
// World-to-player local basis, without touching the input heading. Camera
// yaw agrees with +X-right, -Z-forward; pitch increases upward.
export function hitAim(sample, yaw, pitch) {
  if(!Math.hypot(sample.x,sample.y,sample.z))return {yaw,pitch,roll:0}
  const sy=Math.sin(yaw),cy=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch)
  const right=sample.x*cy+sample.z*sy
  const up=-sample.x*sy*sp+sample.y*cp+sample.z*cy*sp
  const back=-sample.x*sy*cp-sample.y*sp+sample.z*cy*cp
  const dyaw=right*playerHitProfile.aimRadians
  const dpitch=(back*.95+up*.30)*playerHitProfile.aimRadians
  return {yaw:yaw+dyaw,pitch:Math.max(-1.49,Math.min(1.49,pitch+dpitch)),
    roll:-right*.25*sample.maxRotation}
}
const scale = Object.freeze({ melee: 1, projectile: .85, area: 1.12, guard: .48, parry: .26 })
export function playerImpact(type, amount, player, origin, travel) {
  const d = travel ?? { x: player.x - origin?.x, y: 0, z: player.z - origin?.z }
  const length = Math.hypot(d.x, d.y ?? 0, d.z)
  if (!Number.isFinite(length) || length < 1e-6 || !Number.isFinite(amount) ||
      amount <= 0 || !Object.hasOwn(scale, type)) return null
  return {
    direction: { x: d.x / length, y: (d.y ?? 0) / length, z: d.z / length },
    strength: Math.min(1, Math.sqrt(amount / 32) * scale[type]),
    type,
  }
}

// Independent visual intensity derived exclusively from HP actually lost.
// No direction is required: a coincident area hit can still hurt.
export function woundStrength(amount) {
  return Number.isFinite(amount) && amount > 0 ? Math.min(1, Math.sqrt(amount / 32)) : 0
}
export function woundOpacity(hurt, strength, motion) {
  if (!motion || !Number.isFinite(hurt) || !Number.isFinite(strength)) return 0
  const t = Math.min(1, Math.max(0, hurt / .4))
  return .66 * Math.min(1, Math.max(0, strength)) * t * t
}

// Visual contact envelope: exact projectile intersection when supplied;
// melee/area only know source/target, so use a modest source-facing chest
// surface approximation rather than inventing a collision point.
export function playerBlood(amount, player, eye, origin, contact) {
  const strength = woundStrength(amount)
  if (!strength || ![player.x,player.z,eye].every(Number.isFinite)) return null
  const direction = playerImpact('melee',amount,player,contact?.origin??origin,contact?.travel)?.direction ?? null
  const point = contact?.point
  const at = point && [point.x,point.y,point.z].every(Number.isFinite)
    ? {x:point.x,y:point.y,z:point.z}
    : {x:player.x-(direction?.x??0)*.25,y:eye-.38,z:player.z-(direction?.z??0)*.25}
  return {kind:'blood',at:{...at,world:true},n:Math.min(10,3+Math.round(7*strength)),strength,direction}
}
