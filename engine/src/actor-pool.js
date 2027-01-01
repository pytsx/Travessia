// Presentation-only registry. Preparation accepts a factory; hot acquisition
// never does. The caller chooses stable identity and compatible archetype.
export class ActorPool {
  constructor({ identity = actor => actor, archetype, bind = () => {}, detach = () => {} }) {
    if (typeof archetype !== 'function') throw new TypeError('Actor archetype required')
    this.identity = identity
    this.archetype = archetype
    this.bind = bind
    this.detach = detach
    this.slots = []
    this.active = new Map()
    this.free = new Map()
    this.counts = new Map()
    this.keys = new Map()
    this.order = new Map()
    this.creates = 0
    this.acquisitions = 0
    this.leased = new WeakSet()
    this.failedBinding = new WeakSet()
    this.reuses = 0
    this.releases = 0
    this.retires = 0
  }
  get(actor) { return this.active.get(this.identity(actor)) }
  capacity(key) { return this.counts.get(key) || 0 }
  available(key) {return this.free.get(key)?.size||0}
  freeSlots(key) {
    if (!this.free.has(key)) this.free.set(key, new Set())
    return this.free.get(key)
  }
  reserve(seed, factory) {
    const key = this.archetype(seed)
    const slot = factory(seed)
    if (!slot || typeof slot !== 'object' || this.keys.has(slot)) throw Error('Invalid actor slot')
    slot.actor = null
    this.slots.push(slot)
    this.keys.set(slot,key)
    this.order.set(slot,this.creates)
    this.freeSlots(key).add(slot)
    this.counts.set(key,this.capacity(key)+1)
    this.creates++
    return slot
  }
  rebind(slot, actor) {
    const key = this.keys.get(slot)
    if (!this.keys.has(slot) || key !== this.archetype(actor)) throw Error('Incompatible actor slot')
    const id = this.identity(actor), previous = this.active.get(id)
    if (previous && previous !== slot) throw Error('Duplicate active actor')
    if (slot.actor === actor && !this.failedBinding.has(slot)) return slot
    const oldActor = slot.actor, wasFree = oldActor == null
    const oldId = wasFree ? undefined : this.identity(oldActor)
    if (wasFree) this.freeSlots(key).delete(slot)
    else this.active.delete(oldId)
    slot.actor = actor
    this.active.set(id,slot)
    try {
      this.bind(slot,actor,{wasFree})
    } catch (error) {
      // Restore the registry, not arbitrary external callback effects. Even
      // the former actor must bind again before a partially reset rig is used.
      this.active.delete(id)
      slot.actor = oldActor
      if (wasFree) this.freeSlots(key).add(slot)
      else this.active.set(oldId,slot)
      this.failedBinding.add(slot)
      throw error
    }
    this.failedBinding.delete(slot)
    if(wasFree){
      this.acquisitions++
      if(this.leased.has(slot))this.reuses++
      this.leased.add(slot)
    }
    return slot
  }
  acquire(actor) {
    const existing = this.get(actor)
    if (existing) return this.rebind(existing,actor)
    const key = this.archetype(actor)
    let slot
    for (const available of this.free.get(key) ?? []) if (!slot || this.order.get(available)<this.order.get(slot)) slot=available
    if (!slot) throw Error('Unreserved actor: ' + String(key))
    return this.rebind(slot,actor)
  }
  release(slot) {
    if (!this.keys.has(slot)) throw Error('Unknown actor slot')
    if (slot.actor == null) return false
    const actor = slot.actor, id = this.identity(actor)
    this.active.delete(id)
    slot.actor = null
    try {
      this.detach(slot)
    } catch (error) {
      // Keep the lease discoverable so release/retire can be retried.
      slot.actor = actor
      this.active.set(id,slot)
      this.failedBinding.add(slot)
      throw error
    }
    this.failedBinding.delete(slot)
    this.freeSlots(this.keys.get(slot)).add(slot)
    this.releases++
    return true
  }
  retire(slot) {
    if (!this.keys.has(slot)) return false
    if (!this.release(slot)) this.detach(slot)
    const key = this.keys.get(slot)
    this.freeSlots(key).delete(slot)
    this.keys.delete(slot)
    this.order.delete(slot)
    const count = this.capacity(key)-1
    if (count) this.counts.set(key,count)
    else {this.counts.delete(key);this.free.delete(key)}
    this.slots.splice(this.slots.indexOf(slot),1)
    this.retires++
    return true
  }
  *prewarmCandidates() {
    const seen=new Set()
    for(const slot of this.slots){
      const key=this.keys.get(slot)
      if(slot.actor!=null||seen.has(key))continue
      seen.add(key)
      yield slot
    }
  }
  stats() {
    return {capacity:this.slots.length,active:this.active.size,free:this.slots.length-this.active.size,creates:this.creates,acquisitions:this.acquisitions,reuses:this.reuses,releases:this.releases,retires:this.retires}
  }
}

// Preserve caller-selected tiers and action priority; distance is squared so
// callers don't pay for square roots or replace their own visibility tests.
const defaultPoseTiers=Object.freeze([
  Object.freeze({until:225,idle:0,active:0}),
  Object.freeze({until:900,idle:.08,active:.055}),
  Object.freeze({until:Infinity,idle:.2,active:.125}),
])
export function actorPoseInterval(distanceSquared,idle,priority=false,tiers=defaultPoseTiers) {
  if(priority)return 0
  const tier=tiers.find(t=>distanceSquared<=t.until)??tiers.at(-1)
  return idle?tier.idle:tier.active
}

// Collect retained resources across visible and detached owned roots. Disposal
// is deliberately external, because streaming callers may time-slice it.
export function retainedPresentationResources(roots, references = []) {
  const retained = new Set(references)
  for (const root of roots) root.traverse(o => {
    if (o.geometry) retained.add(o.geometry)
    for (const material of [o.material].flat().filter(Boolean)) {
      retained.add(material)
      for(const value of Object.values(material))if(value?.isTexture)retained.add(value)
    }
    if (o.skeleton) retained.add(o.skeleton)
  })
  return retained
}

// Release explicitly-owned resources once, never dispose a surviving owner.
export function releasePresentationResources(owned, retained = new Set(), released = new Set()) {
  for(const resource of owned)if(!retained.has(resource)&&!released.has(resource)){
    released.add(resource)
    resource.dispose()
  }
  return released
}
