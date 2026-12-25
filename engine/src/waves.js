// Components [kx, kz, angular frequency, amplitude], in radians, seconds and metres.
// Both the physics sampler and the vertex shader consume these same coefficients.
export function waves(components) {
  if (!Array.isArray(components) || components.length > 4)
    throw new RangeError('0..4 wave components')
  const data = new Float32Array(16)
  components.forEach((v, i) => {
    if (v.length !== 4 || !v.every(Number.isFinite)) throw new TypeError('Invalid wave')
    data.set(v, i * 4)
  })
  function at(x, z, time) {
    let h = 0
    for (let i = 0; i < data.length; i += 4)
      h += data[i + 3] * Math.sin(x * data[i] + z * data[i + 1] - time * data[i + 2])
    return h
  }
  function float(body, time, length, width) {
    const x = body.x,
      z = body.z,
      s = Math.sin(body.yaw),
      c = Math.cos(body.yaw)
    const bow = at(x + (s * length) / 2, z - (c * length) / 2, time),
      stern = at(x - (s * length) / 2, z + (c * length) / 2, time)
    const right = at(x + (c * width) / 2, z + (s * width) / 2, time),
      left = at(x - (c * width) / 2, z - (s * width) / 2, time)
    return {
      height: (bow + stern + left + right) * 0.25,
      pitch: Math.atan2(bow - stern, length),
      roll: Math.atan2(right - left, width),
    }
  }
  return Object.freeze({ at, float, coefficients: () => data.slice() })
}
