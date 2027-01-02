// Presentation only. The owner supplies dt, audio state and the already posed head.
import catalog from './facial-catalog.json' with { type: 'json' }
import { bindFace } from './facial-bindings.js'

const freeze = value => {
  if (value && typeof value === 'object') {
    for (const item of Object.values(value)) freeze(item)
    Object.freeze(value)
  }
  return value
}
export const facialCatalog = freeze(catalog)
const { poses, visemes } = facialCatalog
const limits = { closure: 1, yaw: .38, pitch: .24, brow: 1, tilt: 1, asymmetry: 1,
  jaw: 1, smile: 1, frown: 1, cheek: 1, press: 1, round: 1, stretch: 1, bite: 1, tongue: 1 }
const channels = Object.keys(limits)
const signed = ['yaw', 'pitch', 'brow', 'tilt', 'asymmetry']
const speechShapes = ['press','round','stretch','bite','tongue']
const state = () => Object.fromEntries(channels.map(key => [key, 0]))
const clamp = (n, min = 0, max = 1) => Math.max(min, Math.min(max, n))
const ease = x => (x = clamp(x), x*x*(3-2*x))
function number(n, min, max) {
  if (!Number.isFinite(n) || n < min || n > max) throw new RangeError('Facial parameter out of range')
  return n
}
function fields(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(k => !keys.includes(k))) throw new RangeError('Unknown facial field')
}
function layer(raw) {
  fields(raw, ['emotion','duration','fadeIn','fadeOut','intensity','priority','blend','target','attention','mask'])
  const { emotion, duration = emotion === 'blink' ? .18 : 2, fadeIn = Math.min(.18,duration*.4),
    fadeOut = Math.min(.25,duration*.6), intensity = 1, priority = 0, blend = 'mix',
    attention = 1, target, mask = channels } = raw
  if (!Object.hasOwn(poses,emotion) || typeof emotion !== 'string' || !['mix','add'].includes(blend) ||
      !Number.isInteger(priority) || !Array.isArray(mask) || !mask.length || mask.length > channels.length ||
      mask.some(k => !channels.includes(k)) || new Set(mask).size !== mask.length)
    throw new RangeError('Invalid facial layer')
  number(duration,.05,120)
  number(fadeIn,.01,duration)
  number(fadeOut,.01,duration)
  number(intensity,0,1)
  number(priority,0,99)
  number(attention,0,1)
  const result = { emotion, duration, fadeIn, fadeOut, intensity, priority, blend, attention, mask: [...mask] }
  if (target !== undefined) {
    fields(target, ['x','y','z'])
    result.target = {}
    for (const key of ['x','y','z']) result.target[key] = number(target[key],-1e6,1e6)
  }
  return result
}
export function facialRecipe(input) {
  fields(input,['version','layers'])
  if (input.version !== 1 || !Array.isArray(input.layers) || !input.layers.length || input.layers.length > 8)
    throw new RangeError('Expected facial recipe v1 with 1–8 layers')
  return freeze({version:1, layers: Array.from(input.layers, layer)})
}

// Markers come from the clip owner. With no markers the only evidence is
// energy, never a guessed phoneme, intention or gameplay event.
export function speechTrack(buffer, { offset = 0, duration = buffer.duration-offset, markers = [], phonetic = false } = {}) {
  number(offset,0,buffer.duration)
  number(duration,.001,buffer.duration-offset+.001)
  let last = -1
  const cues = markers.map(([at,id]) => {
    if (number(at,0,duration) <= last || typeof id !== 'string' || !Object.hasOwn(visemes,id))
      throw new RangeError('Invalid viseme marker')
    last = at
    return [at,id]
  })
  const pcm = buffer.getChannelData(0), rate = buffer.sampleRate
  const start = Math.round(offset*rate), end = Math.min(pcm.length,Math.round((offset+duration)*rate))
  const articulation = {jaw:0, press:0, round:0, stretch:0, bite:0, tongue:0}
  const sample = {level:0, viseme:null, articulation:null}
  return seconds => {
    if (!Number.isFinite(seconds) || seconds < 0 || seconds >= duration) return null
    const i = start + Math.floor(seconds*rate)
    const a = Math.max(start,i-Math.round(rate*.012)), b = Math.min(end,i+Math.round(rate*.012))
    let power = 0
    for (let k=a;k<b;k++) power += pcm[k]*pcm[k]
    sample.level = clamp((Math.sqrt(power/Math.max(1,b-a))-.006)*9)
    let lo = 0, hi = cues.length
    while (lo < hi) {
      const mid = (lo+hi) >>> 1
      if (cues[mid][0] <= seconds) lo = mid+1
      else hi = mid
    }
    sample.viseme = lo ? cues[lo-1][1] : null
    sample.articulation = null
    if (cues.length) {
      const previous = lo ? visemes[cues[lo-1][1]] : null
      const next = cues[lo]
      // Reach the next viseme at its timestamp, regardless of render cadence.
      const interval = next ? next[0]-(cues[lo-1]?.[0] ?? 0) : 0
      // In a short neural stop the entire interval may be just two frames.
      // Keep the seal for a video frame and anticipate it from the vowel.
      const contact = previous?.press || previous?.bite
      const lead = !phonetic ? Math.min(.018,interval*.5) :
        Math.min(.055,interval*.68,contact ? Math.max(.004,interval-.039) : interval)
      const blend = lead ? ease(1-(next[0]-seconds)/lead) : 0
      const upcoming = next ? visemes[next[1]] : null
      // Voiceless phone positions survive troughs in amplitude. The
      // unmarked and legacy clip contracts retain their amplitude response.
      const opening = shape => (shape?.jaw ?? 1) * (!phonetic ? sample.level :
        shape?.bite ? 1 : .89+.11*sample.level)
      articulation.jaw = opening(previous)*(1-blend) + opening(upcoming)*blend
      for (const key of speechShapes)
        articulation[key] = (previous?.[key] ?? 0)*(1-blend) + (upcoming?.[key] ?? 0)*blend
      sample.articulation = articulation
    }
    return sample
  }
}

