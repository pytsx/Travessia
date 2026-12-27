// Simulation-time commands; no game names or renderer dependencies.
const id = v => typeof v === 'string' && /^[a-z][a-z0-9-]*$/.test(v)
const number = v => Number.isFinite(v) && v >= 0
const record = v => v && Object.getPrototypeOf(v) === Object.prototype
const assert = (ok, path) => { if (!ok) throw new TypeError('Invalid combat effect: ' + path) }
const parameter = v => record(v) && Object.keys(v).length === 1 && id(v.param)
const value = v => number(v) || parameter(v)
const signedValue = v => Number.isFinite(v) || parameter(v)
const resolve = (v, params, valid = number) => {
  const result = record(v) ? (Object.hasOwn(params, v.param) ? params[v.param] : undefined) : v
  assert(valid(result), 'numeric parameter')
  return result
}
const fields = {
  damage: ['amount', 'channel'], heal: ['amount'], status: ['status', 'amount', 'merge'],
  clear: ['status'], impulse: ['distance', 'duration', 'maxSpeed'], resource: ['resource', 'amount'], impact: ['profile'],
  'physical-impulse': ['x','z','maxMagnitude'],
}
// A compact authored contact policy, not a second integration of physics.
// Mass/resistance describe a kinematic actor's response; the existing host
// impulse port must pass displacement through its authoritative solver.
const validateImpactProfile = profile => {
  assert(record(profile) && Object.keys(profile).length === 4 &&
    ['momentum','duration','maxSpeed','maxDistance'].every(k=>number(profile[k])) &&
    profile.momentum > 0 && profile.momentum <= 1000 && profile.duration > 0 && profile.duration <= 1 &&
    profile.maxSpeed > 0 && profile.maxSpeed <= 12 && profile.maxDistance > 0 && profile.maxDistance <= 4,
    'impact profile')
}
function validateImpactBody(body) {
  assert(record(body) && Number.isFinite(body.mass) && body.mass > 0 && number(body.resistance) &&
    body.resistance <= 1 && ['anchored','guarded','busy'].every(k=>body[k]==null || typeof body[k]==='boolean'), 'impact body')
}
export function resolveImpactImpulse(profile, body, direction) {
  validateImpactProfile(profile); validateImpactBody(body)
  assert(record(direction) && [direction.x,direction.z].every(Number.isFinite), 'impact direction')
  if (body.anchored || body.guarded || body.busy || body.resistance === 1) return null
  const length = Math.hypot(direction.x,direction.z)
  assert(Number.isFinite(length), 'impact direction length')
  if (length < 1e-9) return null
  const distance = Math.min(profile.maxDistance, profile.duration * Math.min(profile.maxSpeed,
    profile.momentum/body.mass*(1-body.resistance)))
  if (distance <= 0) return null
  return {direction:{x:direction.x/length,z:direction.z/length},distance,duration:profile.duration}
}
export function validateCombatEffects(spec) {
  assert(record(spec) && record(spec.actions) && record(spec.combinations), 'spec')
  if (spec.impactProfiles != null) {
    assert(record(spec.impactProfiles), 'impact profiles')
    for (const [name,profile] of Object.entries(spec.impactProfiles)) {
      assert(id(name), 'impact profile id');validateImpactProfile(profile)
    }
  }
  if (spec.impactBodies != null) {
    assert(record(spec.impactBodies), 'impact bodies')
    for (const [name,body] of Object.entries(spec.impactBodies)) {
      assert(id(name), 'impact body id');validateImpactBody(body)
    }
  }
  for (const key of ['statuses','resources'])
    assert(Array.isArray(spec[key]) && spec[key].every(id) && new Set(spec[key]).size === spec[key].length,key)
  for (const [name, action] of Object.entries(spec.actions)) {
    assert(id(name) && record(action) && Array.isArray(action.commands) && action.commands.length > 0, 'actions.' + name)
    assert(action.blockedBy==null || (Array.isArray(action.blockedBy)&&action.blockedBy.every(id)), name+'.blockedBy')
    assert(Array.isArray(action.window) && action.window.length === 2 && action.window.every(number) && action.window[0] <= action.window[1], name + '.window')
    let hasDamage = false, hasImpact = false
    for (const c of action.commands) {
      assert(record(c) && Object.hasOwn(fields, c.op) && Object.keys(c).every(k => k === 'op' || fields[c.op].includes(k)), name + '.command')
      if (['damage','heal','status','resource'].includes(c.op)) assert(value(c.amount), name + '.amount')
      if (c.op === 'damage') { assert(id(c.channel), name + '.channel'); hasDamage = true }
      if (c.op === 'impact') {
        assert(hasDamage&&!hasImpact&&id(c.profile)&&Object.hasOwn(spec.impactProfiles??{},c.profile), name+'.impact after damage');hasImpact=true
      }
      if (c.op === 'status' || c.op === 'clear') assert(spec.statuses.includes(c.status), name + '.status')
      if (c.op === 'status') assert(['set','max'].includes(c.merge), name + '.merge')
      if (c.op === 'resource') assert(spec.resources.includes(c.resource), name + '.resource')
      if (c.op === 'impulse') assert(value(c.distance) && value(c.duration) && number(c.maxSpeed) && c.maxSpeed>0, name + '.impulse')
      // A native dynamic body's impulse is momentum, not a kinematic
      // displacement. The host rigid solver remains the authority.
      if (c.op === 'physical-impulse') assert(signedValue(c.x) && signedValue(c.z) &&
        number(c.maxMagnitude) && c.maxMagnitude>0 && c.maxMagnitude<=1000, name+'.physical-impulse')
    }
  }
  for (const [name, c] of Object.entries(spec.combinations)) {
    assert(id(name) && record(c) && Object.keys(c).every(k=>['requires','consume','multiplier'].includes(k)) &&
      spec.statuses.includes(c.requires) && value(c.multiplier) && typeof c.consume === 'boolean', 'combinations.' + name)
  }
  return spec
}
export function changeHealth(target, amount, healing = false) {
  assert(target && number(target.hp) && number(amount) && (!healing || number(target.max)), 'health')
  const before = target.hp
  target.hp = healing ? Math.min(target.max, before + amount) : Math.max(0, before - amount)
  return healing ? target.hp - before : before - target.hp
}
export function combatEffects(definition, {statuses = {}, resources = {}, damage, impulse, impactBody, physicalImpulse, tags = () => [], event = () => {}, onContact = () => {}}) {
  const spec = validateCombatEffects(structuredClone(definition))
  let serial = 0
  const registered = (table, names) => names.every(name => Object.hasOwn(table, name) &&
    typeof table[name].get === 'function' && typeof table[name].set === 'function')
  const uses = op => Object.values(spec.actions).some(a=>a.commands.some(c=>c.op===op))
  assert(registered(statuses, spec.statuses) && registered(resources, spec.resources) &&
    (!uses('damage') || typeof damage === 'function') && (!(uses('impulse') || uses('impact')) || typeof impulse === 'function') &&
    (!uses('physical-impulse') || typeof physicalImpulse === 'function') &&
    typeof tags === 'function' && typeof event === 'function' && typeof onContact === 'function', 'host ports')
  assert(!uses('impact') || typeof impactBody==='function','impact body port')
  function status(target, name, now) {
    assert(spec.statuses.includes(name) && number(now), 'status lookup')
    return statuses[name].get(target, now) > 0
  }
  function combine(name, target, now, params = {}) {
    const c = Object.hasOwn(spec.combinations, name) && spec.combinations[name]
    assert(c && number(now), 'combination')
    if (!status(target, c.requires, now)) return null
    const multiplier = resolve(c.multiplier, params)
    if (c.consume) statuses[c.requires].set(target, 0, now)
    event({type:'combination', name, target, multiplier, time:now})
    return multiplier
  }
  function begin(name, time, source) {
    const action = Object.hasOwn(spec.actions, name) && spec.actions[name]
    assert(action && number(time), 'action')
    const hit = new WeakSet(), actionId = ++serial
    return {
      hit(target, now, params = {}, context = {}) {
        assert(target && typeof target === 'object' && number(now) && now >= time, 'target/time')
        const elapsed = now - time
        if (elapsed+1e-9 < action.window[0] || elapsed > action.window[1]+1e-9 || hit.has(target)) return false
        if (action.blockedBy?.some(tag => tags(target).includes(tag))) {
          hit.add(target)
          event({type:'resisted',action:name,actionId,target,source,time:now})
          return false
        }
        // Resolve all commands before mutating any actor.
        const commands = action.commands.map(c => {
          const resolved = {...c}
          if ('amount' in c) resolved.amount = resolve(c.amount, params)
          if (c.op === 'impact') resolved.response = resolveImpactImpulse(spec.impactProfiles[c.profile], impactBody(target,now,context), context.direction)
          if (c.op === 'physical-impulse') {
            resolved.x = resolve(c.x,params,Number.isFinite)
            resolved.z = resolve(c.z,params,Number.isFinite)
            assert(Math.hypot(resolved.x,resolved.z)<=c.maxMagnitude+1e-9,'physical impulse magnitude')
          }
          if (c.op === 'impulse') {
            resolved.distance = resolve(c.distance, params)
            resolved.duration = resolve(c.duration, params)
            assert(resolved.duration > 0 && resolved.distance / resolved.duration <= c.maxSpeed+1e-9, 'impulse duration/speed')
          }
          return resolved
        })
        hit.add(target)
        // One immutable semantic contact envelope per accepted target,
        // independent of the number of effect commands. Ports can present
        // it synchronously at the existing authored point; no second clock.
        // Optional native witness for presentation only. Invalid/missing
        // metadata never changes the already accepted semantic effect.
        const point=context.contactPoint,pointKind=context.pointKind
        const physical=point&&[point.x,point.y,point.z].every(Number.isFinite)&&
          ['sweep-center','surface-point','ray-intersection'].includes(pointKind)
        const contact=Object.freeze({type:'contact',action:name,actionId,target,source,time:now,
          ...(physical?{point:Object.freeze({x:point.x,y:point.y,z:point.z}),pointKind}:{})})
        let acceptedDamage = false
        for (const c of commands) {
          if (c.op === 'damage') {
            const before = target.hp
            damage(target, c.amount, c.channel, context, source, contact)
            acceptedDamage ||= Number.isFinite(before) && Number.isFinite(target.hp) && target.hp < before
          }
          else if (c.op === 'heal') changeHealth(target, c.amount, true)
          else if (c.op === 'status') {
            const port = statuses[c.status]
            port.set(target, c.merge === 'max' ? Math.max(port.get(target, now), c.amount) : c.amount, now)
          } else if (c.op === 'clear') statuses[c.status].set(target, 0, now)
          else if (c.op === 'resource') resources[c.resource].set(target, c.amount, now)
          else if (c.op === 'impulse') impulse(target, source, c.distance, c.duration, context)
          else if (c.op === 'physical-impulse') {
            if(physicalImpulse(target,c.x,c.z,context,contact)!==true){
              event({type:'resisted', action:name, actionId, command:c.op, target, source, time:now, contact})
              continue
            }
          }
          else if (c.op === 'impact') {
            // Damage remains authoritative for immunity/ward/death. Being
            // anchored or guarded resists recoil, not the existing damage.
            if (!acceptedDamage || !(target.hp > 0) || !c.response) {
              event({type:'resisted', action:name, actionId, command:'impact', target, source, time:now, contact})
              continue
            }
            impulse(target, source, c.response.distance, c.response.duration, {...context, impactDirection:c.response.direction})
          }
          event({type:'effect', action:name, actionId, command:c.op, target, source, time:now, detail:c, contact})
        }
        onContact(contact,context)
        return true
      },
    }
  }
  return {status, combine, begin, apply(name, target, now, params, source, context) {
    return begin(name, now, source).hit(target, now, params, context)
  }}
}
