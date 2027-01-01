// Transient marks are bounded. Games own world coordinates, collisions and saves.
export function environment({ surface = () => 'soil', capacity = 48, saved, regional = null, initialWet = 0 } = {}) {
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 256)
    throw new RangeError('capacity')
  if (!Number.isFinite(initialWet)||initialWet<0||initialWet>1) throw new RangeError('initial wetness')
  const effects = [],
    objects = new Map()
  let cursor = 0,
    wet = initialWet,
    time = 0
  function register(id, pose, { strength = 2, flammable = true } = {}) {
    if (objects.has(id) || objects.size >= 64) throw new RangeError('object')
    const state = { id, x: pose.x, z: pose.z, strength, flammable, heat: 0 }
    const old = saved?.objects?.find((o) => o.id === id)
    if (old && [old.x, old.z, old.strength, old.heat].every(Number.isFinite)) {
      state.x = old.x
      state.z = old.z
      state.strength = Math.max(0, Math.min(strength, old.strength))
      state.heat = state.strength && flammable ? Math.min(1, Math.max(0, old.heat)) : 0
    }
    objects.set(id, state)
    return state
  }
  const local=(method,p,fallback)=>{
    const value=regional?.[method]?.(p)
    return Number.isFinite(value)&&value>=0&&value<=1?value:fallback
  }
  const moistureAt=p=>local('moistureAt',p,wet)
  function sampleSurface(p,materialOverride) {
    const material = materialOverride??surface(p)
    return material === 'soil' && moistureAt(p) > 0.55 ? 'mud' : material
  }
  function react({ type, at, object, amount = 1, yaw = 0, side = 1, materialOverride }) {
    if (type === 'step' || type === 'splash') {
      const material = type === 'step' ? sampleSurface(at,materialOverride) : 'water'
      const splash = material === 'water'
      const mark = (effects[cursor] ??= {})
      mark.normal = null
      Object.assign(mark, {
        type: splash ? 'splash' : 'print',
        material,
        x: at.x,
        y: at.y ?? 0,
        z: at.z,
        yaw,
        side,
        amount,
        start: time,
        life: splash ? 0.58 : material === 'mud' ? 17 : material === 'soil' ? 10 : material === 'river-sand' ? 11 : 3,
      })
      cursor = (cursor + 1) % capacity
      return material
    }
    if (!object || objects.get(object.id) !== object || !object.strength) return false
    if (type === 'push') {
      object.x = at.x
      object.z = at.z
    } else if (type === 'ignite' && object.flammable && moistureAt(object) < 0.85) object.heat = 1
    else if (type === 'extinguish') object.heat = 0
    else if (type === 'hit') {
      object.strength = Math.max(0, object.strength - Math.max(0, amount))
      if (!object.strength) object.heat = 0
    } else return false
    return true
  }
  function burn(o,dt,cool) {
    if (cool) o.heat = Math.max(0, o.heat - dt * 1.6)
    else react({ type: 'hit', object: o, amount: dt * 0.58 * o.heat })
  }
  function update(dt, rain = 0) {
    if (!(dt >= 0 && Number.isFinite(dt))) throw new RangeError('dt')
    // Climate producers publish normalized rain. Reject an invalid scalar
    // before advancing wetness, time, regional reads or burning objects.
    if (!Number.isFinite(rain)||rain<0||rain>1) throw new RangeError('Invalid rain observation')
    const nextWet = wet + (rain - wet) * -Math.expm1(-dt * (rain > wet ? 0.75 : 0.15))
    // A regional read can reject a stale or unavailable weather sample.
    // Admit every burning object's decision before publishing elapsed
    // time, wetness or an earlier object's damage. The normal dry/no-port
    // path allocates nothing and still uses the same updated wetness.
    let decisions
    if (regional) {
      for (const o of objects.values()) if (o.heat) {
        const cool = local('rainAt',o,rain) > 0.7 || local('moistureAt',o,nextWet) >= 0.85
        ;(decisions ??= []).push(o,cool)
      }
    }
    time += dt
    wet = nextWet
    if (decisions) {
      for (let i = 0; i < decisions.length; i += 2) burn(decisions[i],dt,decisions[i+1])
    } else if (!regional) {
      for (const o of objects.values()) if (o.heat) burn(o,dt,rain > 0.7 || wet >= 0.85)
    }
  }
  function snapshot() {
    return {
      objects: Array.from(objects.values(), ({ id, x, z, strength, heat }) => ({
        id,
        x,
        z,
        strength,
        heat,
      })),
    }
  }
  return {
    register,
    moistureAt,
    setRegional(port){regional=port},
    react,
    update,
    sampleSurface,
    snapshot,
    effects,
    get time() {
      return time
    },
    get wet() {
      return wet
    },
  }
}


// Both the sound source and the footprint consume the same contact event.
export function footfallEvents({ walk = 0.46, run = 0.31, delay = 0.28, width = 0.118 } = {}) {
  let side = 1, remaining = delay, interval = delay, contacts = 0
  const step = (body, dt, sprint, height) => {
    if (body.moving <= 1.4 || body.y || body.grounded === false) return
    remaining -= dt
    if (remaining > 0) return
    remaining = interval = sprint ? run : walk
    contacts++
    side *= -1
    const x = body.x + Math.cos(body.travel) * width * side
    const z = body.z + Math.sin(body.travel) * width * side
    return { type: 'step', at: { x, y: height(x, z), z }, yaw: body.travel, side }
  }
  // Read-only phase of exactly the same contact clock that triggers sound
  // and footprint. One 2π cycle per step; no separate visual ticker.
  Object.defineProperty(step,'phase',{get:()=>2*Math.PI*(contacts+Math.max(0,Math.min(1,1-remaining/interval)))})
  return step
}
