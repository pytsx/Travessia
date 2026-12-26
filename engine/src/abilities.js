// Only durable progression belongs in the profile. Simulation time, cooldowns
// and incomplete channels are local to a visit, independent of wall time.
export class AbilityBook {
  constructor(definitions, profile) {
    this.definitions = definitions
    this.profile = profile
    this.cooldowns = new Map()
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
    }
    profile.ranks ??= {}
    profile.rewards ??= []
    if (!Number.isSafeInteger(profile.points) || profile.points < 0) profile.points = 0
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
    if (!rank || !this.definitions[id].ranks[rank] || this.profile.points < 1) return false
    this.profile.points--
    this.profile.ranks[id] = rank + 1
    return true
  }
  remaining(id, now) {
    return Math.max(0, (this.cooldowns.get(id) ?? 0) - now)
  }
  // A rejected effect (no target, full health, etc.) spends nothing.
  cast(id, now, available, apply) {
    const spec = this.current(id)
    if (
      !spec ||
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
