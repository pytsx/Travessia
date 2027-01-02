import { fitCharacter } from './body-factory.js'
import { bodyRecipe } from './body-recipe.js'
import { validateBody } from './body-attributes.js'
import { validatePractice } from './abilities.js'
import {validateDefeatMastery} from './mastery.js'
import { validateStrikeEnvelope } from './strike-envelope.js'
import { validateDoubleTap } from './keyboard-input.js'
import { validateCombatEffects } from './combat-effects.js'
import { validateProjectileProfiles } from './projectile-runtime.js'
import { humanMotionCatalog } from './action-catalog.js'
import { humanoidBody } from './mobility.js'
import { API_VERSION } from './runtime.js'
import { validateWorld } from './world.js'
import { opticalProfile } from './camera-optics.js'

const identifier = value => typeof value === 'string' && /^[a-z][a-z0-9-]*$/.test(value)
function requireField(valid, path) {
  if (!valid) throw new TypeError('Invalid game configuration: ' + path)
}
function freezeData(value, path, active = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value)) return
  requireField(value && (Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype), path)
  requireField(!active.has(value), path)
  if (Object.isFrozen(value)) return
  active.add(value)
  for (const [key, child] of Object.entries(value)) freezeData(child, path + '.' + key, active)
  active.delete(value)
  Object.freeze(value)
}

// Validate at module load, before allocating scenes, native worlds or audio.
export function defineGame(data) {
  const spec = structuredClone(data)
  requireField(spec?.apiVersion === API_VERSION && identifier(spec.id), 'apiVersion/id')
  const { world, character, actions, camera, visuals, assets, rules, quests, budgets } = spec
  requireField(spec.variants == null || Array.isArray(spec.variants), 'variants')
  const worlds = [world, ...(spec.variants ?? []).map(variant => ({ ...world, ...variant }))]
  for (const config of worlds) validateWorld(config)
  if (spec.systems != null) requireField(Array.isArray(spec.systems) &&
    spec.systems.every(identifier) && new Set(spec.systems).size === spec.systems.length, 'systems')
  requireField(character?.rig === 'humanoid' && ['ground', 'actions', 'aquatic'].includes(character.motion), 'character')
  requireField(['man', 'woman'].includes(character.model), 'character.model')
  const { radius, height, maxStep, acceleration, jumpSpeed } = character
  requireField([radius, height, acceleration, jumpSpeed].every(n => Number.isFinite(n) && n > 0) &&
    height > 2 * radius && Number.isFinite(maxStep) && maxStep >= 0 && maxStep < height, 'character.capsule')
  if (character.bodyRecipe !== undefined) bodyRecipe(character.bodyRecipe)
  if (character.body !== undefined) validateBody(character.body)
  if (character.proportions != null) {
    const { width = 1, height = 1, depth = 1 } = character.proportions
    requireField([width, height, depth].every(n => Number.isFinite(n) && n > 0), 'character.proportions')
  }
  const library = character.motion === 'aquatic' ? humanMotionCatalog.aquatic :
    [...humanMotionCatalog.locomotion, ...humanMotionCatalog.contextual]
  requireField(Array.isArray(actions) && actions.length && new Set(actions).size === actions.length &&
    actions.every(name => library.includes(name)), 'actions')
  requireField(assets && Object.hasOwn(assets, character.outfit), 'character.outfit')
  for (const [id, asset] of Object.entries(assets)) {
    requireField(identifier(id) && ['outfit', 'prefab', 'glb', 'gltf'].includes(asset?.kind), 'assets.' + id)
    if (asset.kind === 'glb' || asset.kind === 'gltf')
      requireField(typeof asset.uri === 'string' && asset.uri.endsWith('.' + asset.kind), 'assets.' + id)
    if (asset.animation != null)
      requireField(Number.isSafeInteger(asset.animation) && asset.animation >= 0, 'assets.' + id + '.animation')
    if (asset.collider != null) {
      const { shape, height, halfX, halfZ, radius } = asset.collider
      const positive = n => Number.isFinite(n) && n > 0
      requireField(positive(height) && (shape === 'box' ? positive(halfX) && positive(halfZ) :
        shape === 'cylinder' && positive(radius)), 'assets.' + id + '.collider')
    }
  }
  requireField(assets[character.outfit].kind === 'outfit', 'character.outfit')
  const prefab = id => Object.hasOwn(assets, id) && assets[id].kind !== 'outfit'
  for (const config of worlds) {
    if (config.vegetation) requireField(prefab(config.vegetation.asset), 'world.vegetation.asset')
    for (const item of config.structures ?? []) requireField(prefab(item.asset), 'world.structures.asset')
  }
  requireField(camera && [camera.fov, camera.distance, camera.response].every(n => Number.isFinite(n) && n > 0) &&
    camera.fov < 180, 'camera')
  requireField(visuals && Number.isInteger(visuals.quality) && visuals.quality >= 0 && visuals.quality <= 2 &&
    Number.isFinite(visuals.far) && visuals.far > 1 && Number.isFinite(visuals.exposure) && visuals.exposure > 0 &&
    (visuals.postprocessing === undefined || typeof visuals.postprocessing === 'boolean'), 'visuals')
  if (visuals.opticalProfile !== undefined) opticalProfile(visuals.opticalProfile)
  if (visuals.shadowOrbitTolerance !== undefined)
    requireField(Number.isFinite(visuals.shadowOrbitTolerance) &&
      visuals.shadowOrbitTolerance >= .25 && visuals.shadowOrbitTolerance <= 1, 'visuals.shadowOrbitTolerance')
  requireField(budgets && ['voices','particles'].every(key => Number.isSafeInteger(budgets[key]) && budgets[key] > 0), 'budgets')
  requireField(rules && Object.getPrototypeOf(rules) === Object.prototype, 'rules')
  if (rules.walk != null || rules.sprint != null) {
    requireField([rules.walk, rules.sprint].every(n => Number.isFinite(n) && n > 0), 'rules.movement')
  }
  requireField(Array.isArray(quests) && new Set(quests.map(q => q?.id)).size === quests.length, 'quests')
  for (const q of quests) {
    requireField(identifier(q?.id) && (q.next == null || quests.some(target => target?.id === q.next)) &&
      (q.radius == null || (Number.isFinite(q.radius) && q.radius > 0)), 'quests.' + q?.id)
  }
  for (const [id, ability] of Object.entries(spec.abilities ?? {})) {
    requireField(identifier(id) && ability.ranks?.length && ability.ranks.every(rank =>
      Number.isFinite(rank.cost) && rank.cost >= 0 && Number.isFinite(rank.cooldown) && rank.cooldown >= 0), 'abilities.' + id)
    validatePractice(ability)
    validateDefeatMastery(ability)
  }
  if (spec.combat != null) validateCombatEffects(spec.combat)
  if (spec.projectiles != null) validateProjectileProfiles(spec.projectiles)
  if (spec.strike != null) validateStrikeEnvelope(spec.strike)
  if (spec.input?.doubleTap != null) validateDoubleTap(spec.input.doubleTap)
  freezeData(spec, spec.id)
  return spec
}

