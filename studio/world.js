import {interactionSurface} from '@travessia/engine'
import {validateTerritory,regionalOrigin,livingEnvironment,exposedSurface} from '@travessia/engine/living-environment'
import {checkCourse,courseEcologySpawns} from './bridge-course.js'
import {validateSequence} from './sequence.js'
import {validateMission,campaignData} from './campaign.js'
import {validateEncounter} from './encounter.js'
import {validateNpcPatrols} from './authoring/moving-npc.js'
import {validateStudioVoxelDocument,voxelPreviewDatum} from './voxel-terrain.js'
import {validateStudioSegments} from './scene-transition.js'
import {compileStorm} from './authoring/storm.js'
import {validatePrefabs} from './authoring/assemblies.js'
import {constructionPlan} from './authoring/construction.js'
import {compileLibrary} from './authoring/library.js'
import {validateRiverCrossing,crossingGeometryPlan} from '@travessia/engine/river-crossing'
import {validateStudioBoundaryTopology} from './boundary-authoring.js'
import {terrainDocumentBounds,terrainEntityLimit,terrainProfileField} from './terrain-profile.js'
import {validatePlayerSpawn} from './player-spawn.js'
import {validateStudioLocalLights} from './local-light-authoring.js'
import {validateRigidProperties,compileRigidProperties} from './rigid-properties.js'
import {validatePlayProfile} from './play-profile.js'
import {validateStudioHud} from './hud-profile.js'
import {validateStudioSessionMenu} from './session-menu-profile.js'
import {validateStudioPublicationProfile} from './publication-profile.js'
import {studioAudioBindings,validateStudioAudioBindings} from './audio-panel.js'
import {validateStudioOperations} from './operations-authoring.js'
import {createOperationAssetResolver,canActivateCheckpoint,requireOperationModelBindings} from './operation-model-capabilities.js'
import { validateNavigationProbe } from './navigation.js'
import { studioActorOutfits } from './wardrobe-catalog.js'
import { combatEffects, defineGame, generateWorld, shallowBasin } from '@travessia/engine'
import { validateEnvironment, environmentValues, studioClimate } from './environment.js'
import {vegetationCatalogue} from '@travessia/engine/vegetation-catalogue'
import { rigidStep, rigidWorld, createRigidResidence,planRigidResidence,rigidSupportFootprint,terrainFootprintKeys,validateRigidFluidBody } from '@travessia/engine/rigid-bodies'
import { projectileRuntime } from '@travessia/engine/projectiles'
import { fieldFluidSampler } from '@travessia/engine/articulated-body'

