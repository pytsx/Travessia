import { clamp, random } from './physics.js'

// Rain, fog, electrical activity. Automatic fronts have a calm interval
// followed by a gradual build-up and a longer clearing after the squall.
const fronts = { clear: [0, 0, 0], rain: [0.58, 0.24, 0], storm: [1, 0.48, 1], fog: [0, 1, 0] }
const modes = ['auto', 'rain', 'storm', 'fog', 'clear']
const route = ['clear', 'rain', 'storm', 'fog']
function ease(x) {
  const u = clamp(x, 0, 1)
  return u * u * (3 - 2 * u)
}
const mix = (a, b, k) => a + (b - a) * k

// One clock per run. The game advances it on simulation ticks, never from
// wall time or the extra cameras used for shadow and reflection passes.
export function climate({ hour = 9, daySeconds = 360, seed = 0, checkpoint, automaticSpanScale=1, automaticSeed=seed } = {}) {
  if (!Number.isFinite(hour) || !Number.isFinite(daySeconds) || daySeconds <= 0)
    throw new RangeError('Invalid solar clock')
  if(!Number.isFinite(automaticSpanScale)||automaticSpanScale<1||automaticSpanScale>4||!Number.isInteger(automaticSeed))throw new RangeError('Invalid automatic weather clock')
  const rng = random(seed)
  const localSpan = 30 + 6 * rng(),
    span = (automaticSeed===seed?localSpan:30+6*random(automaticSeed)())*automaticSpanScale,
    phase = rng() * 7,
    interval = 9 + rng() * 4
  const globalRng=random(automaticSeed);globalRng();const automaticPhase=globalRng()*7
  const state = { time: 0, mode: 'auto', rain: 0, fog: 0, storm: 0, windTravel: 0 }
  let transition = -Infinity,
    source,
    skip = -Infinity,
    from = 0,
    to = 0
  function updateClock(t,automaticTime=t) {
    if (!Number.isFinite(t) || t < state.time||!Number.isFinite(automaticTime)||automaticTime<0)
      throw new RangeError('Expected monotonic simulation time')
    const dt = t - state.time
    const slot = automaticTime / span,
      index = Math.floor(slot) % 4
    const auto = state.mode === 'auto'
    const first = fronts[auto ? route[index] : state.mode]
    const second = auto ? fronts[route[(index + 1) % 4]] : first
    const blend = ease(((slot % 1) - 0.53) / 0.47)
    const k = ease((t - transition) / 2.4)
    const sample = (i) => mix(source?.[i] ?? 0, mix(first[i], second[i], blend), k)
    const rain = (state.rain = sample(0)),
      fog = (state.fog = sample(1)),
      storm = (state.storm = sample(2))
    state.time = t
    state.hour =
      (((hour + (24 * t) / daySeconds + mix(from, to, ease((t - skip) / 3))) % 24) + 24) % 24
    const angle = ((state.hour - 6) * Math.PI) / 12
    const altitude = Math.sin(angle)
    state.day = ease((altitude + 0.23) / 0.51)
    state.twilight = 1 - ease(Math.abs(altitude) / 0.42)
    state.altitude = altitude
    state.azimuth = -Math.cos(angle) * (altitude >= 0 ? 1 : -1)
    const gustTime=auto&&automaticSpanScale!==1?automaticTime:t
    const gustPhase=auto&&automaticSpanScale!==1?automaticPhase:phase
    const gust = 0.5 + 0.3 * Math.sin(gustTime * 1.42 + gustPhase) + 0.2 * Math.sin(gustTime * 2.03)
    state.wind = 1 + rain * 0.38 + storm * (0.5 + gust * 0.66)
    state.windTravel += dt * state.wind
    state.swell = 1 + rain * 0.14 + storm * 0.23
    const age = (t + phase) % interval
    // A single soft pulse per strike, followed by a delayed low rumble.
    state.flash = storm * ease(age / 0.075) * (1 - ease((age - 0.075) / 0.59))
    state.thunder = storm * ease((age - 1.25) / 0.13) * (1 - ease((age - 1.4) / 3.8))
    return state
  }
  function update(t){return updateClock(t)}
  function set(mode) {
    if (!modes.includes(mode)) throw new RangeError('Unknown weather')
    transition = state.time
    source = [state.rain, state.fog, state.storm]
    state.mode = mode
    return mode
  }
  function advance() {
    from = mix(from, to, ease((state.time - skip) / 3))
    to += 6
    skip = state.time
    return (((hour + (24 * state.time) / daySeconds + to) % 24) + 24) % 24
  }
  update(0)
  // An optional small checkpoint stores only clock state, not mutable grids.
  // Invalid/older save records safely retain the normal initial weather.
  const finiteTime=(v)=>Number.isFinite(v)&&v>=0&&v<=1e9
  const saved=checkpoint
  if(saved?.version===1&&finiteTime(saved.time)&&finiteTime(saved.windTravel)&&modes.includes(saved.mode)&&
    (saved.transition===null||finiteTime(saved.transition)&&saved.transition<=saved.time)&&
    (saved.skip===null||finiteTime(saved.skip)&&saved.skip<=saved.time)&&
    [saved.from,saved.to].every(v=>Number.isFinite(v)&&Math.abs(v)<=1e9)&&
    (saved.source===null||Array.isArray(saved.source)&&saved.source.length===3&&saved.source.every(v=>Number.isFinite(v)&&v>=0&&v<=1))){
    transition=saved.transition??-Infinity;skip=saved.skip??-Infinity
    source=saved.source??undefined;from=saved.from;to=saved.to
    state.time=saved.time;state.mode=saved.mode;state.windTravel=saved.windTravel
    update(saved.time)
  }
  return {
    state,
    update,
    updateAutomatic: updateClock,
    set,
    advance,
    checkpoint:()=>({version:1,time:state.time,mode:state.mode,windTravel:state.windTravel,
      transition:Number.isFinite(transition)?transition:null,source:source?.slice()??null,
      skip:Number.isFinite(skip)?skip:null,from,to}),
    next: () => set(modes[(modes.indexOf(state.mode) + 1) % modes.length]),
  }
}

// Reuse one local noise buffer and two filtered buses, even over long storms.
export function weatherAudio(output) {
  const ctx = output.context
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate)
  const data = buffer.getChannelData(0),
    rng = random(128)
  for (let i = 0; i < data.length; i++) data[i] = rng() * 2 - 1
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true
  function band(freq) {
    const eq = ctx.createBiquadFilter(),
      gain = ctx.createGain()
    eq.type = 'lowpass'
    eq.frequency.value = freq
    gain.gain.value = 0
    source.connect(eq).connect(gain).connect(output)
    return gain.gain
  }
  const rain = band(4100),
    thunder = band(112)
  source.start()
  let lastRain = 0,
    lastThunder = 0
  return (state) => {
    const r = state?.rain ?? 0,
      t = state?.thunder ?? 0
    if (lastRain !== r) rain.setTargetAtTime(0.18 * r, ctx.currentTime, 0.09)
    if (lastThunder !== t) thunder.setTargetAtTime(2.8 * t, ctx.currentTime, 0.05)
    lastRain = r
    lastThunder = t
  }
}
