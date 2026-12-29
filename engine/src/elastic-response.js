// Exact integration of one axis of an overdamped, two-real-root spring.
// Caller owns bounded arrays and computes exponentials once per timestep.
// x is displacement relative to a constant equilibrium during dt.
export function advanceOverdampedAxis(x, v, i, attackRate, recoveryRate, a, b) {
  const slow = (v[i] + attackRate * x[i]) / (attackRate - recoveryRate)
  const fast = x[i] - slow
  x[i] = slow * b + fast * a
  v[i] = -recoveryRate * slow * b - attackRate * fast * a
}