export const extent = 32
export const worldExtent=doc=>terrainDocumentBounds(doc).playable
export const physicalTerrainExtent=doc=>terrainDocumentBounds(doc).extent
export const isSectorWorld=doc=>doc?.voxelTerrain===undefined&&doc?.terrainProfile===undefined&&doc?.worldSize===256
export function legacyTerrainProfile(doc){return {version:1,size:[doc.worldSize??64,doc.worldSize??64],margin:0,resolution:doc.worldSize===256?512:128,seed:doc.seed,biome:studioSpec.world.biome,weather:studioSpec.world.weather,hour:studioSpec.world.hour,relief:doc.relief==="flat"?[]:[{amplitude:doc.amplitude*.8,frequency:.085},{amplitude:doc.amplitude*.2,frequency:.19}]}}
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
    Math.abs(w.x)+w.size/2>worldExtent(doc)-2||Math.abs(w.z)+w.size/2>worldExtent(doc)-2||
    (w.x-w.size/2)*2%1!==0||(w.z-w.size/2)*2%1!==0)
    throw Error('Água inválida. Use uma bacia rasa alinhada no exterior (4–16 m).')
}
const number = (n, min, max) => typeof n === 'number' && n >= min && n <= max
export function validate(doc,assets) {
  const voxel=validateStudioVoxelDocument(doc)
  validatePlayProfile(doc?.playProfile)
  validateStudioSegments(doc)
  validateStudioHud(doc?.hud)
  validateStudioSessionMenu(doc?.sessionMenu)
  validateStudioPublicationProfile(doc?.publicationProfile)
  validateEnvironment(doc?.environment)
  if(doc?.boundaryTopology!==undefined)validateStudioBoundaryTopology(doc.boundaryTopology,{extent:worldExtent(doc),sector:isSectorWorld(doc),outdoor:environmentValues(doc).mode==='outdoor',radius:studioSpec.character.radius})
  if(doc?.worldSize!==undefined&&![64,256].includes(doc.worldSize))throw Error('Dimensão de mundo inválida.')
  if(doc?.navigation!==undefined)validateNavigationProbe(doc.navigation,worldExtent(doc))
  validateBasinDocument(doc??{})
  if(doc?.terrainProfile!==undefined&&worldExtent(doc)>56)throw Error('Perfil autorado: domínio residente máximo de 112 m; mundos legados de 256 m continuam setorizados.')
  if(doc?.terrainProfile?.valley&&doc.water!==undefined)throw Error('Bacia rasa e vale autorado não podem coexistir.')
  const river=validateRiverCrossing(doc?.riverCrossing)
  if(river&&(!doc.terrainProfile?.valley||environmentValues(doc).mode!=='outdoor'||doc.water!==undefined||terrainDocumentBounds(doc).extent<=river.edgeInset))throw Error('Rio e ponte requerem vale fluvial autorado e ambiente exterior, sem bacia rasa.')
  const spawn=validatePlayerSpawn(doc?.playerSpawn)
  if(spawn&&(Math.abs(spawn.x)+studioSpec.character.radius>worldExtent(doc)||Math.abs(spawn.z)+studioSpec.character.radius>worldExtent(doc)))throw Error('Ponto inicial fora do terreno jogável.')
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
    const limit=terrainEntityLimit(doc,e)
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
      (e.kind === 'vegetation' && (typeof e.asset!=='string'||!Object.hasOwn(vegetationCatalogue,e.asset)||e.solid!==(e.trunk!==undefined)))||
      (e.trunk!==undefined&&(e.kind!=='vegetation'||!vegetationCatalogue[e.asset].procedural||!number(e.trunk,.01,1)))
    )
      throw Error('Objeto inválido. Confira posição, escala, rotação e colisão.')
    const properties=validateRigidProperties(e)
    if(properties?.fluid)validateRigidFluidBody({shape:e.kind==='ball'?'ball':'box',r:e.scale/2,
      halfX:e.scale/2,halfZ:e.scale/2,height:e.scale,mass:properties.mass??(e.kind==='block'?e.scale**3:1),fluid:properties.fluid})
    ids.add(e.id)
  }
  validateSequence(doc)
  validateEncounter(doc)
  checkCourse(doc)
  validateMission(doc)
  campaignData(doc)
  validateNpcPatrols(doc,worldExtent(doc))
  validateStudioLocalLights(doc,worldExtent(doc))
  const library=compileLibrary(doc,actorSpec.actions)
  compileStorm(doc,library,worldExtent(doc))
  constructionPlan(doc,worldExtent(doc))
  validatePrefabs(doc)
  validateStudioOperations(doc)
  if(doc.audio!==undefined)validateStudioAudioBindings(doc.audio,studioAudioBindings(doc))
  if(doc.ecology!==undefined){
    validateTerritory(doc.ecology,worldExtent(doc))
    if(voxel&&(doc.ecology.genesis||doc.ecology.strokes.some(s=>['raise','lower','river'].includes(s.kind))))throw Error('O volume exige escavação nativa. Use um terreno de superfície para a gênese, a altitude e os rios.')
    if(!voxel&&(environmentValues(doc).mode!=='outdoor'||!['procedural','forest','rocky'].includes(environmentValues(doc).surface)))throw Error('A região pintada precisa do exterior e de solo procedural, florestal ou rochoso.')
  }
  validateRigidFluidDomain(doc,voxel,river)
  if(doc.water!==undefined||doc.ecology?.strokes.some(s=>['raise','lower','river'].includes(s.kind)))makeWorld(doc,null,null,{assets}) // reject actual deep/breached terrain before history commit
  if(voxel)doc.voxelTerrain=voxel
  return doc
}

