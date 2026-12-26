// Simulation-time commands; no game names or renderer dependencies.
const id = v => typeof v === 'string' && /^[a-z][a-z0-9-]*$/.test(v)
const number = v => Number.isFinite(v) && v >= 0
const record = v => v && Object.getPrototypeOf(v) === Object.prototype
const assert = (ok, path) => { if (!ok) throw new TypeError('Invalid combat effect: ' + path) }
const value = v => number(v) || (record(v) && Object.keys(v).length === 1 && id(v.param))
const resolve = (v, params) => {
  const result = record(v) ? (Object.hasOwn(params, v.param) ? params[v.param] : undefined) : v
  assert(number(result), 'numeric parameter')
  return result
}
const fields = {
  damage: ['amount', 'channel'], heal: ['amount'], status: ['status', 'amount', 'merge'],
  clear: ['status'], impulse: ['distance', 'duration', 'maxSpeed'], resource: ['resource', 'amount'],
}
export function validateCombatEffects(spec) {
  assert(record(spec) && record(spec.actions) && record(spec.combinations), 'spec')
  for (const key of ['statuses','resources'])
    assert(Array.isArray(spec[key]) && spec[key].every(id) && new Set(spec[key]).size === spec[key].length,key)
  for (const [name, action] of Object.entries(spec.actions)) {
    assert(id(name) && record(action) && Array.isArray(action.commands) && action.commands.length > 0, 'actions.' + name)
    assert(action.blockedBy==null || (Array.isArray(action.blockedBy)&&action.blockedBy.every(id)), name+'.blockedBy')
    assert(Array.isArray(action.window) && action.window.length === 2 && action.window.every(number) && action.window[0] <= action.window[1], name + '.window')
    for (const c of action.commands) {
      assert(record(c) && Object.hasOwn(fields, c.op) && Object.keys(c).every(k => k === 'op' || fields[c.op].includes(k)), name + '.command')
      if (['damage','heal','status','resource'].includes(c.op)) assert(value(c.amount), name + '.amount')
      if (c.op === 'damage') assert(id(c.channel), name + '.channel')
      if (c.op === 'status' || c.op === 'clear') assert(spec.statuses.includes(c.status), name + '.status')
      if (c.op === 'status') assert(['set','max'].includes(c.merge), name + '.merge')
      if (c.op === 'resource') assert(spec.resources.includes(c.resource), name + '.resource')
      if (c.op === 'impulse') assert(value(c.distance) && value(c.duration) && number(c.maxSpeed) && c.maxSpeed>0, name + '.impulse')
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
export function combatEffects(definition, {statuses, resources, damage, impulse, tags = () => [], event = () => {}}) {
  const spec = validateCombatEffects(structuredClone(definition))
  let serial = 0
  const registered = (table, names) => names.every(name => Object.hasOwn(table, name) &&
    typeof table[name].get === 'function' && typeof table[name].set === 'function')
  assert(registered(statuses, spec.statuses) && registered(resources, spec.resources) &&
    typeof damage === 'function' && typeof impulse === 'function' && typeof tags === 'function' && typeof event === 'function', 'host ports')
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
          if (c.op === 'impulse') {
            resolved.distance = resolve(c.distance, params)
            resolved.duration = resolve(c.duration, params)
            assert(resolved.duration > 0 && resolved.distance / resolved.duration <= c.maxSpeed+1e-9, 'impulse duration/speed')
          }
          return resolved
        })
        hit.add(target)
        for (const c of commands) {
          if (c.op === 'damage') damage(target, c.amount, c.channel, context, source)
          else if (c.op === 'heal') changeHealth(target, c.amount, true)
          else if (c.op === 'status') {
            const port = statuses[c.status]
            port.set(target, c.merge === 'max' ? Math.max(port.get(target, now), c.amount) : c.amount, now)
          } else if (c.op === 'clear') statuses[c.status].set(target, 0, now)
          else if (c.op === 'resource') resources[c.resource].set(target, c.amount, now)
          else if (c.op === 'impulse') impulse(target, source, c.distance, c.duration, context)
          event({type:'effect', action:name, actionId, command:c.op, target, source, time:now, detail:c})
        }
        return true
      },
    }
  }
  return {status, combine, begin, apply(name, target, now, params, source, context) {
    return begin(name, now, source).hit(target, now, params, context)
  }}
}
