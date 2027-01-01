// Components [kx, kz, angular frequency, amplitude], in radians, seconds and metres.
// Both the physics sampler and the vertex shader consume these same coefficients.
export function waves(components, sharpness = 0) {
  if (!Array.isArray(components) || components.length > 4)
    throw new RangeError('0..4 wave components')
  if (!Number.isFinite(sharpness) || sharpness < 0 || sharpness > 0.45)
    throw new RangeError('Invalid crest sharpness')
  const data = new Float32Array(16)
  // The Float32 spectrum is also the GPU uniform. A finite Number can
  // overflow when packed, and sparse arrays skip Array.every/forEach.
  // Reject both before any caller prepares or mutates its terrain.
  for (let i = 0; i < components.length; i++) {
    const v = components[i]
    if (!Object.hasOwn(components, i) ||
        !(Array.isArray(v) || ArrayBuffer.isView(v)) || v.length !== 4)
      throw new TypeError('Invalid wave')
    for (let j = 0; j < 4; j++) {
      const n = v[j]
      if (!Object.hasOwn(v, j) || !Number.isFinite(n) || !Number.isFinite(Math.fround(n)))
        throw new RangeError('Invalid wave coefficient')
      data[i * 4 + j] = n
    }
  }
  function at(x, z, time, swell = 1) {
    let h = 0
    for (let i = 0; i < data.length; i += 4) {
      const s = Math.sin(x * data[i] + z * data[i + 1] - time * data[i + 2])
      h += data[i + 3] * (s + sharpness * (s * s - 0.5))
    }
    return h * swell
  }
  function float(body, time, length, width, swell = 1) {
    const x = body.x,
      z = body.z,
      s = Math.sin(body.yaw),
      c = Math.cos(body.yaw)
    const bow = at(x + (s * length) / 2, z - (c * length) / 2, time, swell),
      stern = at(x - (s * length) / 2, z + (c * length) / 2, time, swell)
    const right = at(x + (c * width) / 2, z + (s * width) / 2, time, swell),
      left = at(x - (c * width) / 2, z - (s * width) / 2, time, swell)
    return {
      height: (bow + stern + left + right) * 0.25,
      pitch: Math.atan2(bow - stern, length),
      roll: Math.atan2(right - left, width),
    }
  }
  return Object.freeze({ at, float, sharpness, coefficients: () => data.slice() })
}

// Shared legacy shallow-water locomotion factor, using depth above feet.
// Keep the existing smoothstep and knee-to-waist saturation exactly.
export function wadingPace(depth) {
  const x = Math.max(0, Math.min(1, depth / .57))
  return 1 - .43 * (x * x * (3 - 2 * x))
}

// Water-relative current and drag. Bodies in air, on bridges or ice receive no impulse.
export function wade(depth, current, dt) {
  const fraction = Math.min(1, Math.max(0, depth / 0.62))
  return { dx: current[0] * dt * fraction * fraction, dz: current[1] * dt * fraction * fraction }
}

// Integrate heave and angular response in simulation time, never in render time.
export function buoyancy(
  state,
  field,
  body,
  t,
  dt,
  length,
  width,
  response = 7,
  draft = 0,
  swell = 1,
) {
  const pose = field.float(body, t, length, width, swell)
  pose.height -= draft
  for (const key of ['height', 'pitch', 'roll']) {
    const velocity = key + 'Rate'
    const delta = (state[key] ?? pose[key]) - pose[key],
      v = state[velocity] ?? 0
    const omega = response,
      decay = Math.exp(-omega * dt)
    const c = v + omega * delta
    state[key] = pose[key] + (delta + c * dt) * decay
    state[velocity] = (v - omega * c * dt) * decay
  }
  return state
}
