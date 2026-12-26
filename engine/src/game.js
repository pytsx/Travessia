import { validatePractice } from './abilities.js'
import { validatePostProfile } from './post-profile.js'
import { validateStrikeEnvelope } from './strike-envelope.js'
import { validateDoubleTap } from './keyboard-input.js'
import { validateCombatEffects } from './combat-effects.js'
import { humanMotionCatalog } from './action-catalog.js'
import { humanoidBody } from './mobility.js'
import { API_VERSION } from './runtime.js'
import { validateWorld } from './world.js'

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
    Number.isFinite(visuals.far) && visuals.far > 1 && Number.isFinite(visuals.exposure) && visuals.exposure > 0, 'visuals')
  if (visuals.postProfiles != null) {
    requireField(Object.getPrototypeOf(visuals.postProfiles) === Object.prototype && Object.keys(visuals.postProfiles).length <= 8, 'visuals.postProfiles')
    for (const [name, profile] of Object.entries(visuals.postProfiles)) {
      requireField(identifier(name) && profile != null, 'visuals.postProfiles.' + name)
      validatePostProfile(profile)
    }
  }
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
  }
  if (spec.combat != null) validateCombatEffects(spec.combat)
  if (spec.strike != null) validateStrikeEnvelope(spec.strike)
  if (spec.input?.doubleTap != null) validateDoubleTap(spec.input.doubleTap)
  freezeData(spec, spec.id)
  return spec
}

export function spawnCharacter(spec, position) {
  return humanoidBody({ r: spec.character.radius, ...position })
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
