// Authored references and model-space offsets, never world transforms or effects.
// Angles in radians. Hand names refer to the public standardHandCatalog.
function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const item of Object.values(value)) freeze(item)
    Object.freeze(value)
  }
  return value
}
const trunk = ['spine_01', 'spine_02', 'spine_03']
const arms = ['clavicle', 'upperarm', 'lowerarm', 'hand']
const lower = ['pelvis', 'thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r']
function entry(category, duration, options) {
  const full = category === 'posture'
  const interaction = category === 'interaction'
  const reaction = category === 'reaction'
  return {
    category, duration, intensity: 1, transition: Math.min(.18, duration * .25),
    priority: full ? 10 : interaction ? 40 : reaction ? 30 : 20,
    cancel: 'blend-out', fallback: 'base',
    mask: { trunk, arms, lower: full ? lower : [] },
    limbs: full || reaction ? 'both' : 'side',
    restrictions: { grounded: full || interaction, stationary: full },
    clip: null, range: [0, 1], tilt: [0, 0, 0], gesture: null,
    ik: interaction ? 'palm' : full ? 'feet' : 'shoulders',
    target: interaction ? 'required' : 'none', markers: {},
    ...options,
  }
}
const contact = (duration, gesture, at, options) => entry('interaction', duration, {
  gesture, markers: { contact: at }, ...options,
})
const social = (duration, gesture, pose, options) => entry('social', duration, { gesture, pose, ...options })
const reaction = (duration, tilt, pose, options) => entry('reaction', duration, {
  tilt, pose, gesture: 'palm', ...options,
})
const posture = (clip, duration, options) => entry('posture', duration, { clip, ...options })
const seat = { target: 'required', ik: 'seat' }
export const bodyCatalog = freeze({
  version: '1.0.0',
  actions: {
    // Distances in rig units from shoulder midpoint, X mirrored by side.
    pull: contact(1.25, 'grasp', .32, { tilt: [-.16, .11, 0] }),
    carry: contact(1.6, 'grasp', 0, { tilt: [-.05, 0, .045] }),
    brace: contact(1, 'palm', .35, { tilt: [.19, .09, 0] }),
    release: contact(.85, 'grasp', .4, { open: 'palm', tilt: [.04, 0, 0] }),
    reach: contact(.8, 'palm', .8, { clip: 'interact', tilt: [.12, .1, 0] }),
    pickup: contact(.85, 'palm', .45, { clip: 'pickup', close: 'grasp', tilt: [.09, .09, 0] }),
    push: contact(1.2, 'palm', .35, { clip: 'push', tilt: [.16, 0, 0] }),
    wave: social(1.55, 'palm', [.23, .17, .46], { swing: [.065, 0, 0], cycles: 3 }),
    beckon: social(1.4, 'grasp', [.27, .04, .36], { swing: [0, .075, -.10], cycles: 2 }),
    point: social(1.3, 'point', [.18, .02, .51], { target: 'optional', ik: 'aim' }),
    greet: social(1.1, 'palm', [.12, -.14, .26], { tilt: [.16, 0, 0], clip: 'talk' }),
    surprise: reaction(.74, [-.17, 0, 0], [.29, .06, .31], { clip: 'hit', transition: .12 }),
    imbalance: reaction(.86, [.08, .1, .26], [.54, -.08, .22]),
    stumble: reaction(.68, [.36, -.09, -.13], [.34, -.12, .39], { transition: .12 }),
    recover: reaction(1.1, [-.09, 0, .06], [.45, -.26, .21], { transition: .33 }),
    rest: posture('idle', 1.5),
    crouch: posture('crouch-idle', 1.4),
    kneel: posture('kneel-work', 1.4, { range: [0, .32], markers: { knee: .78 } }),
    kneeling: posture('kneel-work', 1.6, { range: [.32, .68] }),
    'rise-knee': posture('kneel-work', 1.4, { range: [.68, 1] }),
    sit: posture('sit-enter', 1.3, { ...seat, markers: { seat: .78 } }),
    seated: posture('sit-idle', 1.6, seat),
    stand: posture('sit-exit', 1.05, { ...seat, markers: { leave: .35 } }),
  },
})

