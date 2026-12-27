import {validatePlayProfile} from './play-profile.js'
import {studioAudioBindings,validateStudioAudioBindings} from './audio-panel.js'
import {validateStudioOperations} from './operations-authoring.js'
import { validateNavigationProbe } from './navigation.js'
import { studioActorOutfits } from './wardrobe-catalog.js'
import { combatEffects, defineGame, generateWorld, shallowBasin } from '@travessia/engine'
import { validateEnvironment, environmentValues, studioClimate } from './environment.js'
import {vegetationCatalogue} from '@travessia/engine/vegetation-catalogue'
import { rigidStep, rigidWorld } from '@travessia/engine/rigid-bodies'
import { projectileRuntime } from '@travessia/engine/projectiles'

export const extent = 32
export const worldExtent = doc => doc?.worldSize===256?128:extent
export const isSectorWorld = doc => doc?.worldSize===256
// Profiles are authored data, not abilities from any registered game.
export const studioMovementProfiles=Object.freeze({
  action:Object.freeze({walk:4.75,sprint:7.35,dash:Object.freeze({speed:18,duration:.2,recovery:.5})}),
  explore:Object.freeze({walk:2.35,sprint:5.4,dash:null}),
})
// The same finite contact/effect registry used by the games. No HP,
// artificial ability or parallel rigid-body state exists in this lab.
const projectileContact={statuses:[],resources:[],combinations:{},actions:{
  'projectile-contact':{window:[0,5+rigidStep],commands:[
    {op:'physical-impulse',x:{param:'x'},z:{param:'z'},maxMagnitude:30}
  ]}
}}
export const defaultMovementProfile='action'
export function movementProfile(id=defaultMovementProfile){
  if(!Object.hasOwn(studioMovementProfiles,id))throw Error('Perfil de movimento inválido.')
  return studioMovementProfiles[id]
}
export const studioSpec = defineGame({
  apiVersion: 1, id: 'travessia-studio',
  world: { generator: 'terrain', size: [extent * 2, extent * 2], resolution: 128, biome: 'studio',
    seed: 42, weather: 'clear', hour: 10 },
  character: { rig: 'humanoid', model: 'man', motion: 'ground', outfit: 'standard',
    radius: 0.36, height: 1.8, maxStep: 0.28, acceleration: 9.81, jumpSpeed: 5.2 },
  input:{doubleTap:{windowMs:250,bindings:{
    KeyW:{action:'dash',direction:[0,1]},KeyA:{action:'dash',direction:[-1,0]},
    KeyS:{action:'dash',direction:[0,-1]},KeyD:{action:'dash',direction:[1,0]},
  }}},
  actions: ['idle', 'walk', 'run', 'talk', 'interact', 'pickup', 'push', 'sit-idle', 'dance'],
  combat:projectileContact,
  projectiles:{lab:{speed:[1,250],lifetime:5,clock:'elapsed',gravity:[0,9.81],group:'neutral',
    sweeps:[{id:'body',radius:.09}],extent,
    surface:{clearance:.09,partsPerCell:2,refinements:7,maxParts:256}}},
  camera: { distance: 4.65, response: 8, fov: 60, shoulder: 0.64 },
  visuals: { far: 180, exposure: 1, quality: 1, fog:{color:0x172733,near:43,far:105,layer:{height:65,variation:.06,frequency:.035,strength:.65}} },
  assets: { standard: { kind: 'outfit', coat: 0x386586, trousers: 0x313746, skin: 0xbf9277, shoes: 0x211f23 } },
  rules: { walk: studioMovementProfiles.action.walk, sprint: studioMovementProfiles.action.sprint }, quests: [], budgets: { voices: 8, particles: 100 },
})
export const actorSpec = defineGame({
  ...studioSpec, character: { ...studioSpec.character, motion: 'actions' },
  actions: studioSpec.actions.filter(key => !['walk', 'run'].includes(key)),
})
export const kinds = {
  block: 'Bloco',
  ball: 'Esfera física',
  target: 'Alvo',
  platform: 'Plataforma com fundação',
  actor: 'Humano articulado',
  glb: 'Modelo GLB',
  vegetation: 'Vegetação / rocha',
}
export const blank = () => ({
  version: 1,
  world: 'travessia-studio',
  relief: 'flat',
  movementProfile:defaultMovementProfile,
  seed: 42,
  amplitude: 3,
  entities: [],
})
export const defaultBasin=Object.freeze({x:0,z:2,size:8,depth:.32,currentX:.4,currentZ:0})
function validateBasinDocument(doc){
  if(doc.water===undefined)return
  const w=doc.water
  if(environmentValues(doc).mode!=='outdoor'||!w||typeof w!=='object'||Array.isArray(w)||
    Object.keys(w).length!==6||Object.keys(w).some(k=>!Object.hasOwn(defaultBasin,k))||
    !Object.values(w).every(Number.isFinite)||w.size<4||w.size>16||w.size%1!==0||
    w.depth<.1||w.depth>.5||Math.hypot(w.currentX,w.currentZ)>1||
    Math.abs(w.x)+w.size/2>30||Math.abs(w.z)+w.size/2>30||
    (w.x-w.size/2)*2%1!==0||(w.z-w.size/2)*2%1!==0)
    throw Error('Água inválida. Use uma bacia rasa alinhada no exterior (4–16 m).')
}
const number = (n, min, max) => typeof n === 'number' && n >= min && n <= max
export function validate(doc) {
  validatePlayProfile(doc?.playProfile)
  validateEnvironment(doc?.environment)
  if(doc?.worldSize!==undefined&&![64,256].includes(doc.worldSize))throw Error('Dimensão de mundo inválida.')
  if(doc?.navigation!==undefined)validateNavigationProbe(doc.navigation,worldExtent(doc))
  validateBasinDocument(doc??{})
  if(isSectorWorld(doc)&&(doc.water||Array.isArray(doc.entities)&&doc.entities.some(e=>e?.kind==='ball'||e?.dynamic===true)))throw Error('Campo de 256 m: apenas objetos estáticos, sem bacia de água nesta etapa.')
  const limit=worldExtent(doc)-4
  if (
    doc?.version !== 1 ||
    doc.world !== 'travessia-studio' ||
    (doc.model !== undefined && !['man', 'woman'].includes(doc.model)) ||
    (doc.movementProfile !== undefined && (typeof doc.movementProfile!=='string'||!Object.hasOwn(studioMovementProfiles,doc.movementProfile))) ||
    !['flat', 'hills'].includes(doc.relief) ||
    !Number.isInteger(doc.seed) ||
    !number(doc.seed, 0, 2147483647) ||
    !number(doc.amplitude, 0, 8) ||
    !Array.isArray(doc.entities) ||
    doc.entities.length > 120
  )
    throw Error('Mundo inválido. Confira o relevo, a semente e o limite de 120 objetos.')
  const ids = new Set()
  for (const e of doc.entities) {
    if (
      !Number.isSafeInteger(e?.id) ||
      !number(e.id, 1, 2147483647) ||
      ids.has(e.id) ||
      !Object.hasOwn(kinds, e.kind) ||
      !number(e.x, -limit, limit) ||
      !number(e.z, -limit, limit) ||
      !number(e.y, 0, 16) ||
      !number(e.scale, 0.25, 3) ||
      !number(e.yaw, -360, 360) ||
      typeof e.solid !== 'boolean' ||
      (e.model !== undefined && (e.kind !== 'actor' || !['man', 'woman'].includes(e.model))) ||
      (e.action !== undefined && (e.kind !== 'actor' || !actorSpec.actions.includes(e.action))) ||
      (e.outfit !== undefined && (e.kind !== 'actor' || typeof e.outfit !== 'string' || !Object.hasOwn(studioActorOutfits,e.outfit))) ||
      (e.dynamic !== undefined && (e.kind !== 'block' || typeof e.dynamic !== 'boolean')) ||
      (e.wind !== undefined && (e.kind !== 'glb' || typeof e.wind !== 'boolean')) ||
      (e.kind === 'glb' && (typeof e.asset !== 'string' || !/^glb-\d+$/.test(e.asset))) ||
      (e.kind === 'vegetation' && (typeof e.asset!=='string'||!Object.hasOwn(vegetationCatalogue,e.asset)||e.solid))
    )
      throw Error('Objeto inválido. Confira posição, escala, rotação e colisão.')
    ids.add(e.id)
  }
  validateStudioOperations(doc)
  if(doc.audio!==undefined)validateStudioAudioBindings(doc.audio,studioAudioBindings(doc))
  if(doc.water!==undefined)makeWorld(doc) // reject actual deep/breached terrain before history commit
  return doc
}