// The ecology footprint and the physical body use the same admitted model
// descriptor. Keep the original radius for ordinary catalogue objects and
// conservatively enclose a larger imported box in its circumcircle.
const entityAssetCollider=(entity,assets)=>entity.kind==='glb'?assets?.get(entity.asset)?.model.userData.collider:null
const colliderRadius=collider=>collider?.shape==='box'?Math.hypot(collider.halfX,collider.halfZ):collider?.radius
const ecologyProtectionRadius=(entity,assets)=>Math.max(.9,entity.scale*(entity.kind==='platform'?1.6:1),entity.scale*(colliderRadius(entityAssetCollider(entity,assets))??0))
export function makeWorld(doc,ecologySnapshot=null,weather=null,{assets,collection,genesisFrame}={}) {
  const voxel=validateStudioVoxelDocument(doc)
  const origin=doc.ecology?regionalOrigin(doc.ecology):null
  const climate=studioClimate(doc,studioSpec,origin,weather)
  if(voxel){
    const field=voxelPreviewDatum(voxel),extent=worldExtent(doc)
    if(origin)field.bindHabitat=(triangles,spawn)=>{
      // One native surface serves habitat AND cartography. Publish both
      // only after successful binding; the KCC's zero datum is unchanged.
      const surface=exposedSurface(triangles,extent)
      const ecology=livingEnvironment({field:surface,recipe:doc.ecology,extent,
        climatology:origin,readOnlyBed:true,snapshot:ecologySnapshot,
        protectedSites:spawn?[{x:spawn.x,z:spawn.z,radius:1.55}]:[]})
      field.ecology=ecology
      field.cartographicSurface=surface
    }
    return {field,foundations:new Map(),voxel,climate}
  }
  const native=doc.terrainProfile===undefined?null:terrainProfileField(doc.terrainProfile)
  const river=validateRiverCrossing(doc.riverCrossing)
  if(river&&!native?.spec.valley)throw Error('Travessia requer campo de vale nativo.')
  // A requested crossing may prepare authored transforms at native walk height,
  // but neither rigid nor player simulation can advance until the visible
  // bridge and both actual trimesh supports mount atomically. Absent = bed.
  const field = native?{...native,height:river?native.height:native.bed??native.height}:generateWorld({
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
  if(river)field.riverWater={submerged:(body,t,swell)=>native.submerged(body,t,swell),pace:body=>native.pace(body.x,body.z),drift:(body,t,dt,swell)=>native.drift(body,t,dt,swell)}
  const foundations = new Map()
  const levels = doc.entities
    .filter((e) => e.kind === 'platform')
    .map((e) => [e, field.height(e.x, e.z) + e.y])
  for (const [e, level] of levels) {
    const width = 2 * e.scale
    foundations.set(e.id, field.foundation(e.x, e.z, width, width, level))
  }
  water?.seal()
  if(origin){
    const extent=worldExtent(doc),structure=constructionPlan(doc,extent)
    const spawns=courseEcologySpawns(doc,collection),oldSpawn=spawn=>({...spawn,radius:1.55})
    const protections=[
      ...doc.entities.map(e=>({x:e.x,z:e.z,radius:ecologyProtectionRadius(e,assets)})),
      ...(structure?.colliders??[]).map(c=>({x:c.x,z:c.z,radius:Math.hypot(c.halfX,c.halfZ)+.4})),
    ]
    const sites=spawns?spawns.map(({x,z})=>({x,z,radius:1.55})):[oldSpawn(doc.playerSpawn??{x:0,z:7})]
    const crossing=river?crossingGeometryPlan(field):null
    const corridor=crossing?{shape:'box',x:0,z:(crossing.span[0]+crossing.span[1])/2,
      halfX:Math.max(crossing.halfWidth,...crossing.strips.map(s=>s.width/2)),halfZ:(crossing.span[1]-crossing.span[0])/2}:null
    // The existing corridor migration may probe several historical reserve
    // identities. Gênese applies its terrain delta before ecology checkpoint
    // admission. Keep one bounded pre-formation bed only for this recovery
    // path; each probe must start from the same native authored authority.
    const baseFormation=ecologySnapshot&&corridor&&native?.spec.valley&&doc.ecology.genesis?
      {heights:field.heights.slice(),genesis:field.genesis,hadGenesis:Object.hasOwn(field,'genesis')}:null
    const restoreFormation=()=>{
      if(!baseFormation)return
      field.heights.set(baseFormation.heights)
      if(baseFormation.hadGenesis)field.genesis=baseFormation.genesis
      else delete field.genesis
    }
    const create=(entries,snapshot=ecologySnapshot,reserve=true,report=true)=>livingEnvironment({field,extent,genesisFrame:report?genesisFrame:undefined,recipe:doc.ecology,climatology:origin,
      protectedSites:[...entries,...protections,...(reserve&&corridor?[corridor]:[])],
      paths:field.spec.paths??[],readOnlyBed:!!water||!!native?.spec.valley,snapshot})
    try{field.ecology=create(sites)}catch(error){
      // The native valley bed is read-only. Verify exact former authority
      // first (two spawns or either original single-margin layout), then
      // migrate only the identity of a checkpoint whose carried/deposited
      // ecological objects still exist unchanged in the reserved world.
      // No silent restart, deletion, or reclassification on disagreement.
      if(!ecologySnapshot||!corridor||!native?.spec.valley||!(error instanceof RangeError)||error.message!=='Memória ecológica incompatível com este território.')throw error
      let previous
      for(const entries of [sites,...(spawns??[]).map(spawn=>[oldSpawn(spawn)])]){
        try{restoreFormation();previous=create(entries,ecologySnapshot,false,!baseFormation);break}catch(e){
          if(!(e instanceof RangeError)||e.message!==error.message)throw e
        }
      }
      if(!previous)throw error
      const historical=baseFormation?{heights:field.heights.slice(),grid:field.genesis.grid}:null
      restoreFormation()
      const target=create(sites,null,true,!baseFormation),oldById=new Map(previous.points.map(p=>[p.id,p])),newById=new Map(target.points.map(p=>[p.id,p]))
      // An ecology history from another physical formation cannot be made
      // compatible by relabelling its identity. Exact native Gênese channels
      // and terrain must agree, in addition to the existing custody checks.
      if(historical){
        const equal=(a,b)=>a.length===b?.length&&a.every((value,i)=>Object.is(value,b[i]))
        const next=field.genesis.grid
        if(!equal(historical.heights,field.heights)||Object.keys(historical.grid).length!==Object.keys(next).length||
           Object.entries(historical.grid).some(([k,values])=>!equal(values,next[k])))
          throw RangeError('Memória ecológica incompatível com a formação reservada da ponte. O progresso anterior foi preservado.')
      }
      if(ecologySnapshot.removed.some(id=>{
        const a=oldById.get(id),b=newById.get(id)
        return !a||!b||a.kind!==b.kind||a.x!==b.x||a.y!==b.y||a.z!==b.z||a.scale!==b.scale||a.yaw!==b.yaw||a.tint!==b.tint
      }))throw RangeError('Memória ecológica incompatível com o corredor reservado da ponte. O progresso anterior foi preservado.')
      // The solver revalidates deposited coordinates, all parcels and clock;
      // if a deposited object lies inside the new reserve, it must refuse.
      restoreFormation()
      field.ecology=create(sites,{...ecologySnapshot,identity:target.checkpoint().identity},true,!baseFormation)
    }
    field.surfaceMaterialAt??=field.ecology.materialAt
  }
  return { field, foundations, water, river, climate }
}

// A new Play/reset simulation copies authored transforms into one Rapier
// world. No simulation writes back to the document, including impulses.
function validateRigidFluidDomain(doc,voxel,river){
  const enabled=doc.entities.some(e=>e.rigidProperties?.fluid!==undefined)
  if(enabled&&(voxel||river||isSectorWorld(doc)||doc.terrainProfile?.valley||doc.ecology?.strokes.some(s=>s.kind==='river')))
    throw Error('Flutuação experimental requer terreno contínuo sem rio, setores ou voxels.')
  return enabled
}
export function simulate(doc, { field, foundations, river, voxel }, assets, saved) {
  const operationAssets=createOperationAssetResolver(id=>assets?.get(id))
  requireOperationModelBindings(doc,operationAssets)
  const patrolIds=new Set(validateNpcPatrols(doc,worldExtent(doc)).map(p=>p.actorId))
  const structure=constructionPlan(doc,worldExtent(doc))
  const staticParts=structure?.colliders.map(c=>({...c,r:Math.hypot(c.halfX,c.halfZ),walkable:true,yaw:0}))??[]
  const sectorDynamic=isSectorWorld(doc)&&doc.entities.some(e=>e.kind==='ball'||e.dynamic===true)
  const fluidEnabled=validateRigidFluidDomain(doc,voxel,river)
  if(fluidEnabled&&(field.riverWater!=null||!!field.shallowWater!==!!doc.water||
    !Number.isFinite(saved?.time??0)||(saved?.time??0)<0))
    throw Error('Autoridade de água ou relógio incompatível com flutuação experimental.')
  const fluidEnvironment=fluidEnabled?{sample:field.shallowWater?fieldFluidSampler(field,{waterSource:'shallow'}):()=>null,maxDensity:1000}:undefined
  let fluidTime=saved?.time??0
  const physicalBounds={extent:worldExtent(doc),size:64},physics=rigidWorld(field,{extent:physicalBounds.extent,terrainExtent:(river||voxel)?physicalBounds.extent:physicalTerrainExtent(doc),staticOnly:isSectorWorld(doc)&&!sectorDynamic,streamedTerrain:sectorDynamic||!!river||!!voxel,residentKinematics:!!river&&patrolIds.size>0,restoreBodies:!!saved&&!isSectorWorld(doc),...(fluidEnabled?{rigidFluid:fluidEnvironment}:{})})
  let riverActive=false,voxelPlaying=false
  const requireRiver=()=>{if(river&&!riverActive)throw Error('Aguarde a ativação física e visual da travessia.')}
  const bodies = new Map(),definitions=new Map(),npcPoses=new Map()
  const residence=sectorDynamic?createRigidResidence({capacity:24,capture:physics.capture,remove:physics.removeDynamic,
    restore(id,state){physics.add({...definitions.get(id),state});return true}}):null
  let terrainResidence,terrainFocus,residencePlan
  const active=item=>!item.retired&&(!item.dynamic||!residence||residence.isActive(item.entity.id))
  // Conservative support radius includes the maximum accepted external
  // horizontal impulse displacement for one fixed tick plus clearance.
  const supportRadius=item=>(item.shape==='box'?Math.hypot(item.halfX,item.halfZ):item.r)+140*rigidStep+.25
  const footprintKeys=(item,state)=>terrainFootprintKeys(rigidSupportFootprint(state,supportRadius(item),rigidStep),physicalBounds)
  function prepareSectorBodies(focus,terrain){
    live()
    if(!residence)return null
    terrainResidence=terrain;terrainFocus={x:focus.x,z:focus.z,r:focus.r}
    const candidates=[...bodies.values()].filter(e=>e.dynamic).map(item=>({id:item.entity.id,active:active(item),state:residence.state(item.entity.id),radius:supportRadius(item)}))
    const ready=terrain.readyKeys
    const plan=planRigidResidence({focus:terrainFocus,bounds:physicalBounds,candidates,baseKeys:terrain.desiredKeys(focus),readyKeys:ready,maxTiles:12,maxBodies:24})
    // Native removal precedes any tile release or next solver step; a body
    // without support remains explicitly suspended, never phantom-integrated.
    for(const id of plan.suspend)if(!residence.suspend(id))throw Error('Falha ao suspender corpo nativo')
    let blocked=0
    for(const id of plan.activate){
      const item=bodies.get(id)
      const restored=residence.activate(id,state=>footprintKeys(item,state).every(key=>ready.includes(key))&&
        (!Number.isFinite(focus.r)||Math.hypot(state.translation.x-focus.x,state.translation.z-focus.z)>(item.shape==='box'?Math.hypot(item.halfX,item.halfZ):item.r)+focus.r+.1))
      if(!restored)blocked++ // never materialize a collider overlapping the live actor
    }
    residencePlan={...plan,blocked};return plan.wanted
  }
  function applyImpulse(item,x,z){
    if(river&&!riverActive)return false
    if(!item?.dynamic||!active(item))return false
    const id=item.entity.id
    if(residence){
      if(!terrainResidence)return false
      const proposal=physics.predictImpulseState(id,x,z)
      if(!proposal||!footprintKeys(item,proposal).every(key=>terrainResidence.readyKeys.includes(key)))return false
    }
    return physics.impulse(id,x,z)
  }
  let closing = false, disposing = false, disposed = false, accumulator = 0
  const live = () => { if (closing) throw new Error('Simulação encerrada.') }
  try {
    for(const part of staticParts)physics.add(part)
    for (const entity of doc.entities) {
      const { id, kind, x, z, y, scale, solid } = entity
      const dynamic = kind === 'ball' || (kind === 'block' && entity.dynamic === true)
      const collider = entityAssetCollider(entity,assets)
      const radius = colliderRadius(collider)
      const r = scale * (entity.trunk ?? radius ?? (kind === 'actor' ? (patrolIds.has(id)?studioSpec.character.radius:.32) : kind === 'platform' ? 1 : 0.5))
      const halfX = collider?.halfX ? collider.halfX * scale : r
      const halfZ = collider?.halfZ ? collider.halfZ * scale : r
      const foundation = foundations.get(id)
      const bottom = foundation?.level ?? field.height(x, z) + y
      const height = (entity.trunk?3:collider?.height ?? (kind === 'actor' ? (patrolIds.has(id)?studioSpec.character.height:1.7) : kind === 'platform' ? 0.18 : 1)) * scale
      const yaw = (kind === 'platform' ? 0 : entity.yaw) * Math.PI / 180
      const shape = collider?.shape ?? (kind === 'ball' ? 'ball' : kind === 'block' || kind === 'platform' ? 'box' : 'cylinder')
      const collisionBottom = foundation ? bottom - foundation.height : bottom
      const definition={id,shape,x,y:collisionBottom,z,r,halfX,halfZ,height:bottom+height-collisionBottom,yaw,dynamic,solid,...(patrolIds.has(id)?{kinematic:true}:{}),mass:kind==='block'?scale**3:1,...compileRigidProperties(entity)}
      if(saved&&dynamic)definition.state=saved.objects[id]
      const state=saved?.patrol[id]?.body
      if(state)Object.assign(definition,{x:state.x,z:state.z,y:field.height(state.x,state.z)+state.y,yaw:state.yaw})
      definitions.set(id,definition)
      bodies.set(id,{entity,dynamic,r,shape,halfX,halfZ,height,bottom,yaw,foundation})
      if(residence&&dynamic)residence.register(id,{version:1,translation:{x,y:collisionBottom+definition.height/2,z},rotation:{x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)},linear:{x:0,y:0,z:0},angular:{x:0,y:0,z:0},sleeping:false})
      else if(Math.abs(x)<=physicalBounds.extent&&Math.abs(z)<=physicalBounds.extent)physics.add(definition)
    }
  } catch (error) {
    residence?.dispose();physics.dispose()
    throw error
  }
  const shots = [], impacts = []
  const audioFacts=[]
  const audioTargets=new Set((doc.audio?.emitters??[]).filter(e=>['push','contact','operation'].includes(e.trigger)).map(e=>e.trigger+':'+e.target))
  let audioSerial=0
  function acceptAudio(trigger,target,at,point){
    if(!audioTargets.has(trigger+':'+target))return
    // Actual committed operation/push or projectile contact only; no frame
    // effects. A separately authored push cue may coexist with operation cue.
    // The same queue, simulation serial and voice budget bound both.
    if(audioFacts.length>=128)return
    audioFacts.push(Object.freeze({id:'studio:'+ ++audioSerial,trigger,target,at,
      position:Object.freeze({x:point.x,y:point.y,z:point.z})}))
  }
  let hits = 0, contacts = 0, lastHit = '', time = 0
  const groundContact=Object.freeze({}),shotActions=new WeakMap(),delivery=new WeakMap()
  const projectiles=projectileRuntime((isSectorWorld(doc)||doc.terrainProfile!==undefined)?{lab:{...studioSpec.projectiles.lab,extent:worldExtent(doc)}}:studioSpec.projectiles)
  const effects=combatEffects(studioSpec.combat,{
    physicalImpulse:(item,x,z)=>applyImpulse(item,x,z),
    onContact:(contact,{point})=>{
      hits++
      if (impacts.length < studioSpec.budgets.particles) impacts.push({...point,life:.24})
      const item=contact.target
      lastHit=item===groundContact?'Terreno':(kinds[item.entity.kind]??'Construção')+' #'+item.entity.id
      if(item!==groundContact)acceptAudio('contact',String(item.entity.id),time,point)
    }
  })
  const position = item => {
    if(patrolIds.has(item.entity.id))return physics.pose(item.entity.id)
    if(!item.dynamic)return {x:item.entity.x,y:item.bottom,z:item.entity.z}
    if(active(item))return physics.pose(item.entity.id)
    const {translation:p}=residence.state(item.entity.id);return {x:p.x,y:p.y-definitions.get(item.entity.id).height/2,z:p.z}
  }
  const positions = () => {
    live()
    return [...bodies.values()].map(item => ({ id: item.entity.id, ...position(item),...(item.retired?{retired:true}:{}),...(npcPoses.get(item.entity.id)??{}),...(residence?{resident:active(item)}:{}) }))
  }
  function advance(fluidClock) {
    const dt = rigidStep
    // Failed sampling consumes neither local clock nor impacts. The only
    // native integration still belongs to physics.step; ordinary dry mode
    // keeps the exact prior ordering.
    let fluidContacts
    if(fluidEnabled){fluidContacts=physics.step(undefined,fluidClock);fluidTime=fluidClock.time}
    time += dt
    for (let i = impacts.length - 1; i >= 0; i--)
      if ((impacts[i].life -= dt) <= 0) impacts.splice(i, 1)
    if(residence&&terrainResidence)prepareSectorBodies(terrainFocus,terrainResidence)
    contacts += fluidEnabled?fluidContacts:physics.step()
    if (!shots.length) return
    // Projectile traversal retains the existing continuous gameplay query,
    // but the target's current pose and resulting impulse use only Rapier.
    const targets = [...bodies.values()].filter(item => item.entity.solid&&active(item)).map(item => ({
      ...position(item), r: item.r, item,
    }))
    // The existing projectile host uses disc/slab queries for all boxes.
    for(const part of staticParts)targets.push({...part,item:{height:part.height,entity:{id:part.id,kind:'building'}}})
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
        const cast=delivery.get(shot)
        if(cast&&item!==groundContact)cast.onHit(item.entity.id,Math.hypot(hit.x-cast.start.x,hit.y-cast.start.y,hit.z-cast.start.z))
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
    saveObjects(){
      live()
      return Object.fromEntries([...bodies.values()].filter(e=>e.dynamic).map(({entity:{id}})=>{
        requireRiver()
        if(residence||voxel)throw Error('O salvamento não inclui objetos suspensos em setores.')
        return [id,physics.capture(id)]
      }))
    },
    retireActor(id){
      live()
      const item=bodies.get(id)
      if(item?.entity.character?.role!=='enemy'||!physics.retireProxy(id))return false
      item.retired=true
      return true
    },
    claimNpcPose(id){
      live()
      if(!patrolIds.has(id)||npcPoses.has(id))throw Error('Patrulha não autorizada.')
      const lease=physics.claimKinematic(id)
      npcPoses.set(id,{})
      let closed=false
      return Object.freeze({
        move(p){live();if(closed||!Number.isFinite(p.moving)||p.moving<0||typeof p.grounded!=='boolean'||!Number.isFinite(p.travel))throw Error('Pose de patrulha inválida.')
          lease.move(p)
          npcPoses.set(id,{yaw:p.yaw,moving:p.moving,grounded:p.grounded,travel:p.travel})
        },
        read(){live();return lease.read()},
        dispose(){if(closed)return;closed=true;lease.dispose();npcPoses.delete(id)},
      })
    },
    sectorPort:residence?physics:null,voxelPort:voxel?physics:null,prepareSectorBodies,
    beginVoxelPlay(){live();if(!voxel||voxelPlaying)throw Error('Sessão volumétrica inválida.');voxelPlaying=true},
    endVoxelPlay(){if(!closing)voxelPlaying=false},
    attachRiverTerrain(bed,crossing){
      live()
      if(!river||riverActive)throw Error('Travessia física inválida.')
      try{physics.addTerrain('river-bed',bed.vertices,bed.indices);physics.addTerrain('river-crossing',crossing.vertices,crossing.indices);riverActive=true}
      catch(error){physics.removeTerrain('river-bed');physics.removeTerrain('river-crossing');throw error}
      return ()=>{if(!riverActive)return;riverActive=false;physics.removeTerrain('river-crossing');physics.removeTerrain('river-bed')}
    },
    get riverActive(){return !closing&&riverActive},
    releaseSectorBodies(){live();if(residence)for(const item of bodies.values())if(item.dynamic&&active(item)&&!residence.suspend(item.entity.id))throw Error('Falha ao liberar corpo nativo');terrainResidence=terrainFocus=undefined},
    get sectorBodies(){return residence?{...residence.stats,waiting:(residencePlan?.waiting.length??0)+(residencePlan?.blocked??0)}:null},
    sectorBodyState(id){if(closing)return null;const item=bodies.get(id);return residence&&item?.dynamic?{active:active(item),state:residence.state(id)}:null},
    drainAudioFacts(){live();return audioFacts.splice(0)},
    acceptedPushAudio(id){
      live()
      const item=bodies.get(id)
      if(!item||!active(item)||!audioTargets.has('push:'+id))return
      const at=position(item)
      acceptAudio('push',String(item.entity.id),time+rigidStep,{x:at.x,y:at.y+item.height/2,z:at.z})
    },
    acceptedOperationAudio(receipt){
      live()
      // Private player interaction host passes the once-per-visit projection
      // of an actual committed engine event. This is presentation only.
      if(receipt?.trigger!=='operation'||!audioTargets.has('operation:'+receipt.target))return
      acceptAudio('operation',receipt.target,time+rigidStep,receipt.position)
    },
    clearSegment:(...args)=>!closing&&physics.clearSegment(...args),
    colliders(includeSuspended=false) {
      live()
      return [...bodies.values()].filter(item => !item.retired&&item.entity.solid&&(active(item)||includeSuspended)).map(item => {
        const { entity, r, height, yaw, foundation } = item
        const { x, y, z } = position(item)
        return {
          id: entity.id, shape: entity.kind === 'ball' ? 'ball' : undefined,
          ...(item.shape === 'box' ? { halfX: item.halfX, halfZ: item.halfZ, yaw } : npcPoses.has(entity.id)?{yaw:npcPoses.get(entity.id).yaw??yaw}:{}),
          walkable: item.shape === 'box', x, z, r,
          bottom: foundation ? y - foundation.height : y, top: y + height,
        }
      }).concat(staticParts)
    },
    push(id, x, z) {
      live()
      applyImpulse(bodies.get(id),x*.45,z*.45)
    },
    // Read current native body positions; authored transforms are unchanged.
    interactionTargets(source, range = Infinity) {
      live()
      const targets = []
      for (const item of bodies.values()) {
        if (!item.dynamic || !item.entity.solid || !active(item)) continue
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
      return item&&active(item)?position(item):null
    },
    interactionSocket(id,source) {
      live()
      const item=bodies.get(id)
      if(!item||!item.entity.solid||!active(item))return null
      const at=position(item)
      if(source&&!item.dynamic)return interactionSurface(source,{...at,bottom:at.y,top:at.y+item.height,
        r:item.r,...(item.shape==='box'?{halfX:item.halfX,halfZ:item.halfZ,yaw:item.yaw}:{})})
      return {...at,y:at.y+item.height/2}
    },
    openOperationSession() {
      live()
      const activated=new Set()
      let closed=false
      const canActivate=id=>{
        live()
        const item=bodies.get(id)
        return !closed&&!!item&&!item.dynamic&&active(item)&&
          canActivateCheckpoint(item.entity,operationAssets)&&!activated.has(id)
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
      return !!bodies.get(id)?.dynamic && active(bodies.get(id)) && physics.supported(id)
    },
    contextualPush(id, source) {
      live()
      const item = bodies.get(id)
      if (!item?.dynamic || !active(item) || !physics.supported(id) || !source ||
          ![source.x, source.z].every(Number.isFinite)) return false
      const at = position(item), dx = at.x - source.x, dz = at.z - source.z
      const length = Math.hypot(dx, dz)
      return length > 1e-6 && applyImpulse(item,dx/length*3,dz/length*3)
    },
    get stats() { return { hits, contacts, lastHit } },
    impulse(id, x = 6, z = 0) {
      live();requireRiver()
      if(voxel)throw Error('Prévia volumétrica apenas para autoria; simulação ainda indisponível.')
      if (!physics.supported(id)) throw Error('Selecione um corpo dinâmico com colisão apoiado.')
      if(!applyImpulse(bodies.get(id),x,z))throw Error('Corpo sem terreno residente para o impulso.')
    },
    fire(start, direction, speed, acceleration, onHit) {
      live();requireRiver()
      if(voxel)throw Error('Prévia volumétrica apenas para autoria; simulação ainda indisponível.')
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
      if(onHit)delivery.set(shot,{onHit,start:{...start}})
      shots.push(shot)
    },
    get rigidFluidEnabled(){return fluidEnabled},
    get rigidFluidReceipt(){return physics.rigidFluidReceipt},
    step(dt,fluidClock) {
      live();requireRiver()
      if(voxel&&!voxelPlaying)throw Error('Prévia volumétrica apenas para autoria; inicie a exploração nativa.')
      if (!Number.isFinite(dt) || dt < 0) throw new RangeError('Passo de simulação inválido.')
      // A fluid-enabled host supplies the actual weather clock for each
      // native fixed step, including catch-up. Never interpolate a single
      // wave sample across an accumulator or consume time on invalid input.
      if(fluidEnabled){
        const target=fluidTime+rigidStep
        if(dt!==rigidStep||!fluidClock||!Number.isFinite(fluidClock.time)||!Number.isFinite(fluidClock.swell)||fluidClock.swell<0||
          fluidClock.time<=fluidTime||Math.abs(fluidClock.time-target)>Math.max(1e-9,Math.abs(target)*Number.EPSILON*8))
          throw RangeError('Flutuação experimental exige relógio físico fixo de 60 Hz.')
        advance(fluidClock);return
      }
      // Fixed 60 Hz for body, contact and projectile state. At most eight
      // catch-up steps; longer wall-clock stalls discard excess deliberately.
      accumulator = Math.min(accumulator + dt, rigidStep * 8)
      const count = Math.floor((accumulator + 1e-10) / rigidStep)
      accumulator = Math.max(0, accumulator - count * rigidStep)
      for (let i = 0; i < count; i++) advance()
    },
    dispose() {
      if(disposed||disposing)return
      // Revoke host authority before the first destructive native callback.
      // Independent residence retirement may succeed for some peers while
      // retaining one refused lease; only explicit teardown may retry it.
      closing=true;disposing=true;accumulator=0;voxelPlaying=false
      try{
        residence?.dispose()
        // A native world destructor is not a replayable transaction. Mark
        // final before calling it so nested teardown cannot free twice.
        disposed=true
        try{physics.dispose()}finally{
          bodies.clear();npcPoses.clear();terrainResidence=terrainFocus=undefined;riverActive=false
          shots.length=impacts.length=audioFacts.length=0
        }
      }finally{disposing=false}
    },
  }
}
