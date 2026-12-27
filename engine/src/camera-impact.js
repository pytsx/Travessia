// Presentation only: a world-space impulse accumulator with a fast attack and
// slower, non-oscillatory recovery. Both roots are real and negative, so a
// single impact never overshoots. Exact integration is independent of frame rate.
export function createCameraImpact({
  attackRate = 30, recoveryRate = 8, maxTranslation = .22, maxRotation = .055,
  capacity = 3,
} = {}) {
  if (![attackRate, recoveryRate, maxTranslation, maxRotation, capacity].every(Number.isFinite) ||
      recoveryRate <= 0 || attackRate <= recoveryRate || attackRate > 100 ||
      maxTranslation < 0 || maxTranslation > .5 || maxRotation < 0 || maxRotation > .15 ||
      capacity < 1 || capacity > 8) throw new RangeError('camera impact profile')
  const x = [0, 0, 0], v = [0, 0, 0]
  // A unit impulse peaks at a unit unsaturated displacement.
  const peakTime = Math.log(attackRate / recoveryRate) / (attackRate - recoveryRate)
  const impulseVelocity = (attackRate - recoveryRate) /
    (Math.exp(-recoveryRate * peakTime) - Math.exp(-attackRate * peakTime))
  function reset() { x.fill(0); v.fill(0) }
  function impulse(direction, strength = 1) {
    const d = [direction?.x, direction?.y ?? 0, direction?.z]
    if (!d.every(Number.isFinite) || !Number.isFinite(strength) || strength <= 0) return false
    const length = Math.hypot(...d)
    if (length < 1e-6) return false
    // Limit incoming velocity, not position: a new hit cannot jump the pose.
    const magnitude = impulseVelocity * Math.min(1, strength)
    const limit = impulseVelocity * capacity
    for (let i = 0; i < 3; i++) v[i] += d[i] / length * magnitude
    const speed = Math.hypot(...v)
    if (speed > limit) for (let i = 0; i < 3; i++) v[i] *= limit / speed
    return true
  }
  function sample() {
    // Smooth radial saturation, the total displacement/rotation is bounded
    // regardless of the number or direction of overlapping impulses.
    const length = Math.hypot(...x)
    const gain = length > 1e-9 ? Math.tanh(length) / length : 1
    return { x: x[0] * gain, y: x[1] * gain, z: x[2] * gain, maxTranslation, maxRotation }
  }
  function update(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return sample()
    const a = Math.exp(-attackRate * dt), b = Math.exp(-recoveryRate * dt)
    for (let i = 0; i < 3; i++) {
      const slow = (v[i] + attackRate * x[i]) / (attackRate - recoveryRate)
      const fast = x[i] - slow
      x[i] = slow * b + fast * a
      v[i] = -recoveryRate * slow * b - attackRate * fast * a
    }
    if (Math.hypot(...x) + Math.hypot(...v) / impulseVelocity < 1e-6) reset()
    return sample()
  }
  return { impulse, update, sample, reset }
}

// Build one presentation impulse from an already accepted projectile
// release. Travel is the actual world-space velocity, never an input wish.
// This helper does not emit shots, apply force, advance time or own a queue.
// Reuse the same bounded, non-ringing impact solver for recovery.
export function projectileRecoil(travel,{strength=.58,lift=.10}={}){
  const d=[travel?.x,travel?.y??0,travel?.z]
  if(!d.every(Number.isFinite)||!Number.isFinite(strength)||strength<=0||strength>1||
      !Number.isFinite(lift)||Math.abs(lift)>.25)return null
  const length=Math.hypot(...d)
  if(!Number.isFinite(length)||length<1e-6)return null
  const x=-d[0]/length,y=-d[1]/length+lift,z=-d[2]/length
  const norm=Math.hypot(x,y,z)
  return {direction:{x:x/norm,y:y/norm,z:z/norm},strength}
}