export function spawnCharacter(spec, position) {
  const actor=humanoidBody({ r: spec.character.radius, ...position })
  const recipe=position?.bodyRecipe??spec.character.bodyRecipe
  return recipe===undefined?actor:fitCharacter(actor,recipe)
}

// Game modules implement only the named objectives. Progress lives in the save.
export function objectives(spec, handlers) {
  const quests = new Map(spec.quests.map(quest => [quest.id, quest]))
  for (const id of quests.keys()) requireField(Object.hasOwn(handlers, id) && typeof handlers[id] === 'function', id)
  return (id, context) => {
    const quest = quests.get(id)
    requireField(quest, 'quest')
    return handlers[id](context, quest) ? quest.next ?? null : id
  }
}

// A visit-scoped, monotonic execution of the existing named objective
// conditions. The host owns the facts, rewards and save/checkpoint boundary.
// Reusing objectives preserves its single-successor graph and predicate logic.
export function createObjectiveRun(spec, handlers, { visit, initial = spec?.quests?.[0]?.id, saved } = {}) {
  requireField(identifier(spec?.id) && typeof visit === 'string' && visit.length > 0 && visit.length <= 128,
    'objective game/visit')
  requireField(Array.isArray(spec.quests) && spec.quests.length > 0 && spec.quests.length <= 256, 'objective graph')
  const quests = structuredClone(spec.quests)
  const graph = new Map()
  for (const quest of quests) {
    requireField(identifier(quest?.id) && !graph.has(quest.id), 'objective id')
    graph.set(quest.id, quest)
  }
  for (const quest of quests)
    requireField(quest.next == null || graph.has(quest.next), 'objective successor')
  requireField(graph.has(initial), 'objective initial')
  // Validate every connected path, not only the selected starting node.
  // A run cannot revisit an objective; a new visit must create a new run.
  const checked = new Set()
  for (const quest of quests) {
    const seen = new Set()
    for (let node = quest.id; node != null && !checked.has(node); node = graph.get(node).next ?? null) {
      requireField(!seen.has(node), 'objective cycle')
      seen.add(node)
    }
    for (const id of seen) checked.add(id)
  }
  freezeData(quests, 'objective quests')
  const advance = objectives({ quests }, Object.freeze({ ...handlers }))
  const path = []
  for (let node = initial; node != null; node = graph.get(node).next ?? null) path.push(node)
  let index = 0, busy = false
  if (saved !== undefined) {
    requireField(saved?.version === 1 && saved.game === spec.id && saved.visit === visit &&
      saved.initial === initial && Array.isArray(saved.completed) && saved.completed.length <= path.length &&
      path.slice(0, saved.completed.length).every((id, i) => id === saved.completed[i]) &&
      saved.current === (path[saved.completed.length] ?? null), 'objective snapshot')
    index = saved.completed.length
  }
  const game = spec.id
  const current = () => path[index] ?? null
  return Object.freeze({
    get current() { return current() },
    get lastCompleted() { return path[index - 1] ?? null },
    get finished() { return index === path.length },
    step(context) {
      if (busy) throw new Error('Recursive objective step')
      const from = current()
      if (from === null) return null
      busy = true
      try {
        const to = advance(from, context)
        if (to === from) return null
        index++
        return Object.freeze({ game, visit, sequence: index, from, to })
      } finally { busy = false }
    },
    snapshot() {
      return Object.freeze({ version: 1, game, visit, initial, current: current(),
        completed: Object.freeze(path.slice(0, index)) })
    }
  })
}

