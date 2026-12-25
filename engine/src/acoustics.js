// One local effects bus per AudioContext. Narrative voice and music stay with the game.
export const footsteps = Object.freeze({
  soil: [0.94, 2250],
  stone: [1.16, 6800],
  ice: [1.34, 9400],
  wood: [0.79, 3300],
  water: [0.72, 1400],
  mud: [0.76, 1050],
})
export function spatialAudio(output, { limit = 16, blocked = () => false } = {}) {
  const c = output?.context
  if (!c?.createPanner || !c.listener || !c.createConvolver) return null
  if (!Number.isInteger(limit) || limit < 1 || limit > 64) throw new RangeError('voices')
  const voices = new Map(),
    bus = c.createGain(),
    send = c.createGain(),
    room = c.createConvolver()
  bus.connect(output)
  const impulse = c.createBuffer(1, Math.ceil(c.sampleRate * 0.82), c.sampleRate)
  const samples = impulse.getChannelData(0)
  let seed = 731
  for (let i = Math.floor(c.sampleRate * 0.027); i < samples.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    samples[i] = (seed / 2147483648 - 1) * (1 - i / samples.length) ** 3
  }
  room.channelCountMode = 'explicit'
  room.channelCount = 2
  room.buffer = impulse
  send.gain.value = 0
  send.connect(room).connect(bus)
  let next = 0,
    muted = false,
    disposed = false,
    last = -Infinity,
    space = 0
  const ear = { x: 0, y: 0, z: 0 }
  function stop(id) {
    const voice = voices.get(id)
    if (!voice) return
    voices.delete(id)
    voice.node.onended = null
    voice.node.stop()
    for (const n of [voice.node, voice.filter, voice.gain, voice.pan]) n.disconnect()
  }
  function locate(obj, x, y, z) {
    if (obj.positionX) {
      obj.positionX.value = x
      obj.positionY.value = y
      obj.positionZ.value = z
    } else obj.setPosition(x, y, z)
  }
  function refresh(v) {
    const occluded = !!blocked(ear, v.pos)
    if (v.occluded === occluded) return
    v.occluded = occluded
    v.filter.frequency.setTargetAtTime(
      occluded ? Math.min(740, v.cutoff) : v.cutoff,
      c.currentTime,
      0.035,
    )
    v.gain.gain.setTargetAtTime(v.level * (occluded ? 0.35 : 1), c.currentTime, 0.035)
  }
  function setSource(id, { x, y = 0, z }) {
    const v = voices.get(id)
    if (!v) return false
    Object.assign(v.pos, { x, y, z })
    locate(v.pan, x, y, z)
    return true
  }
  function setListener({ position, quaternion: q }, amount = 0) {
    if (disposed) return
    const { x, y, z, w } = q,
      l = c.listener
    Object.assign(ear, { x: position.x, y: position.y, z: position.z })
    locate(l, ear.x, ear.y, ear.z)
    const fx = -2 * (x * z + w * y),
      fy = 2 * (w * x - y * z),
      fz = 2 * (x * x + y * y) - 1,
      ux = 2 * (x * y - w * z),
      uy = 1 - 2 * (x * x + z * z),
      uz = 2 * (y * z + w * x)
    if (l.forwardX) {
      l.forwardX.value = fx
      l.forwardY.value = fy
      l.forwardZ.value = fz
      l.upX.value = ux
      l.upY.value = uy
      l.upZ.value = uz
    } else l.setOrientation(fx, fy, fz, ux, uy, uz)
    if (space !== amount) {
      space = amount
      send.gain.setTargetAtTime(amount, c.currentTime, 0.09)
    }
    if (c.currentTime - last >= 0.1) {
      for (const v of voices.values()) refresh(v)
      last = c.currentTime
    }
  }
  function play(
    buffer,
    {
      position,
      level = 1,
      rate = 1,
      offset = 0,
      duration,
      loop = false,
      reference = 4,
      cutoff = 16000,
    } = {},
  ) {
    if (!buffer || disposed || muted) return
    if (voices.size >= limit) {
      let oldest
      for (const [id, v] of voices)
        if (!v.node.loop) {
          oldest = id
          break
        }
      if (oldest === undefined) return
      stop(oldest)
    }
    const id = ++next,
      node = c.createBufferSource(),
      pan = c.createPanner(),
      filter = c.createBiquadFilter(),
      gain = c.createGain()
    node.buffer = buffer
    node.loop = loop
    node.playbackRate.value = rate
    pan.panningModel = 'equalpower'
    pan.distanceModel = 'inverse'
    pan.refDistance = reference
    pan.maxDistance = 180
    filter.type = 'lowpass'
    filter.frequency.value = cutoff
    gain.gain.value = level
    // Smooth short atlas slices and procedural noise at the cut points.
    if (!loop) {
      const env = c.createGain(),
        now = c.currentTime,
        span = (duration ?? buffer.duration - offset) / rate
      env.gain.setValueAtTime(0, now)
      env.gain.linearRampToValueAtTime(1, now + Math.min(0.006, span * 0.2))
      env.gain.setValueAtTime(1, now + span - Math.min(0.09, span * 0.4))
      env.gain.linearRampToValueAtTime(0, now + span)
      node.connect(env).connect(filter)
    } else node.connect(filter)
    filter.connect(gain).connect(pan).connect(bus)
    pan.connect(send)
    const v = { node, pan, filter, gain, pos: {}, level, cutoff }
    voices.set(id, v)
    setSource(id, position ?? ear)
    refresh(v)
    node.onended = () => stop(id)
    if (duration !== undefined) node.start(c.currentTime, offset, duration)
    else node.start(c.currentTime, offset)
    return id
  }
  function clear() {
    for (const id of voices.keys()) stop(id)
  }
  function mute(value) {
    if (muted === value) return
    muted = value
    bus.gain.value = muted ? 0 : 1
    if (muted) clear()
  }
  return {
    play,
    stop,
    clear,
    setListener,
    setSource,
    mute,
    get count() {
      return voices.size
    },
    get room() {
      return space
    },
    dispose() {
      disposed = true
      clear()
      send.disconnect()
      room.disconnect()
      bus.disconnect()
    },
  }
}