export function makeWorld(doc) {
  const field = generateWorld({
    ...studioSpec.world, seed: doc.seed,
    ...(isSectorWorld(doc)?{size:[256,256],resolution:512}:{}),
    relief: doc.relief === 'flat' ? [] : [
      { amplitude: doc.amplitude * 0.8, frequency: 0.085 },
      { amplitude: doc.amplitude * 0.2, frequency: 0.19 },
    ],
  })
  const water=doc.water?shallowBasin(field,{x:doc.water.x,z:doc.water.z,width:doc.water.size,depth:doc.water.depth,
    current:[doc.water.currentX,doc.water.currentZ],components:[[.38,.21,1.8,.015],[.54,-.3,1.34,.009]],sharpness:.12}):undefined
  if(water)field.shallowWater=water
  const foundations = new Map()
  const levels = doc.entities
    .filter((e) => e.kind === 'platform')
    .map((e) => [e, field.height(e.x, e.z) + e.y])
  for (const [e, level] of levels) {
    const width = 2 * e.scale
    foundations.set(e.id, field.foundation(e.x, e.z, width, width, level))
  }
  water?.seal()
  return { field, foundations, water, climate:studioClimate(doc,studioSpec) }
}

// A new Play/reset simulation copies authored transforms into one Rapier
// world. No simulation writes back to the document, including impulses.
export function simulate(doc, { field, foundations }, assets) {
  const physics = rigidWorld(field, { extent:worldExtent(doc),staticOnly:isSectorWorld(doc) })
  const bodies = new Map()
  let disposed = false, accumulator = 0
  const live = () => { if (disposed) throw new Error('Simulação encerrada.') }
  try {
    for (const entity of doc.entities) {
      const { id, kind, x, z, y, scale, solid } = entity
      const dynamic = kind === 'ball' || (kind === 'block' && entity.dynamic === true)
      const collider = kind === 'glb' ? assets?.get(entity.asset)?.model.userData.collider : null
      const radius = collider?.shape === 'box' ? Math.hypot(collider.halfX, collider.halfZ) : collider?.radius
      const r = scale * (radius ?? (kind === 'actor' ? 0.32 : kind === 'platform' ? 1 : 0.5))
      const halfX = collider?.halfX ? collider.halfX * scale : r
      const halfZ = collider?.halfZ ? collider.halfZ * scale : r
      const foundation = foundations.get(id)
      const bottom = foundation?.level ?? field.height(x, z) + y
      const height = (collider?.height ?? (kind === 'actor' ? 1.7 : kind === 'platform' ? 0.18 : 1)) * scale
      const yaw = (kind === 'platform' ? 0 : entity.yaw) * Math.PI / 180
      const shape = collider?.shape ?? (kind === 'ball' ? 'ball' : kind === 'block' || kind === 'platform' ? 'box' : 'cylinder')
      const collisionBottom = foundation ? bottom - foundation.height : bottom
      physics.add({ id, shape, x, y: collisionBottom, z, r, halfX, halfZ,
        height: bottom + height - collisionBottom, yaw, dynamic, solid, mass: kind === 'block' ? scale ** 3 : 1 })
      bodies.set(id, { entity, dynamic, r, shape, halfX, halfZ, height, bottom, yaw, foundation })
    }
  } catch (error) {
    physics.dispose()
    throw error
  }
  const shots = [], impacts = []
  const audioFacts=[]
  const audioTargets=new Set((doc.audio?.emitters??[]).filter(e=>['push','contact'].includes(e.trigger)).map(e=>e.trigger+':'+e.target))
  let audioSerial=0
  function acceptAudio(trigger,item,at,point){
    const target=String(item.entity.id)
    if(!audioTargets.has(trigger+':'+target))return
    // Actual committed push or projectile contact only; never queue a frame
    // effect. At most a fixed step's bounded 100 projectiles plus one push.
    if(audioFacts.length>=128)return
    audioFacts.push(Object.freeze({id:'studio:'+ ++audioSerial,trigger,target,at,
      position:Object.freeze({x:point.x,y:point.y,z:point.z})}))
  }
  let hits = 0, contacts = 0, lastHit = '', time = 0
  const groundContact=Object.freeze({}),shotActions=new WeakMap()
  const projectiles=projectileRuntime(isSectorWorld(doc)?{lab:{...studioSpec.projectiles.lab,extent:worldExtent(doc)}}:studioSpec.projectiles)
  const effects=combatEffects(studioSpec.combat,{
    physicalImpulse:(item,x,z)=>item.dynamic===true && physics.impulse(item.entity.id,x,z),
    onContact:(contact,{point})=>{
      hits++
      if (impacts.length < studioSpec.budgets.particles) impacts.push({...point,life:.24})
      const item=contact.target
      lastHit=item===groundContact?'Terreno':kinds[item.entity.kind]+' #'+item.entity.id
      if(item!==groundContact)acceptAudio('contact',item,time,point)
    }
  })
  const position = item => item.dynamic ? physics.pose(item.entity.id) :
    { x: item.entity.x, y: item.bottom, z: item.entity.z }
  const positions = () => {
    live()
    return [...bodies.values()].map(item => ({ id: item.entity.id, ...position(item) }))
  }
  function advance() {
    const dt = rigidStep
    time += dt
    for (let i = impacts.length - 1; i >= 0; i--)
      if ((impacts[i].life -= dt) <= 0) impacts.splice(i, 1)
    contacts += physics.step()
    if (!shots.length) return
    // Projectile traversal retains the existing continuous gameplay query,
    // but the target's current pose and resulting impulse use only Rapier.
    const targets = [...bodies.values()].filter(item => item.entity.solid).map(item => ({
      ...position(item), r: item.r, item,
    }))
    const pass=projectiles.beginPass()
    for (let i = shots.length - 1; i >= 0; i--) {
      const shot = shots[i]
      const frame=projectiles.begin(shot,'lab',dt,pass)
      if(!frame){shots.splice(i,1);continue}
      const {hit,terrain:groundHit}=projectiles.sweep(frame,{body:{targets,slab:target=>({
        min:target.y-.09,max:target.y+target.item.height+.09
      })}},{surface:field})
      if (hit || groundHit) {
        const terminal=projectiles.finish(frame,'consume',{reason:groundHit?'ground':'body',contact:true})
        const item=terminal.group==='surface'?groundContact:terminal.target.item
        shotActions.get(terminal.projectile).hit(item,time,{x:shot.vx*.12,z:shot.vz*.12},
          {point:groundHit??hit,projectileContact:terminal})
        shots.splice(i,1)
      }else{
        // Lab contact precedes age/extent: collision commits no pose/age.
        const expired=projectiles.advanceClock(frame)
        if(expired||projectiles.outside(frame)){
          projectiles.finish(frame,'consume',{reason:expired?'expired':'extent'})
          shots.splice(i,1)
        }else{
          projectiles.commitPosition(frame)
          projectiles.finish(frame,'continue')
        }
      }
    }
  }
  return {
    shots, impacts, positions,
    drainAudioFacts(){return audioFacts.splice(0)},
    acceptedPushAudio(id){
      const item=bodies.get(id)
      if(!item||!audioTargets.has('push:'+id))return
      const at=position(item)
      acceptAudio('push',item,time+rigidStep,{x:at.x,y:at.y+item.height/2,z:at.z})
    },
    clearSegment:physics.clearSegment,
    colliders() {
      live()
      return [...bodies.values()].filter(({ entity }) => entity.solid).map(item => {
        const { entity, r, height, yaw, foundation } = item
        const { x, y, z } = position(item)
        return {
          id: entity.id, shape: entity.kind === 'ball' ? 'ball' : undefined,
          ...(item.shape === 'box' ? { halfX: item.halfX, halfZ: item.halfZ, yaw } : {}),
          walkable: item.shape === 'box', x, z, r,
          bottom: foundation ? y - foundation.height : y, top: y + height,
        }
      })
    },
    push(id, x, z) {
      live()
      if (bodies.get(id)?.dynamic) physics.impulse(id, x * 0.45, z * 0.45)
    },
    // Read current native body positions; authored transforms are unchanged.
    interactionTargets(source, range = Infinity) {
      live()
      const targets = []
      for (const item of bodies.values()) {
        if (!item.dynamic || !item.entity.solid) continue
        const at = position(item)
        // Cheap conservative broadphase, engine still resolves exact range,
        // angle, vertical reach, authority and LOS on each request/marker.
        if (source && (Math.abs(at.x-source.x)>range || Math.abs(at.z-source.z)>range)) continue
        targets.push({ id: item.entity.id, actionId: 'push', position: { ...at, y: at.y + item.height / 2 } })
      }
      return targets
    },
    interactionPosition(id) {
      live()
      const item = bodies.get(id)
      return item ? position(item) : null
    },
    interactionSocket(id) {
      live()
      const item=bodies.get(id)
      if(!item||!item.entity.solid)return null
      const at=position(item)
      return {...at,y:at.y+item.height/2}
    },
    openOperationSession() {
      live()
      if(isSectorWorld(doc))throw Error('Operações requerem campo residente de 64 m.')
      const activated=new Set()
      let closed=false
      const canActivate=id=>{
        live()
        const item=bodies.get(id)
        return !closed&&!!item&&!item.dynamic&&item.entity.solid&&
          ['block','target'].includes(item.entity.kind)&&!activated.has(id)
      }
      return Object.freeze({
        canActivate,
        activate(id){
          if(!canActivate(id))return false
          activated.add(id);return true
        },
        snapshot(){return Object.freeze([...activated])},
        dispose(){closed=true;activated.clear()}
      })
    },
    canPush(id) {
      live()
      return !!bodies.get(id)?.dynamic && physics.supported(id)
    },
    contextualPush(id, source) {
      live()
      const item = bodies.get(id)
      if (!item?.dynamic || !physics.supported(id) || !source ||
          ![source.x, source.z].every(Number.isFinite)) return false
      const at = position(item), dx = at.x - source.x, dz = at.z - source.z
      const length = Math.hypot(dx, dz)
      return length > 1e-6 && physics.impulse(id, dx / length * 3, dz / length * 3)
    },
    get stats() { return { hits, contacts, lastHit } },
    impulse(id, x = 6, z = 0) {
      live()
      if (!physics.supported(id)) throw Error('Selecione um corpo dinâmico com colisão apoiado.')
      physics.impulse(id, x, z)
    },
    fire(start, direction, speed, acceleration) {
      live()
      if (shots.length >= 100) throw Error('Limite de 100 projéteis em voo.')
      const shot={ ...start, vx: direction.x * speed, vy: direction.y * speed,
        vz: direction.z * speed, acceleration, age: 0 }
      // Reject malformed native impulse input before storing a shot. The
      // editor supplies a unit direction and a 1–250m/s speed.
      const max=studioSpec.combat.actions['projectile-contact'].commands[0].maxMagnitude
      if(![shot.x,shot.y,shot.z,shot.vx,shot.vy,shot.vz,acceleration].every(Number.isFinite)||
        Math.hypot(shot.vx*.12,shot.vz*.12)>max+1e-9)throw new RangeError('Projétil inválido.')
      // One bounded action per actual launch, using the existing fixed clock.
      projectiles.launch('lab',shot)
      shotActions.set(shot,effects.begin('projectile-contact',time,shot))
      shots.push(shot)
    },
    step(dt) {
      live()
      if (!Number.isFinite(dt) || dt < 0) throw new RangeError('Passo de simulação inválido.')
      // Fixed 60 Hz for body, contact and projectile state. At most eight
      // catch-up steps; longer wall-clock stalls discard excess deliberately.
      accumulator = Math.min(accumulator + dt, rigidStep * 8)
      const count = Math.floor((accumulator + 1e-10) / rigidStep)
      accumulator = Math.max(0, accumulator - count * rigidStep)
      for (let i = 0; i < count; i++) advance()
    },
    dispose() {
      if (disposed) return
      disposed = true
      physics.dispose()
      bodies.clear()
      shots.length = impacts.length = 0
    },
  }
}
