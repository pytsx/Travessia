import {DefeatMastery,validateDefeatMastery} from './mastery.js'
// Only durable progression belongs in the profile. Simulation time, cooldowns
// and incomplete channels are local to a visit, independent of wall time.
export function validatePractice(spec) {
  if(spec.practice == null) return
  if(!Array.isArray(spec.practice) || spec.practice.length !== spec.ranks.length - 1 ||
    spec.practice.some(n=>!Number.isSafeInteger(n)||n<1||n>100000))
    throw new TypeError('Invalid ability practice thresholds')
}
export class AbilityBook {
  constructor(definitions, profile,{defeatMastery=false}={}) {
    this.definitions = definitions
    this.profile = profile
    this.cooldowns = new Map()
    this.practices = new WeakMap()
    for (const spec of Object.values(definitions)) {
      if (
        !spec.ranks?.length ||
        spec.ranks.some(
          (r) =>
            !Number.isFinite(r.cost) ||
            r.cost < 0 ||
            !Number.isFinite(r.cooldown) ||
            r.cooldown < 0,
        )
      )
        throw Error('Invalid ability ranks')
      validatePractice(spec)
      validateDefeatMastery(spec)
    }
    profile.ranks ??= {}
    profile.rewards ??= []
    if(!profile.practice || typeof profile.practice !== 'object' || Array.isArray(profile.practice)) profile.practice = {}
    if (!Number.isSafeInteger(profile.points) || profile.points < 0) profile.points = 0
    this.mastery=defeatMastery?new DefeatMastery(definitions,profile,id=>this.rank(id)):null
  }
  rank(id) {
    if (!Object.hasOwn(this.definitions, id)) return 0
    const n = this.profile.ranks[id]
    return Number.isInteger(n) ? Math.max(0, Math.min(this.definitions[id].ranks.length, n)) : 0
  }
  current(id) {
    return this.definitions[id]?.ranks?.[this.rank(id) - 1]
  }
  unlock(id) {
    if (!Object.hasOwn(this.definitions, id) || this.rank(id)) return false
    this.profile.ranks[id] = 1
    return true
  }
  reward(key, amount = 1) {
    if (!Number.isSafeInteger(amount) || amount <= 0 || this.profile.rewards.includes(key))
      return false
    this.profile.rewards.push(key)
    this.profile.points += amount
    return true
  }
  improve(id) {
    const rank = this.rank(id)
    if(this.mastery&&this.definitions[id]?.mastery)return false
    if (!rank || !this.definitions[id].ranks[rank] || this.profile.points < 1) return false
    this.profile.points--
    this.profile.ranks[id] = rank + 1
    return true
  }
  // The token is minted exclusively after a paid, accepted cast. It stays
  // visit-local, cannot be replayed on a reconstructed book, and never
  // serializes into a save. The host proves its actual useful outcome.
  castTracked(id, now, available, apply, multiplier = 1) {
    const rank = this.rank(id)
    const spec = this.cast(id, now, available, apply, multiplier)
    if (!spec) return null
    const token = Object.freeze({ id, rank })
    if(this.definitions[id].practice||this.mastery&&this.definitions[id].mastery) this.practices.set(token, id)
    return { spec, token, rank }
  }
  sublevel(id){return this.mastery?.state(id).sublevel??(this.rank(id)?1:0)}
  progress(id) {
    if(this.mastery&&this.definitions[id]?.mastery)return this.mastery.state(id)
    const rank=this.rank(id), need=this.definitions[id]?.practice?.[rank-1]
    const raw=Object.hasOwn(this.profile.practice,id)?this.profile.practice[id]:0
    return {rank, need:rank?need??0:0, earned:rank&&need&&Number.isSafeInteger(raw)?Math.max(0,Math.min(need-1,raw)):0}
  }
  recordPractice(token,now) {
    const id=this.practices.get(token)
    if(!id)return null
    this.practices.delete(token)
    if(this.mastery&&this.definitions[id]?.mastery){this.mastery.useful(id,now);return null}
    const {rank,need,earned}=this.progress(id)
    if(!need)return null
    const count=earned+1
    if(count<need){
      this.profile.practice[id]=count
      return {id,rank,earned:count,need}
    }
    this.profile.practice[id]=0
    this.profile.ranks[id]=rank+1
    return {id,rank:rank+1,from:rank,to:rank+1}
  }
  recordDefeat(actor,now,durableKey=null){return this.mastery?.defeat(actor,now,durableKey)??null}
  remaining(id, now) {
    return Math.max(0, (this.cooldowns.get(id) ?? 0) - now)
  }
  // A rejected effect (no target, full health, etc.) spends nothing.
  cast(id, now, available, apply, multiplier = 1) {
    const base = this.current(id)
    const spec =
      multiplier === 1 || !base
        ? base
        : { ...base, cost: Math.ceil(base.cost * multiplier), cooldown: base.cooldown * multiplier }
    if (
      !spec ||
      !Number.isFinite(multiplier) ||
      multiplier < 1 ||
      !Number.isFinite(now) ||
      !Number.isFinite(available) ||
      this.remaining(id, now) ||
      available < spec.cost ||
      !apply(spec)
    )
      return null
    this.cooldowns.set(id, now + spec.cooldown)
    return spec
  }
}

// A continuous action must stay on one target for the full interval.
export class Channel {
  target = null
  elapsed = 0
  update(target, dt, duration) {
    if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(dt) || dt < 0)
      throw RangeError('Invalid channel interval')
    if (target !== this.target || target == null) this.elapsed = 0
    this.target = target
    if (target == null) return 0
    this.elapsed += dt
    return Math.min(1, this.elapsed / duration)
  }
}

// A held input belongs to the slot where it began. Rearm only on release.
export class Loadout {
  constructor(slots, available) {
    this.slots = slots
    this.available = available
    this.active = slots.find(available)
    this.reset()
  }
  reset() {
    this.charge = 0
    this.spent = false
    this.held = false
  }
  select(id) {
    if (!this.slots.includes(id) || !this.available(id)) return false
    if (id !== this.active) {
      this.active = id
      // Changing equipment retires this physical gesture, not just its
      // progress. Only releasing the input can admit a different charge.
      this.charge = 0
      this.spent = this.held
    }
    return true
  }
  cycle(direction) {
    const n = this.slots.length,
      start = this.slots.indexOf(this.active)
    for (let i = 1; i <= n; i++)
      if (this.select(this.slots[(start + Math.sign(direction) * i + n) % n])) return this.active
  }
  hold(dt, down, duration, ready) {
    if (!down) {
      this.reset()
      return false
    }
    this.held = true
    if (this.spent || !ready) {
      this.charge = 0
      return false
    }
    this.charge = Math.min(1, this.charge + dt / duration)
    if (this.charge < 1 - 1e-8) return false
    this.charge = 0
    this.spent = true
    return true
  }
}