export function createFacialPresentation(features, options) {
  const binding = bindFace(features,options)
  const goal = state(), pose = state(), aim = state()
  const layers = []
  let elapsed = 0, hidden = false, disposed = false
  function reset() {
    for (const key of channels) pose[key] = 0
    binding.reset()
  }
  function play(recipe) {
    const next = facialRecipe(recipe)
    if (disposed || next.layers.length+layers.length > 8) throw new RangeError('Facial capacity unavailable')
    const handle = {}
    for (const spec of next.layers) {
      const values = spec.emotion === 'neutral' ? state() : {...poses[spec.emotion]}
      if (spec.target) values.yaw = values.pitch = 0
      const keys = Object.keys(values).filter(k => spec.mask.includes(k))
      layers.push({handle,spec,values,keys,age:0,release:null})
    }
    layers.sort((a,b)=>a.spec.priority-b.spec.priority)
    return handle
  }
  function cancel(handle) {
    for (const item of layers)
      if ((!handle || item.handle === handle) && item.release === null) item.release = item.age
  }
  function step(dt, { time, lod = 'near', speech, reducedMotion = false } = {}) {
    if (disposed) return
    number(dt,0,Number.MAX_VALUE)
    elapsed = time === undefined ? elapsed+dt : number(time,0,Number.MAX_VALUE)
    const skip = lod === 'hidden' || reducedMotion
    for (const k of channels) goal[k] = 0
    for (let i=0;i<layers.length;) {
      const item = layers[i]
      const { spec:s, values, keys } = item
      const t = item.age += dt
      if (t >= s.duration || (item.release !== null && t-item.release >= s.fadeOut)) {
        layers.splice(i,1)
        continue
      }
      i++
      if (skip) continue
      const weight = s.intensity * ease((item.release ?? t)/s.fadeIn) *
        ease((s.duration-t)/s.fadeOut) * (item.release === null ? 1 : ease(1-(t-item.release)/s.fadeOut))
      if (s.target && lod === 'near') {
        binding.focus(s.target,aim)
        values.yaw = clamp(aim.yaw,-limits.yaw,limits.yaw)*s.attention
        values.pitch = clamp(aim.pitch,-limits.pitch,limits.pitch)*s.attention
      }
      for (const key of keys) goal[key] += weight * (values[key] - (s.blend === 'mix' ? goal[key] : 0))
    }
    if (skip) {
      if (!hidden) reset()
      hidden = true
      return
    }
    hidden = false
    if (speech && Number.isFinite(speech.level)) {
      const level = clamp(speech.level)
      const shape = Object.hasOwn(visemes,speech.viseme) ? visemes[speech.viseme] : null
      goal.jaw = level * (shape?.jaw ?? 1)
      for (const key of speechShapes) goal[key] = shape?.[key] ?? 0
    }
    const markedSpeech = speech?.articulation
    for (const k of channels) {
      const max = limits[k]
      if (markedSpeech && (k === 'jaw' || speechShapes.includes(k)) && Number.isFinite(markedSpeech[k])) {
        pose[k] = lod !== 'near' && k !== 'jaw' ? 0 : clamp(markedSpeech[k])
        continue
      }
      const target = lod !== 'near' && !['closure','jaw'].includes(k) ? 0 :
        clamp(goal[k],signed.includes(k) ? -max : 0,max)
      const response = k === 'closure' ? 95 : k === 'jaw' ? 46 : 24
      pose[k] += (target-pose[k]) * -Math.expm1(-dt*response)
      if (Math.abs(pose[k]) < 1e-6) pose[k] = 0
    }
    binding.apply(pose,elapsed)
    return pose
  }
  function neutralize(immediate = false) {
    if (!immediate) return cancel()
    layers.length = 0
    reset()
  }
  return {play, cancel, neutralize, step, capabilities: binding.capabilities,
    express(emotion,target,duration) { return play({version:1,layers:[{emotion,target,duration}]}) },
    get active() { return layers.length },
    dispose() {
      if (disposed) return
      neutralize(true)
      binding.dispose()
      disposed = true
    },
  }
}