// Deterministic bounded search; the caller supplies its seeded sample order
// and the same world collision/zone/visibility predicates. Never invent a
// fallback position or mutate a world on behalf of a game.
export function sampleEncounterPosition(attempts, sample, allowed) {
  requireField(Number.isSafeInteger(attempts) && attempts > 0 && attempts <= 4096 &&
    typeof sample === 'function' && typeof allowed === 'function', 'encounter samples')
  for (let i = 0; i < attempts; i++) {
    const point = sample(i)
    requireField(point && Number.isFinite(point.x) && Number.isFinite(point.z) &&
      (point.y === undefined || Number.isFinite(point.y)), 'encounter position')
    if (allowed(point, i) === true) return point
  }
  return undefined
}

// The engine budgets and times attempts. The host alone authorizes an
// expiration/removal and creates a real actor, with its existing factory.
// No clock, randomness, boss rule, population or saved data is replicated.
export function createEncounterScheduler({ initialDelay, saturatedDelay, retryDelay, maxBurst = 64 }) {
  const seconds = n => Number.isFinite(n) && n >= 0
  const count = n => Number.isSafeInteger(n) && n >= 0 && n <= 4096
  requireField([initialDelay, saturatedDelay, retryDelay].every(seconds) &&
    count(maxBurst) && maxBurst > 0, 'encounter timing')
  let delay = initialDelay, serial = 0, busy = false, lastBatch = null
  const batch = (reason, firstSerial, attempted, spawned) => {
    lastBatch = Object.freeze({ reason, firstSerial, attempted, spawned, delay })
    return spawned
  }
  function available() { if (busy) throw new Error('Recursive encounter mutation') }
  return Object.freeze({
    get delay() { return delay },
    get serial() { return serial },
    get lastBatch() { return lastBatch }, // latest bounded presentation/diagnostic result
    advanceSoon(maxDelay) {
      available()
      requireField(seconds(maxDelay), 'encounter delay')
      delay = Math.min(delay, maxDelay)
    },
    tick(dt, pressure, { actors, expired, remove, create }) {
      available()
      requireField(seconds(dt) && Array.isArray(actors) && count(actors.length) && typeof expired === 'function' &&
        typeof remove === 'function' && typeof create === 'function', 'encounter host')
      if (pressure == null) return 0
      const { wave, cap, interval } = pressure
      requireField(count(wave) && count(cap) && wave <= maxBurst && seconds(interval), 'encounter pressure')
      busy = true
      try {
        // The host defines lifetime and owns cleanup (including pools).
        for (let i = actors.length - 1; i >= 0; i--) {
          if (expired(actors[i]) !== true) continue
          const before = actors.length
          remove(i, actors[i])
          requireField(actors.length === before - 1, 'encounter removal')
        }
        delay -= dt
        if (delay > 0) return 0
        const quota = Math.min(wave, cap - actors.length)
        if (quota <= 0) { delay = saturatedDelay; return batch('saturated', serial, 0, 0) }
        const firstSerial = serial
        let spawned = 0, attempted = 0
        for (let i = 0; i < quota; i++) {
          const before = actors.length
          attempted++
          const accepted = create(serial) === true
          requireField(actors.length === before + Number(accepted), 'encounter factory')
          if (!accepted) break
          serial++
          spawned++
        }
        delay = spawned ? interval : retryDelay
        return batch(spawned ? 'spawned' : 'unavailable', firstSerial, attempted, spawned)
      } finally { busy = false }
    }
  })
}

// The manifest selects modules and their execution order. Code stays in the
// host's registry, never in JSON or in user-created Studio documents.
export function gameSystems(spec, registry) {
  return (spec.systems ?? []).map(id => {
    const system = registry[id]
    requireField(Object.hasOwn(registry, id) && system?.apiVersion === spec.apiVersion &&
      typeof system.step === 'function' && (system.dispose == null || typeof system.dispose === 'function'),
    'systems.' + id)
    return system
  })
}