const keys = (obj, allowed) => obj && typeof obj === 'object' && !Array.isArray(obj) &&
  Object.keys(obj).every(k => allowed.includes(k))
const between = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi
const fields = ['action', 'at', 'duration', 'intensity', 'transition', 'side', 'priority', 'target']
const compiled = new WeakSet()
export function compileBodyRecipe(doc) {
  if (!keys(doc, ['version', 'steps','style']) || (doc.style!==undefined && doc.style!=='observed') || doc.version !== bodyCatalog.version ||
    !Array.isArray(doc.steps) || !doc.steps.length || doc.steps.length > 64) throw TypeError('Invalid body recipe')
  let duration = 0
  const steps = []
  for (const raw of doc.steps) {
    if (!keys(raw, fields) || typeof raw.action !== 'string' || !Object.hasOwn(bodyCatalog.actions, raw.action))
      throw TypeError('Invalid body action')
    const def = bodyCatalog.actions[raw.action]
    const step = { at: duration, duration: def.duration, intensity: def.intensity,
      transition: def.transition, priority: def.priority, side: 'r', ...raw }
    const { at, duration: length, intensity, transition, side, target, priority } = step
    const end = at + length
    if (!between(at, 0, 60) || !between(length, .12, 30) || end > 60 ||
      !between(intensity, 0, 1) || !between(transition, .02, length / 2) ||
      !['l','r'].includes(side) || !Number.isInteger(priority) || Math.abs(priority) > 100 ||
      (target !== undefined && (def.target === 'none' || typeof target !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(target))) ||
      (target === undefined && def.target === 'required')) throw RangeError('Invalid body parameters: ' + raw.action)
    if (steps.some(s => s.priority === priority && s.at < end - 1e-9 && s.end > at + 1e-9))
      throw RangeError('Ambiguous trunk priority')
    const limbs = def.limbs === 'both' ? ['l', 'r'] : [side]
    steps.push({ ...step, end, limbs, def, index: steps.length })
    duration = Math.max(duration, end)
  }
  // Keep a continuous palm constraint across consecutive operations on one
  // object. Never infer ownership from a marker or join different handles.
  for (const a of steps) for (const b of steps) {
    if (a.def.ik === 'palm' && b.def.ik === 'palm' && a.action !== 'release' &&
      a.target === b.target && a.side === b.side && Math.abs(a.end - b.at) < 1e-9) {
      a.keepEnd = b.keepStart = true
    }
  }
  const ordered = steps.slice().sort((a,b) => b.priority - a.priority)
  const recipe = freeze({ version: doc.version, ...(doc.style?{style:doc.style}:{}), duration, steps, ordered })
  compiled.add(recipe)
  return recipe
}

// A pure query on the host's time (seconds). No clock, marker delivery,
// inventory or interaction state. A new sample can always be sought directly.
export function bodyFrame(recipe, elapsed) {
  if (!compiled.has(recipe) || !Number.isFinite(elapsed) || elapsed < 0) throw TypeError('Invalid body sample')
  const active = []
  for (const step of recipe.ordered) {
    if (elapsed < step.at || elapsed >= step.end || step.intensity === 0) continue
    const time = elapsed - step.at
    const phase = time / step.duration
    const [from, to] = step.def.range
    const ramp = Math.min(1, step.keepStart ? 1 : time / step.transition,
      step.keepEnd ? 1 : (step.end - elapsed) / step.transition)
    active.push({ step, phase, progress: from + phase * (to - from),
      gain: step.intensity * ramp * ramp * (3 - 2 * ramp) })
  }
  return active
}
