import {saveVisit,resumeVisit} from './campaign-player-state.js'
import {openField} from './open-field.js'
import {OpenWorld} from './open-world.js'
import {production} from './adventure-content.js'
import {initialLithologicExposureRecipe} from '@travessia/engine/geology-surface'
import {createCampaignMossEvolution,mossCell} from './campaign-moss-evolution.js'
import {prepareCampaignWoodContact,campaignWoodContactPass} from './campaign-wood-contact.js'
import {campaignHeightfieldVisit} from './campaign-heightfield-visit.js'
import {createCampaignForestVisit} from './campaign-forest-visit.js'
import {campaignMaterialState,campaignMaterialRegion,campaignEnvironmentInitialWet,campaignEnvironmentSnapshot} from './campaign-material-state.js'
import {rockVegetationContact,rockVegetationContactOverhang} from './open-stone.js'
import { acceptedImpactEvent } from '@travessia/engine/camera-effects'
import { gameSpec } from '../game.js'
import {gameRiverLoop,resolveGameRiverLoop} from './river-loop.js'
import { beginSwordLunge,swordFrame,swordVariant } from './sword-lunge.js'
import { divinaInteractions } from './world-interactions.js'
import { createCombat } from './combat.js'
import { updateStormHazard, resetStormHazard, saveStormHazard } from './storm-hazard.js'
import { npcBrain,npcKey,senseNpc,npcIntent } from './npc-memory.js'
import {bindCampaignPatrol,stepCampaignPatrol} from './campaign-patrol.js'
import {attachCreature,creatureIntent,createCreaturePoison} from './creatures.js'
import { playerImpact, woundStrength, playerBlood, playerHitProfile, isDamageImpact, hitAim } from './player-impact.js'
import { changeHealth, worldInputDirection, createCameraImpact } from '@travessia/engine'
import { bindGuide, stepGuide } from './guide-behavior.js'
import { characterController, prepareCharacters, sweepSolidContact, staticSolidContactCache } from '@travessia/engine/character-controller'
import { projectileRuntime } from '@travessia/engine/projectiles'
import { Guardian, guardians } from './guardioes.js'
import { Duel } from './duelo.js'
import { monitor, checkpointJSON } from '@travessia/engine'
import {
  worldClimate,
  footfallEvents,
  environment,
  nearby,
  awareness,
  observe,
  createPerceptionScheduler,
  steer,
  locomotion,
  spawnCharacter,
  terrainPace,
  Mount,
  PlayerView,
  indexObstacles,
} from '@travessia/engine'
import { tactics, preparePower, releasePower } from './sombras.js'
import { Loadout } from '@travessia/engine'
import { slots, shove, unlockChapters, progression, castGift, releaseRankGift, gifts, pullStep } from './dons.js'
import { Trial } from './provas.js'
import { Mission, Waves } from './missao.js'
import { newSeed } from './relevo.js'
import {
  custom,
  chapterEdit,
  regions,
  names,
  marks,
  layout,
  start,
  stars,
  exit,
  ground,
  dist,
  angle,
  turn,
  clamp,
  blocked,
  treeMovementPadding,
} from './mundo.js'
import { dialogue, memory, style } from './memoria.js'

import {profile} from './adventure-content.js'
// Preserve the original four sites in order. If scenery blocks that row,
// search inland without moving obstacles or altering the campaign seed.
export function crateSpawn(obstacles,field){
  for(const offset of [2,4,6,8,10])for(const x of [3,-3,4,-4]){
    const pos={x,z:start-offset}
    if(offset!==2&&field.bank(pos.x,pos.z)<=.6)continue
    if(!blocked(obstacles,pos,pos,.8))return pos
  }
  return null
}

function actor(kind, x, z, r = 0.39, bodyRecipe) {
  return {
    kind,
    ...spawnCharacter(gameSpec, { x, z, r, yaw: Math.PI, bodyRecipe }),
    cycle: 0,
    hurt: 0,
    swing: 0,
    wind: 0,
    wait: 0,
    stun: 0,
    hp: 100,
    max: 100,
    age: 0,
  }
}
export class Game {
  #interactions
  #saveScope
  #environmentSurface
  constructor(data, dispatch = () => {}, {geologyStudy=false,geologyFormation,physicalBrasa=false,defeatMastery=true,stormHazard=true,dizimoPreview=false,dizimoBodyEnabled=false,motorSession=null,forestOwnership=true,posedWoodContact=true,heightfieldImpact=false,heightfieldMutationAllowed=true,mossEvolutionEnabled=!(typeof __TEST__!=='undefined'&&__TEST__&&new URLSearchParams(globalThis.location?.search).get('mossEvolution')==='0')}={}) {
    if(typeof geologyStudy!=='boolean'||geologyFormation!==undefined&&!geologyStudy)throw TypeError('Invalid geological research admission')
    if(geologyStudy){
      const researchBuild=(typeof __TEST__!=='undefined'&&__TEST__)||(typeof __RESEARCH_PREVIEW__!=='undefined'&&__RESEARCH_PREVIEW__)
      if(!researchBuild||data.chapter!==0||data.genesis!==1||data.free!==false||chapterEdit(0)||data.formed!==undefined||data.weatherFieldCheckpoint!==undefined||data.regionalMaterialState!==undefined||Object.keys(data.levels??{}).length||dizimoPreview||dizimoBodyEnabled||motorSession!==null)
        throw RangeError('Estudo geológico requer uma nova Selva de pesquisa sem save')
      // Keep the established A/B geology study isolated from botanical changes.
      // It has no durable save; both arms use the same legacy forest.
      data.oakProfileVersion=0
      this.geologyStudy=true
      this.geologyFormation=geologyFormation===undefined?undefined:initialLithologicExposureRecipe(geologyFormation)
    }
    if(motorSession!==null){if(dizimoBodyEnabled!==true)throw Error('Sessão neural exige corpo experimental');this.motorSession=motorSession}
    this.dizimoPreview=dizimoPreview===true
    this.dizimoBodyEnabled=this.dizimoPreview||dizimoBodyEnabled===true
    this.forestOwnership=forestOwnership===true&&!this.dizimoBodyEnabled&&!data.openWorld
    this.mossEvolutionEnabled=mossEvolutionEnabled===true
    this.heightfieldMutationAllowed=heightfieldMutationAllowed===true&&!geologyStudy
    this.heightfieldImpactRequested=this.heightfieldMutationAllowed&&heightfieldImpact===true
    this.heightfieldVisit=null
    this.forestVisit=null
    this.posedWoodContact=posedWoodContact===true
    this.physicalBrasa = physicalBrasa === true&&!geologyStudy
    this.stormHazardEnabled=stormHazard===true
    this.defeatMastery=defeatMastery===true
    this.data = data
    this.send = dispatch
    this.audioSequence = 0
    this.time = 0
    this.weatherEpoch=Number.isFinite(data.weatherFieldTime)&&data.weatherFieldTime>=0?data.weatherFieldTime:0
    this.load(data.chapter)
  }
  // Resolve from the current visit, including seamless chapter adoption
  // (which intentionally preserves this Game instead of calling load()).
  get stormHazardProfile() {
    return this.stormHazardEnabled && !chapterEdit(this.i)
      ? gameSpec.environmentalHazards[gameSpec.variants[this.i]?.biome] ?? null : null
  }
  // Finalize only after the authored map's topology is ready. The same
  // visit survives presentation rebuilds; it is not a native-motion lease.
  disposeForestVisit(){
    this.mossHabitat=null
    const visit=this.forestVisit
    if(!visit)return
    this.forestVisit=null
    if(this.vegetationResponse===visit.reaction)this.vegetationResponse=null
    visit.dispose()
  }
  // The Jardim uses the same ecological scheduler but keeps its existing
  // physical/render vegetation authority. Never create a second forest physics.
  prepareMossHabitat(){
    if(this.i!==5||!this.mossEvolutionEnabled||this.data.free||chapterEdit(this.i)||this.voxelMode||!this.materialRegion){this.mossHabitat=null;return null}
    const trees=this.scenery.filter(source=>source.kind==='tree'||source.kind==='cypress').map(source=>({source}))
    const roster=[...new Set(trees.map(({source})=>mossCell(source.x,source.z)).filter(k=>k>=0))].sort((a,b)=>a-b).join(',')
    if(this.mossHabitat?.roster===roster)return this.mossHabitat
    // A normal outgoing mouth is finalized before publication. An already
    // published field must not silently switch ownership under its shader.
    if(this.mossHabitat)throw Error('Cannot reauthor resident Jardim ecology')
    return this.mossHabitat=createCampaignMossEvolution(this,{trees},{enabled:true})
  }
  prepareForestVisit(){
    if(this.connection?.active)return this.forestVisit
    if(this.i===5){this.prepareMossHabitat();return null}
    const eligible=this.forestOwnership&&this.i===0&&!this.data.free&&!chapterEdit(this.i)&&!this.voxelMode&&Number.isInteger(this.seed)&&this.seed>=0&&this.seed<=0xffffffff
    if(!eligible){this.disposeForestVisit();return null}
    const old=this.forestVisit
    if(old?.matches(this))return old
    if(old){
      if(old.reaction.state.tick!==0)throw Error('Cannot reauthor active forest visit')
      this.disposeForestVisit()
    }
    // An externally supplied legacy/test receiver is not silently replaced.
    if(this.vegetationResponse)return null
    const visit=createCampaignForestVisit(this)
    this.forestVisit=visit;this.vegetationResponse=visit.reaction;if(this.posedWoodContact)prepareCampaignWoodContact(visit);return visit
  }
  prepareHeightfieldVisit(base){return this.heightfieldVisit=campaignHeightfieldVisit(this,base)}
  async prepareMotion() {
    await prepareCharacters()
    this.disposeMotion()
    this.createMotion()
  }
  createMotion({preparedTerrain=null}={}) {
    this.character = characterController(gameSpec, this.field, { resolution: gameSpec.rules.collisionResolution,preparedTerrain, ...(this.voxelMode||this.open?{streamedTerrain:true,terrainOcclusion:true}:{}) })
    this.open?.refresh()
    this.syncMotion()
  }
  disposeMotion() {
    this.dizimoPilot?.dispose()
    this.voxelPreview?.dispose();this.voxelPreview=null
    this.character?.dispose()
    this.projectileContactCache?.dispose();this.projectileContactCache=null;this.projectileContactObstacles=undefined
    this.character = this.motionSolids = undefined
  }
  motionSolid(o) {
    if(o.kind==='building')return {...o.native,id:o}
    const bottom=this.voxelSelva?o.y:this.field.height(o.x,o.z)
    return {id:o,x:o.x,z:o.z,r:o.r,bottom,top:bottom+(o.stepHeight||o.h||1.2)}
  }
  projectileSolid(o) {
    return o.kind==='rock'&&!this.voxelSelva ? rockVegetationContact(o)??this.motionSolid(o):this.motionSolid(o)
  }
  syncMotion() {
    if(this.materialPlayground&&this.voxelPreview?.syncMotion){this.voxelPreview.syncMotion();return}
    if (this.motionSolids === this.obstacles) return
    const solids=this.open?this.obstacles.filter(o=>o.kind!=='building').concat(this.open.blocks):this.obstacles
    this.character.sync(solids.map(o=>({...this.motionSolid(o),movementPadding:treeMovementPadding(o)})))
    this.motionSolids = this.obstacles
  }
  // The material/mark receiver owns regional-local coordinates even while
  // the pilgrim's collision field is a streaming bridge proxy. Rebind the
  // actual authored field and living physical clock without recreating
  // the environment (objects, marks, moisture port and elapsed time).
  bindEnvironmentSurface(field=this.field,owner=this){
    this.#environmentSurface.field=field
    this.#environmentSurface.owner=owner
  }
  adoptEnvironmentFrom(next){
    this.environment=next.environment
    this.#environmentSurface=next.#environmentSurface
    this.bindEnvironmentSurface(next.field)
  }
  load(i) {
    if(this.geologyStudy&&i!==0)throw RangeError('Estudo geológico restrito à Selva')
    if(this.i===5&&this.mossHabitat)this.saveMossEvolution()
    this.heightfieldVisit=null
    resetStormHazard(this)
    this.#interactions?.dispose()
    this.#interactions = undefined
    this.disposeForestVisit()
    this.disposeMotion()
    this.vegetationResponse=null
    this.connection=null
    this.connectionMouth=null
    this.pendingStrike=null
    this.defeatResolution=null
    this.rankReleases=new Map()
    this.rankEntries=new Set()
    this.rankEntry=null
    this.rankPulseVisuals=new Map()
    this.playerImpacts=[]
    this.hitFocus=createCameraImpact(playerHitProfile)
    this.playerWound=0
    this.effects = createCombat(this, gameSpec.combat)
    this.creaturePoison=createCreaturePoison(this)
    this.npcScheduler=createPerceptionScheduler({budget:64})
    const s = this.data
    this.open=null
    this.i = s.chapter = i
    s.stars ??= []
    s.seeds ??= {}
    const edit = chapterEdit(i)
    if (edit) s.seeds[i] = edit.terrain.seed
    s.seeds[i] ??= newSeed()
    const maxHealth = (s.blessing === 2 ? 135 : 100) + s.stars.length * 4 + (s.journey?.seals.length??0)*6
    this.region = edit
      ? {
          ...regions[i],
          name: edit.title,
          boss: custom && i === 0 ? null : regions[i].boss,
          ordered: !!edit.mission.ordered,
          objective: custom && i === 0 ? 'Acenda os faróis' : regions[i].objective,
        }
      : regions[i]
    const level = (this.level = s.levels[i] ??= { taken: [], dead: [], heard: false })
    const map = layout(i, s.seeds[i],s.genesis,s.genesisAge,s.genesisWindSeed,this.geologyFormation,s.oakProfileVersion??0)
    Object.assign(this, map)
    if(s.openWorld){
      this.field=openField(map.field,this.seed,i)
    }
    this.riverLoop=s.openWorld?null:gameRiverLoop(this)
    this.canSee = (a, b) => !blocked(this.obstacles, a, b)
    this.obstructed = (a, b, r) => blocked(this.obstacles, a, b, r)
    this.view = new PlayerView()
    this.mount = null
    if (i === 1) {
      this.obstacles = this.obstacles.map((o) => (o.kind === 'boat' ? { ...o } : o))
      this.mount = new Mount(this.obstacles.find((o) => o.kind === 'boat'))
      indexObstacles(this.obstacles)
    }
    // Campaign maps share one deterministic meteorological continuum. The
    // normal map uses 32×32 samples over an 806m continuum, aligned on the bridge's 260m stride.
    const regional=!edit&&!s.free&&this.field.genesis
    const weatherSpec=regional?{...this.field.spec,climatology:this.field.climatology.recipe}:this.field.spec
    const savedWeather=!edit&&!s.free&&!this.climate&&s.weatherFieldCheckpoint?.chapter===i&&s.weatherFieldCheckpoint?.seed===s.seeds[0]?s.weatherFieldCheckpoint.value:null
    this.climate = s.openWorld?worldClimate({...weatherSpec,hour:9}):worldClimate(weatherSpec, !edit&&!s.free ? {
      spatial:{terrainHistory:regional||undefined,seed:s.seeds[0]??s.seeds[i],originZ:-260*i,cell:26,frontProfile:"air-mass-v2",sky:true,phaseTime:this.weatherEpoch+this.time,x:0,z:start,
        checkpoint:savedWeather},
    } : {})
    this.climate.fieldChapter=i
    if(s.openWorld)this.climate.update(s.journey?.time??0)
    if (edit) this.climate.set(edit.terrain.weather)
    else if(production&&this.region.weather!=='auto'){
      // Authored weather initializes a visit, not a manual G transition
      // already admitted by the native spatial clock. Partial fallback or
      // foreign/invalid time must not qualify as a restored observation.
      const fieldTime=s.weatherFieldTime,baseTime=savedWeather?.base?.time
      let restored=false
      if(savedWeather&&Number.isFinite(fieldTime)&&fieldTime>=0&&fieldTime<=1e9&&
         this.climate.fieldTime===fieldTime&&Number.isFinite(baseTime)&&baseTime>=0&&baseTime<=fieldTime+1e-7){
        try{restored=checkpointJSON(this.climate.checkpoint())===checkpointJSON(savedWeather)}catch{}
      }
      if(!restored)this.climate.set(this.region.weather)
    }
    const regionalSurface=this.#environmentSurface={field:this.field,owner:this}
    const savedProps=level.propSeed===this.seed?level.props:null
    this.environment = environment({
      saved: savedProps,
      initialWet: campaignEnvironmentInitialWet(this,savedProps),
      surface: ({ x, z }) => {
        const {field:f,owner}=regionalSurface
        if (f.bridge(x, z)) return 'stone'
        if (i === 3) return 'ice'
        if (f.submerged({ x, z }, owner.time, owner.climate.state.swell) > 0.02) return 'water'
        return f.surfaceMaterialAt?.(x,z)??([0, 4, 5].includes(i) ? 'soil' : 'stone')
      },
    })
    const spawn = crateSpawn(this.obstacles,this.field)
    this.crate = spawn
      ? Object.assign(this.environment.register('crate', spawn), { r: 0.64, kind: 'crate' })
      : null
    if (this.crate?.strength) {
      this.obstacles = [...this.obstacles, this.crate]
      indexObstacles(this.obstacles)
    }
    if(this.climate.state.spatial){
      if(this.materialState===undefined)this.materialState=campaignMaterialState(s)
      this.materialRegion=this.materialState?campaignMaterialRegion(this,this.materialState):null
      if(this.materialRegion){this.materialState.activate([this.materialRegion]);this.materialState.visit()}
    }else this.materialRegion=null
    this.footfall = footfallEvents()
    this.footMaterial=null
    this.cameraSupport=null
    this.arrival = this.time
    this.star.taken = s.stars.includes(i)
    this.items.forEach((it) => (it.taken = level.taken.includes(it.id)))
    this.p = Object.assign(actor('player', 0, start, gameSpec.character.radius, s.bodyRecipe), {
      id: -1,
      face: gameSpec.assets[gameSpec.character.outfit].face,
      fall: 1.12,
      yaw: 0,
      pitch: -0.04,
      stepHeight: gameSpec.character.maxStep,
      support: 0,
      vx: 0,
      vz: 0,

      hp: maxHealth,
      max: maxHealth,
      mana: 100,
      energy: 100,
      shield: false,
      guard: 0,
      dash: 0,
      dashCD: 0,
      iceCD: 0,
      healCD: 0,
      cast: 0,
      combo: 0,
      swordAction:null,swordFrame:null,
      hit: 0,
    })
    this.p.items.equip('r', { use: (game) => game.swingSword() })
    this.guide = Object.assign(actor('friend', this.region.guideAt?.x??-1.45, this.region.guideAt?.z??start - 3.2), {
      face: this.region.guide,
      heal: 4,
    })
    this.friends = [this.guide]
    bindGuide(this)
    if (this.stranger) {
      const [face, x, z] = this.stranger
      this.friends.push({ ...actor('friend', x, z), face, still: true })
    }
    const { book, order } = progression(s, edit,this.defeatMastery)
    this.book = book
    this.loadout = new Loadout(slots, (id) => id === 'sword' || !!book.rank(id))
    this.p.equipped = this.loadout.active
    this.p.equippedRank = 1
    this.p.equippedSublevel=1
    this.p.charge = 0
    this.links = []
    this.order = order
    this.mission = new Mission(this)
    this.trial = s.free || edit ? null : new Trial(this)
    if(s.openWorld){
      this.open=new OpenWorld(this,actor,id=>this.#equip(id))
      if(this.trial?.memory)this.trial.follow()
      this.open.refresh()
    }
    this.mobs = s.free
      ? this.spawns
          .map(([type, x, z], id) => this.enemy(type, x, z, id))
          .filter((m) => !level.dead.includes(m.id))
      : []
    if(s.free)for(const a of this.mobs)bindCampaignPatrol(this,a)
    this.waves = s.free ? null : new Waves(this)
    this.shots = []
    this.projectileMotion=projectileRuntime(gameSpec.projectiles,{event:e=>this.onProjectileEvent?.(e)})
    this.warnings = []
    this.mode = s.free||s.openWorld ? 'play' : 'intro'
    this.quiet = 0
    this.entered = 0
    if(production&&!s.openWorld)resumeVisit(this,id=>this.#equip(id))
    this.send('level', i)
  }
  enemy(type, x, z, id) {
    const [life, speed, damage] = guardians[type]?.stats ?? profile[type],
      boss = life > 200
    const enemy=attachCreature(this,{
      ...actor(type, x, z, boss ? 0.85 : 0.43),
      id,
      baseX: x,
      tint: tactics[this.i].tint,
      nextPower: this.time + 1 + (id % 4) * 0.28,
      baseZ: z,
      boss,
      speed,
      damage,
      hp: life,
      max: life,
      ranged: type === 'arauto',
      beast: ['onça', 'leão', 'loba'].includes(type),
      awake: false,
      senses: awareness({
        range: this.region.perception?.[type]?.range??(boss ? 18 : 12),
        halfAngle: boss ? Math.PI : 1.68,
        memory: this.region.perception?.[type]?.memory??(boss ? 8 : 4),
      }),
      travel: null,
      firing: false,
      fall: 0,
      phase: 1,
      duel: boss ? (guardians[type] ? new Guardian(type) : new Duel(type)) : null,
      armor: type === 'Eco' ? style(this.data) : null,
      repeats: 0,
      wait: 1 + (id % 5) * 0.35,
    })
    Object.defineProperty(enemy,'brain',{value:npcBrain(type),writable:true})
    return enemy
  }
  get alive() {
    return this.mobs.filter((m) => m.hp > 0)
  }
  get boss() {
    return this.mobs.find((m) => m.hp > 0 && m.boss)
  }
  get questNPC() {
    return this.friends.find((f) => f.face === this.region.talk)
  }
  get ready() {
    return this.mission.itemsDone && !this.mission.duel
  }
  get target() {
    if(this.open)return this.open.target
    return this.connection?.active ? this.connection.target : this.data.free ? null : this.mission.target
  }
  get goal() {
    if(this.open)return this.open.goal
    return this.connection?.active ? this.connection.goal : this.connectionMouth===-1 && this.mission.finished ? 'Atravesse o arco · '+regions[this.i+1].name : this.data.free ? (this.materialPlayground?'Compare o atrito dos materiais':this.voxelMode?'Explore e modifique o terreno':'Exploração livre') : this.mission.label
  }
  improve(id) {
    if (!this.book.improve(id)) return false
    this.save()
    return true
  }
  learn(token) {
    // Defensive/healing credit is useful only near a real live encounter;
    // no idle preparation, ritual completion or out-of-combat healing farm.
    if(this.book.mastery&&['heal','ward'].includes(token?.id)&&!this.defeatResolution?.deaths.length&&!this.alive.some(m=>dist(this.p,m)<15&&this.canSee(this.p,m)))return false
    const progress=this.book.recordPractice(token,this.time)
    if(!progress)return false
    this.acceptAbilityProgress(progress)
    return true
  }
  acceptAbilityProgress(progress){
    if(!progress)return false
    this.save()
    if(progress.advanced){
      if(this.p.equipped===progress.id)this.p.equippedSublevel=progress.sublevel
      if(!progress.to)this.send('abilitySublevelChanged',progress)
    }
    if(progress.to){
      if(this.p.equipped===progress.id)this.p.equippedRank=progress.to
      this.rankReleases.set(progress.id,progress.to)
      this.send('abilityRankChanged',progress)
    }
    return true
  }
  // One accepted effect can defeat several actors synchronously. Credit only
  // after the paid cast has actually been accepted and its useful result is
  // known, so the most recent actual action wins, not the previous spell.
  withDefeatResolution(resolve,suppressed=false){
    // Resolving a paid effect can complete a mission or defeat an actor
    // before the ability book returns its accepted receipt. Save requests
    // belong to that synchronous action, including its resource debit,
    // cooldown and mastery outcome, not an intermediate effect frame.
    // Keep the same boundary when legacy mastery is off, and for nested
    // resolution/earned effects. Ordinary saves outside it stay immediate.
    const parent=this.#saveScope,scope={requested:false}
    this.#saveScope=scope
    let completed=false
    try{
      const result=this.#resolveDefeats(resolve,suppressed)
      completed=true
      return result
    }finally{
      this.#saveScope=parent
      // An exception does not publish a partially resolved action. Restore
      // the scope before dispatch so a later ordinary retry uses the existing
      // storage recovery/persistence contract and never replays the effect.
      if(completed&&scope.requested){
        if(parent)parent.requested=true
        else this.save()
      }
    }
  }
  #resolveDefeats(resolve,suppressed){
    if(!this.book.mastery)return resolve()
    const previous=this.defeatResolution,context={suppressed:suppressed||!!previous?.suppressed,deaths:[]}
    this.defeatResolution=context
    try{
      const result=resolve()
      if(!context.suppressed){
        if(previous)previous.deaths.push(...context.deaths)
        else for(const death of context.deaths)this.acceptAbilityProgress(this.book.recordDefeat(death.actor,this.time,death.key))
      }
      return result
    }finally{this.defeatResolution=previous}
  }
  creditDefeat(actor){
    if(!this.book.mastery||this.defeatResolution?.suppressed)return
    // Fixed free-mode/guardian/bridge actors have already durable identity
    // in the host checkpoint. Farm waves are new object lifetimes instead.
    const key=this.connection?.active?`bridge:${this.i}:${this.seed}:${actor.id}`:
      this.data.free||actor.boss?`region:${this.i}:${this.seed}:${actor.id}`:null
    if(this.defeatResolution)this.defeatResolution.deaths.push({actor,key})
    else this.acceptAbilityProgress(this.book.recordDefeat(actor,this.time,key))
  }
  // Only the earned scene may make its one radial, non-damaging entry
  // displacement. Other actor intentions, timers and physics never tick.
  beginRankEntry(id,rank,phase='lift'){
    if(phase!=='lift'&&phase!=='land')return false
    const key=id+':'+rank+':'+phase
    if(this.mode!=='play'||this.rankReleases.get(id)!==rank||this.rankEntries.has(key))return false
    this.rankEntries.add(key)
    this.finishRankEntry()
    if(!this.character)this.createMotion()
    this.syncMotion()
    const actors=[]
    this.rankPulseVisuals.clear()
    for(const m of this.alive){
      const d=dist(this.p,m)
      if(m.boss||m.shield||m.aegis>this.time||m.wardUntil>this.time||m.boundUntil>this.time||
         m.push||m.pulling>0||m.grounded===false||d<.001||d>=3||!this.canSee(this.p,m))continue
      const f=Math.max(0,Math.min(1,(d-.95)/2.05)),falloff=1-f*f*(3-2*f)
      if(this.effects.apply('rank-pulse',m,this.time,{distance:(phase==='lift'?.65:.45)*falloff},this.p)&&m.push){
        actors.push({m,impulse:m.push});m.push=null
        this.rankPulseVisuals.set(m,{phase,displaced:0})
      }
    }
    this.rankEntry={actors,elapsed:0,phase}
    return true
  }
  advanceRankEntry(elapsed){
    const entry=this.rankEntry
    if(!entry)return false
    const end=Math.min(.32,Math.max(entry.elapsed,elapsed))
    while(entry.elapsed<end-1e-8){
      const dt=Math.min(1/60,end-entry.elapsed)
      for(const a of entry.actors){
        const m=a.m
        if(!a.impulse||m.hp<=0)continue
        const desired={x:m.x,z:m.z,push:a.impulse}
        shove(this,desired,dt);a.impulse=desired.push
        const copy={...m}
        this.character.step(copy,dt,{dx:desired.x-m.x,dz:desired.z-m.z})
        const visual=this.rankPulseVisuals.get(m)
        if(visual)visual.displaced+=Math.hypot(copy.x-m.x,copy.z-m.z)
        // Commit only feet displacement/support, not gravity/AI/action clocks.
        Object.assign(m,{x:copy.x,y:copy.y,z:copy.z,support:copy.support,grounded:copy.grounded})
      }
      entry.elapsed+=dt
    }
    if(end>=.32)this.rankEntry=null
    return true
  }
  finishRankEntry(){this.advanceRankEntry(.32)}
  releaseRank(id,rank){
    if(this.mode!=='play'||this.rankReleases.get(id)!==rank)return false
    // Consume before dispatch, including misses: no duplicated demo cast or
    // progress from free damage, reflected projectiles or later protection.
    this.rankReleases.delete(id)
    this.rankPulseVisuals.clear()
    const result=releaseRankGift(this,id,rank)
    const heavy=!!gifts[id]?.alt
    this.p.rankReleaseVisual={id,rank,heavy,at:this.time,duration:heavy?.64:id==='fire'?.33:.46}
    return result
  }
  discardRankReleases(){this.rankReleases.clear();this.rankEntry=null;this.rankPulseVisuals.clear()}
  tether(target, kind = 'pull', origin = null,presentation) {
    const link = {
      origin: origin ? { x: origin.x, y: this.eye(origin) - 0.3, z: origin.z } : null,
      // Presentation identity only; coordinates/time remain the actual hit.
      targetId: target.id,
      x: target.x,
      z: target.z,
      y: ground(this.field, target.x, target.z) + 1.45,
      until: this.time + 0.36,
      kind,
      ...(presentation?{presentation}:{})
    }
    if (this.links.length >= 8) this.links.shift()
    this.links.push(link)
  }
  // Additive, idempotent consequences use the same ledger and dialogue
  // channel as mission rewards. A new document revision has its own saves.
  cue(when) {
    this.region.cues?.forEach((cue,index)=>{
      if(cue.when!==when)return
      if(cue.after){
        const [chapter,choice]=cue.after.split(':')
        if(this.data.choices[chapter]!==Number(choice))return
      }
      const seen=this.level.cues??=[]
      if(seen.includes(index))return
      seen.push(index)
      if(cue.reward)this.book.reward('cue-'+this.i+'-'+index,cue.reward)
      this.say(cue.line.replaceAll('{n}',()=>this.data.name),this.guide.face,true)
    })
  }
  progress() {
    this.mission.refresh()
    this.waves?.progress(this)
    if(this.open&&this.mission.finished){
      this.level.storyComplete=true
      if(!this.data.journey.epilogue&&regions.every((_,i)=>this.data.levels[i]?.storyComplete)){
        this.data.journey.epilogue=true
        this.send('toast','Seu nome voltou · Leia o desfecho no atlas com M')
      }
    }
    this.save()
  }
  nearest(arr, a = this.p) {
    return arr.reduce((b, m) => (!b || dist(m, a) < dist(b, a) ? m : b), null)
  }
  say(line, face = this.guide.face, force = false) {
    if (!force && this.quiet > 0) return
    this.quiet = force ? 5.4 : 7
    this.send('say', { line, face })
  }
  fx(sound, scale = 1, rate = 1, at = this.p, material, contact) {
    // Contact presentation shares the same target with particles; the
    // semantic audio cue copies the original world position below.
    at=contact?.target??at
    // Accepted simulation feedback, never playback or render cadence. Copy
    // coordinates now: moving actors and bridge rebases cannot mutate it.
    const emitter=at===this.p||sound==='step'?'player':at.id!=null?`actor:${at.id}`:at.kind==='friend'?`friend:${at.face}`:at.from?.id!=null?`actor:${at.from.id}`:'world'
    this.send('sound',Object.freeze({id:`game:${++this.audioSequence}`,emitter,cue:sound,at:this.time,
      gain:scale,rate,position:Object.freeze({x:at.x,y:ground(this.field,at.x,at.z)+(at===this.p&&sound!=='step'?1.5:.25),z:at.z}),
      ...(material?{material}:{})}))
  }
  sparks(at, kind = 'fire', n = 13, contact,presentation,receipt) {
    this.send('sparks', { at, kind, n, ...(contact ? {contact} : {}),...(presentation?{presentation}:{}),...(receipt?{receipt}:{}) })
  }
  storeProps() {
    this.level.props = campaignEnvironmentSnapshot(this)
    this.level.propSeed = this.seed
  }
  changeCrate(type, at) {
    const o = this.crate
    if (!o?.strength) return
    if (!this.environment.react({ type, object: o, at })) return
    this.fx(type === 'ignite' ? 'burst' : 'clash', 0.54, 0.73, o, 'wood')
    if (!o.strength) this.breakCrate()
    else {
      if (type === 'push') { indexObstacles(this.obstacles); this.motionSolids=undefined }
      this.storeProps()
    }
  }
  breakCrate() {
    const o = this.crate
    this.obstacles = this.obstacles.filter((a) => a !== o)
    indexObstacles(this.obstacles)
    this.sparks({ ...o, y: ground(this.field, o.x, o.z) + 0.4 }, 'fire', 14)
    this.storeProps()
  }
  stepMossEvolution(dt){
    const evolution=this.forestVisit?.mossEvolution??this.mossHabitat
    if(dt!==1/60||!evolution)return
    const now=Math.round((this.weatherEpoch+this.time)*60)
    if(this.connection?.active)evolution.pause(now)
    else evolution.step(now)
  }
  saveMossEvolution(){
    const evolution=this.forestVisit?.mossEvolution??this.mossHabitat
    if(!evolution)return
    const now=Math.round((this.weatherEpoch+this.time)*60)
    if(this.connection?.active)evolution.pause(now)
    if(this.i===0)this.data.mossEvolution=evolution.checkpoint(now)
    else if(this.i===5)this.level.mossEvolution=evolution.checkpoint(now)
  }
  save() {
    if(this.geologyStudy||this.voxelMode||this.dizimoBodyEnabled)return
    if(this.#saveScope){this.#saveScope.requested=true;return}
    if(this.climate.state.spatial){
      if(this.materialRegion&&this.materialState)this.data.regionalMaterialState=this.materialState.checkpoint()
      this.data.weatherFieldTime=this.weatherEpoch+this.time
      this.data.weatherFieldCheckpoint={chapter:this.i,seed:this.data.seeds[0],value:this.climate.checkpoint?.()}
    }
    this.saveMossEvolution()
    saveStormHazard(this)
    this.connection?.recordCheckpoint()
    this.open?.save()
    if(production&&!this.open)saveVisit(this)
    this.storeProps()
    this.send('save', this.data)
  }
  #interactionHost() {
    // Also resets on seamless adoption, where Game.load is not called.
    if (this.#interactions?.visit !== this.level) {
      this.#interactions?.dispose()
      this.#interactions = divinaInteractions(this, it => this.#commitInteraction(it))
    }
    return this.#interactions
  }
  interact(aimed = false) { return this.voxelMode?null:this.#interactionHost().prompt(aimed) }
  interactionPrompt(o) {
    if(this.open&&(o.material||['pass','altar'].includes(o.kind)||o.witch))return {o,text:this.open.prompt(o)}
    const t = this.target
    if (this.mount?.rider) return { o, text: 'Desembarcar' }
    if (o.kind === 'device') return { o, text: this.boss.duel.frost ? 'Fechar o grilhão' : 'Inverter espelho' }
    if (o.kind === 'boat') return { o, text: 'Pilotar barca · W / S' }
    if (o.kind === 'crate') return { o, text: 'Empurrar caixa · 1 · espada ou 2 · Brasa' }
    if (o === exit)
      return {
        o,
        text: this.data.free ? 'Abrir atlas' : t === exit ? this.connectionMouth===-1 ? 'Atravesse o arco a pé' : this.region.exit : 'Passagem fechada',
        ritual: this.connectionMouth===-1 && !this.data.free,
      }
    if (o === this.star) return { o, text: 'Resgatar estrela · ' + stars[this.i][2] }
    if (o.kind === 'friend') return { o, text: 'Falar com ' + names[o.face] }
    if (this.trial && o.kind === 'item')
      return { o, text: this.trial.prompt || this.goal, ritual: true }
    return {
      o,
      text:
        this.i === 4
          ? 'Purificar · ' + marks[o.id]
          : this.i === 5
            ? 'Beber · ' + ['Lete', 'Eunoé'][o.id]
            : this.region.action,
    }
  }
  use(expected) {
    if(expected&&this.mode!=='play')return false
    const committed=this.#interactionHost().use(expected)
    // The selector owns the interaction until step() drains its receipt.
    // Only then may load() dispose this visit and its physics world.
    if(committed&&this.open?.destination!=null){
      this.load(this.open.destination)
      this.save()
    }
    return committed
  }
  #commitInteraction(it) {
    if(this.open&&(it.o.material||['pass','altar'].includes(it.o.kind)||it.o.witch))return this.open.use(it.o)
    if (it.o.kind === 'device') {
      const b = this.boss
      b.duel.use(this, b, it.o)
      return it.o.used === true
    }
    if (it.o.kind === 'crate') {
      const a = angle(this.p, it.o)
      const at = { x: it.o.x + Math.sin(a) * 1.2, z: it.o.z - Math.cos(a) * 1.2 }
      if (
        Math.abs(at.x) < 54 &&
        Math.abs(at.z) < 54 &&
        !blocked(
          this.obstacles.filter((o) => o !== it.o),
          it.o,
          at,
          it.o.r,
        ) &&
        this.field.bank(at.x, at.z) > 0.6
      ) {
        this.changeCrate('push', at)
        return it.o.x === at.x && it.o.z === at.z
      }
      return false
    }
    if (it.o.kind === 'boat') {
      const { x, z } = it.o
      if (this.mount.rider) {
        const land = [-1, 1].map((side) => ({ x, z: z + side * 2.7 }))
        if (this.mount.leave(land, this.obstacles)) {
          this.p.deck = 0
          this.p.grounded = undefined
          this.motionSolids = undefined
          this.obstacles.push(it.o)
          indexObstacles(this.obstacles)
          return true
        } else this.send('toast', 'Desembarque bloqueado')
      } else if (this.mount.enter(this.p)) {
        this.obstacles = this.obstacles.filter((o) => o !== it.o)
        indexObstacles(this.obstacles)
        this.p.shield = false
        this.p.guard = 0
        this.p.dash = 0
        this.p.support = 0
        this.p.grounded = false
        this.sail(0, 0)
        return true
      }
      return false
    }
    const { o } = it,
      s = this.data
    if (o === exit) {
      if (s.free) {
        this.send('atlas')
        return true
      }
      if (this.target !== exit) {
        this.send('toast', this.goal)
        return false
      }
      if(this.connectionMouth===-1){this.send('toast','Atravesse o arco a pé');return false}
      this.mode = 'outro'
      this.send('finish')
      return true
    }
    if (o === this.star) {
      o.taken = true
      s.stars.push(this.i)
      if (this.trial) this.book.reward('star-' + this.i)
      this.p.max += 4
      this.p.hp = this.p.max
      this.p.mana = 100
      this.sparks(o, 'ice', 55)
      this.fx('bell')
      this.say(memory(s, 'star'), this.guide.face, true)
      this.cue('star')
      this.send(
        'toast',
        stars[this.i][2] + '  ·  Vida máxima +4' + (this.trial ? ' · +1 memória' : ''),
      )
      this.save()
      return true
    }
    if (o.kind === 'friend') {
      this.mode = 'talk'
      this.send(
        'dialog',
        dialogue(s, o.face, o === this.questNPC && this.ready && !this.level.heard && !s.free),
      )
      return true
    }
    if (this.trial) { this.trial.use(o); return o.taken === true }
    if (!s.free && this.region.ordered && o !== this.target) {
      this.send('toast', this.i === 4 ? 'Siga a próxima marca iluminada' : 'Beba do Lete primeiro')
      return false
    }
    this.collect(o, it.text)
    return true
  }
  collect(o, text = this.region.action) {
    const s = this.data
    o.taken = true
    this.level.taken.push(o.id)
    this.sparks(o, 'holy', 42)
    this.fx('bell')
    this.p.hp = Math.min(this.p.max, this.p.hp + 20)
    if (this.i !== 4 || !this.trial) this.p.mana = 100
    const reward = this.trial && this.book.reward('chapter-' + this.i)
    if (reward) this.send('toast', '+1 memória')
    else if (!this.trial && this.i === 5 && o.id === 1) this.say(memory(s, 'past'), 1, true)
    else if (this.i === 4)
      this.send(
        'toast',
        marks[o.id] + '  ·  ' + (7 - this.level.taken.length) + ' marcas restantes',
      )
    else
      this.send(
        'toast',
        (this.i === 1 && this.trial ? 'Alma a bordo' : text) +
          '  ·  ' +
          this.level.taken.length +
          '/' +
          this.items.length,
      )
    this.cue('item:'+o.id)
    this.progress()
  }
  answer(choice) {
    if (!choice) return
    this.data.choices[this.i] = choice
    if (this.i === 5) {
      this.data.blessing = choice
      if (choice === 2) this.p.max = this.p.hp = 135 + this.data.stars.length * 4 + (this.data.journey?.seals.length??0)*6
    }
    if (this.i === 2 && choice === 2) this.book.reward('wind', 2)
    this.level.heard = true
    this.cue('choice:'+choice)
    this.progress()
  }
  advance() {
    if(this.open)return false
    if(this.geologyStudy){this.mode='play';this.send('toast','Estudo da Selva sem travessia para outro capítulo.');return false}
    if (this.i === 7) {
      this.data.done = true
      this.mode = 'ending'
      this.send('ending')
    } else this.load(this.i + 1)
    this.save()
  }
  equip(id) {
    return this.mode==='play'&&this.#equip(id)
  }
  #equip(id) {
    if(!this.loadout.select(id))return false
    const p = this.p
    p.equippedRank = id==='sword'?1:this.book.rank(id)
    p.equippedSublevel=id==='sword'?1:this.book.sublevel(id)
    if (p.equipped !== id) {
      this.cancelStrike()
      p.rankReleaseVisual=null
      p.equipped = id
      p.shield = false
      p.charge = p.guard = p.swing = p.cast = 0
      p.switchTime = 0.24
    }
    return true
  }
  action(cmd, direction) {
    if (this.mode !== 'play') return
    const p = this.p
    if(this.voxelMode && (cmd==='use'||cmd==='primary')){
      if(!this.voxelPreview?.tool?.spell){this.voxelPreview?.queue(cmd==='use'?'fill':'dig');return}
      if(cmd==='use'||p.equipped!==this.voxelPreview.tool.spell)return
    }
    if (cmd === 'use') {
      this.use()
      if(this.pendingStrike&&(this.mode!=='play'||this.mount?.rider)){this.cancelStrike();p.swing=0}
    }
    if (this.mount?.rider) return
    if (cmd === 'jump' && (p.grounded ?? p.y < 0.01) && p.vy <= 0) {if(p.swordAction){this.cancelStrike();p.swing=0}p.vy = gameSpec.character.jumpSpeed}
    if (cmd === 'dash' && p.dashCD <= 0 && p.energy >= 22) {
      const requested=direction==null?null:worldInputDirection(p.yaw,direction)
      if(direction!=null&&!requested)return
      if(p.swordAction)p.swing=0
      this.cancelStrike()
      p.dash = 0.19
      p.dashCD = this.data.choices[1] === 2 ? 0.58 : 0.79
      p.energy -= 22
      const mag = Math.hypot(p.vx, p.vz)
      p.dx = requested?.x ?? (mag > 0.5 ? p.vx / mag : Math.sin(p.yaw))
      p.dz = requested?.z ?? (mag > 0.5 ? p.vz / mag : -Math.cos(p.yaw))
      this.fx('dash')
      this.sparks(p, 'ice', 8)
    }
    if (cmd === 'primary' && !p.charge) {
      if (p.equipped === 'sword') {p.rankReleaseVisual=null;p.items.use('r', this)}
      else castGift(this, p.equipped)
    }
  }
  cancelStrike(){
    this.pendingStrike?.sweep.cancel()
    this.pendingStrike=null
    if(this.p){this.p.swordAction=null;this.p.swordFrame=null}
  }
  swingSword() {
    const p = this.p
    if (p.wait > 0 || p.shield) return
    this.data.blades++
    p.combo = p.swing > -0.48 ? (p.combo + 1) % 3 : 0
    p.swing = p.swingDuration = gameSpec.strike.duration
    p.wait = p.combo === 2 ? 0.56 : 0.4
    this.cancelStrike()
    const start=this.time,yaw=this.effectiveAim().yaw
    const variant=swordVariant(this.data.blades)
    p.swordAction={start,yaw,variant}
    p.swordFrame=swordFrame(p,start,p.swingDuration)
    this.pendingStrike={
      sweep:beginSwordLunge(this,gameSpec.strike.duration,gameSpec.combat.actions.sword.window,yaw,variant),
      effects:this.effects.begin('sword',this.time,p),
      amount:p.combo===2?55:34,start:this.time,ritualAttempted:false,
    }
    this.fx('slash', 0.7, 1 + p.combo * 0.11)
  }
  swordContact(){
    const pending=this.pendingStrike,p=this.p
    if(!pending)return
    if(this.mode!=='play'||p.equipped!=='sword'||p.hp<=0||this.mount?.rider){
      this.cancelStrike();return
    }
    // The same Rapier character world provides thick native scenery queries.
    if(!this.character)this.createMotion()
    this.syncMotion()
    // A ritual has its own authored alignment/range contract (including
    // standing on the objective). Trigger it once at the start of the
    // cutting window, not by substituting a combat cylinder for the ritual.
    if(!pending.ritualAttempted&&this.time-pending.start+1e-9>=gameSpec.combat.actions.sword.window[0]){
      pending.ritualAttempted=true
      this.trial?.strike()
      this.open?.strike()
    }
    const active=pending.sweep.sample(this.time,(target,time,crate,physical)=>{
      if(crate)this.changeCrate('hit')
      else pending.effects.hit(target,time,{amount:pending.amount},{contactPoint:physical?.point,pointKind:physical?.pointKind})
    })
    if(!active&&this.pendingStrike===pending)this.pendingStrike=null
  }
  effectiveAim() {
    return hitAim(this.hitFocus.sample(),this.p.yaw,this.p.pitch)
  }
  aim(range, cone, vertical = false) {
    const p = this.p,heading=this.effectiveAim()
    return this.nearest(
      this.alive.filter((m) => {
        const d = dist(p, m)
        const pitch = Math.atan2(
          ground(this.field, m.x, m.z) + m.y + (m.boss ? 1.85 : m.beast ? 0.8 : 1.1) - this.eye(p),
          d,
        )
        return (
          d < range &&
          Math.abs(turn(heading.yaw, angle(p, m))) < cone + m.r / d &&
          (!vertical || Math.abs(heading.pitch - pitch) < 0.22 + 1 / d) &&
          !blocked(this.obstacles, p, m)
        )
      }),
    )
  }
  eye(e) {
    return (
      ground(this.field, e.x, e.z) +
      (e.y || 0) +
      (e.support || 0) +
      (e.deck || 0) +
      (e === this.p ? (e.bodyPhysics?.eye??gameSpec.character.eye) : e.boss ? 2.16 : e.beast ? 0.72 : 1.36)
    )
  }
  damage(m, amount, kind, combo, contact, cause) {
    const environmental=cause==='environment'
    if (m.hp <= 0 || (kind==='environment')!==environmental ||
      (environmental && (!this.data.free || m.boss || !this.mobs.includes(m)))) return
    const player = !environmental && kind !== 'guia'
    if (player) {
      if (m.aegis > this.time) {
        if (kind === 'espada' || m.boundUntil > this.time) {
          m.aegis = 0
          this.sparks(m, 'ward', 26)
        } else amount *= 0.35
      }
      const cut = kind === 'espada' && this.effects.combine('cut', m, this.time, { multiplier: this.book.rank('pull') === 3 ? 2 : 1.6 })
      if (cut) {
        combo = 'cut'
        amount *= cut
        this.send('toast', 'Laço + espada · Corte de retorno')
        this.sparks(m, 'pull', 22)
      }
      if (this.data.blessing === 1) amount *= 1.24
      this.p.hit = 0.18
      if (kind === 'espada') this.p.mana = Math.min(100, this.p.mana + 7)
    }
    m.awake = true
    m.alerted = true
    if (m.duel) m.duel.damage(this, m, amount, kind, combo)
    else changeHealth(m, amount)
    m.hurt = 0.18
    this.sparks(m, kind === 'guia' ? 'holy' : 'fire', 10, contact)
    this.fx('clash', player ? 0.68 : 0.23, 0.84 + Math.random() * 0.28, m, undefined, contact)
    if (!m.hp) {
      m.duel?.cancel(this, m)
      m.fall = 1.12
      m.wind = 0
      this.sparks(m, 'fire', 34)
      this.fx('burst', 0.43, 1.37)
      if (player){this.data.kills++;this.creditDefeat(m)}
      else if(!environmental)this.data.assists++
      if(!environmental)this.connection?.onDefeat(m)
      if (this.data.free || m.boss) this.level.dead.push(m.id)
      if(!environmental){
        this.p.energy = 100
        this.effects.apply('restore', this.p, this.time, { amount: 9 }, m)
      }
      if (m.boss && !this.data.free) {
        this.cue('victory')
        this.progress()
        return
      }
      if (!this.alive.length) {
        this.warnings = []
        this.shots = this.shots.filter((sh) => sh.kind !== 'enemy')
        if (!environmental && !this.data.free) {
          if (player && this.data.kills % 5 === 0) this.say(memory(this.data, 'count'))
        } else if (!environmental && (this.i === 0 || this.i === 3))
          this.say(memory(this.data, 'count'), this.guide.face, true)
        else if (!environmental && (this.guide.face === 0 || this.guide.face === 1))
          this.say(this.guide.face ? 'b10' : 'v15')
      } else if (player && this.data.kills % 4 === 0) this.say(memory(this.data, 'count'))
      this.save()
    }
  }
  presentImpact(type, amount, origin, travel, point) {
    const p=this.p
    const impact = acceptedImpactEvent(playerImpact(type,amount,p,origin,travel),{
      type,pose:{x:p.x,y:this.eye(p),z:p.z,yaw:p.yaw,pitch:p.pitch,kind:'eye'},point})
    if (impact) {
      // Only damage already accepted by hurt() disturbs effective aim.
      // Guards/parries remain the established cosmetic feedback.
      if(isDamageImpact(type))this.hitFocus.impulse(impact.direction,impact.strength)
      this.queueCameraImpulse(impact)
    }
  }
  queueCameraImpulse(impact) {
    // Bounded observable presentation events; hitFocus is the separate
    // deterministic, transient gameplay aiming condition (never saved).
    if (this.playerImpacts.length === 32) this.playerImpacts.shift()
    this.playerImpacts.push(impact)
  }
  hurt(source, amount, area = false, origin = source, contact = null) {
    const p = this.p
    if(this.open?.sheltered&&!source?.boss)return false
    if (p.dash > 0 || p.hurt > 0.16 || this.mode !== 'play') return
    const warded = area && p.wardUntil > this.time && amount > 0
    if (warded) amount *= 0.2
    if (!area && p.shield && Math.abs(turn(this.effectiveAim().yaw, angle(p, origin))) < 1.48) {
      this.fx('clash')
      if (source?.hp > 0 && !(source.frozenUntil > this.time)) {
        const seconds = source.boss ? 0.65 : p.guard < 0.33 ? 2.2 : 1.05
        this.effects.apply('guard', source, this.time, { freeze: seconds, stun: seconds }, p)
        this.sparks(source, 'ice', 26)
      }
      if (p.guard < 0.33) {
        this.effects.apply('parry', source, this.time, { stun: source.boss ? 0.65 : 1.7 }, p)
        this.data.parries++
        if (this.data.choices[1] === 1) this.effects.apply('restore', p, this.time, { amount: 8 }, p)
        p.energy = 100
        p.mana = 100
        this.say(this.guide.face === 1 ? 'b9' : 'v12')
        this.send('toast', 'Aparo perfeito')
        this.presentImpact('parry', amount, origin, contact?.travel,contact?.point)
        return true
      }
      p.energy = Math.max(0, p.energy - 19)
      this.presentImpact('guard', amount, origin, contact?.travel,contact?.point)
      return false
    } else this.fx('hurt')
    if(p.swordAction){this.cancelStrike();p.swing=0}
    const before = p.hp
    changeHealth(p, amount * this.data.difficulty)
    if(p.hp<before)contact?.onAcceptedDamage?.()
    this.playerWound=woundStrength(before-p.hp)
    this.presentImpact(area ? 'area' : contact?.travel ? 'projectile' : 'melee',
      before - p.hp, contact?.origin ?? origin, contact?.travel,contact?.point)
    const blood=playerBlood(before-p.hp,p,this.eye(p),origin,contact)
    if(blood)this.send('sparks',blood)
    if(warded && contact?.cause!=='environment')this.learn(p.wardPractice)
    p.hurt = 0.4
    this.resolvePlayerDeath()
  }
  periodicPlayerDamage(amount,source) {
    if(this.mode!=='play'||this.p.hp<=0)return
    // Quiet simulation ticks: no additional camera impulses, blood, strike
    // cancellation or invulnerability reset. They share the health/death path.
    changeHealth(this.p,amount*this.data.difficulty)
    this.resolvePlayerDeath()
  }
  resolvePlayerDeath() {
    const p=this.p
    if (!p.hp && !this.data.free && this.data.choices[2] === 1 && !this.data.lastPage) {
      this.data.lastPage = true
      p.hp = 35
      this.sparks(p, 'holy', 50)
      this.say('Faltava uma palavra no meu livro. Era o seu nome. Levante-se.', 3, true)
      this.save()
    } else if (!p.hp) {
      this.mode = 'dead'
      this.creaturePoison?.clear(p)
      this.data.deaths++
      this.save()
      this.send('dead')
    }
  }
  shoot(from, to, kind, damage, offset = 0, emission=null,limits) {
    const heading=from===this.p?this.effectiveAim():from,origin=emission??from
    const profile=kind==='enemy'?'hostile':'friendly',policy=gameSpec.projectiles[profile]
    const a = (to ? angle(origin, to) : heading.yaw) + offset,
      speed = policy.speed[0]
    const y = emission?.y??this.eye(from)-0.1
    const pitch = to ? Math.atan2(this.eye(to) - 0.29 - y, dist(origin, to)) : heading.pitch
    const shot={
      x: origin.x,
      y,
      z: origin.z,
      from,
      kind,
      damage,
      life: policy.lifetime,
      vx: speed * Math.sin(a) * Math.cos(pitch),
      vz: -speed * Math.cos(a) * Math.cos(pitch),
      vy: speed * Math.sin(pitch),
    }
    this.shots.push(this.projectileMotion.launch(profile,shot,from,limits??{maxDistanceM:policy.speed[0]*policy.lifetime}))
  }
  projectiles(dt) {
    const runtime=this.projectileMotion,pass=runtime.beginPass()
    const voxel=this.voxelSelvaFar?this.voxelPreview:null,contacts=[],heightfieldContacts=[]
    const wood=this.shots.length&&this.posedWoodContact?campaignWoodContactPass(this,dt):null
    if(this.shots.length&&(!this.projectileContactCache||this.projectileContactObstacles!==this.obstacles)){
      this.projectileContactCache?.dispose();this.projectileContactCache=staticSolidContactCache()
      this.projectileContactObstacles=this.obstacles
      this.projectileRockMargin=this.obstacles.reduce((margin,o)=>o.kind==='rock'?Math.max(margin,rockVegetationContactOverhang(o.r)):margin,0)
    }
    this.shots = this.shots.filter((b) => this.withDefeatResolution(()=>{
      if (b.life <= 0) return false
      const hostile=b.kind==='enemy',profile=hostile?'hostile':'friendly'
      const frame=runtime.begin(b,profile,dt,pass,b.from)
      if(!frame)return false
      const end=frame.end,radius=gameSpec.projectiles[profile].sweeps[0].radius
      if(voxel&&!voxel.permitsProjectile(b,end,radius)){
        // Far artwork has no authoritative collider. No invented contact
        // against it, even when the endpoint is below the height datum.
        runtime.finish(frame,'consume',{reason:'unresident'})
        voxel.recordMiss('unresident')
        return false
      }
      // Pilot only in the normal, unedited Selva outside bridge geometry.
      // Where eligible the resident native heightfield is authoritative;
      // there is no below-height endpoint fallback.
      const nativeGround=!this.open&&typeof this.character?.sweepHeightfieldContact==='function'&&!this.voxelMode&&!this.data.free&&this.i===0&&!chapterEdit(this.i)&&!this.connection&&!this.field.bridge(b.x,b.z)&&!this.field.bridge(end.x,end.z)
      const range=radius+Math.max(Math.abs(end.x-b.x),Math.abs(end.z-b.z))
      let base=nearby(this.obstacles,b,range+(this.projectileRockMargin||0))
      if(this.open)base=base.filter(o=>o.kind!=='building').concat(this.open.blocks)
      const {hits:{wall,actor},hit}=runtime.sweep(frame,{
        wall:{targets:wood?wood.targets(base,b,end,radius):base,query:(from,to,targets,radius)=>{
          const solid=sweepSolidContact(from,to,targets,radius,(o,q)=>wood?.describes(o)?wood.describe(o,q):this.projectileSolid(o),this.projectileContactCache)
          const terrain=voxel||this.open&&this.character?this.character.sweepTerrainContact(from,to,radius):nativeGround?this.character.sweepHeightfieldContact(from,to,radius,{
            // Only authored deposit identity or existing normal Selva
            // base material. Optical blend is not a mechanical palette.
            materialAt:p=>this.field.surfaceMaterialAt?.(p.x,p.z)??'soil'
          }):null
          return terrain&&(!solid||terrain.fraction<solid.fraction)?terrain:solid
        }},
        actor:{targets:hostile?[this.p]:this.mobs,slab:victim=>{
          if(victim.hp<=0)return null
          const eye=this.eye(victim)
          return {min:eye-(victim.boss?2.4:1.7),max:eye+(victim.boss?1.9:.62)}
        }}
      })
      if (
        (!this.materialRegion||voxel) && hit?.body === this.crate &&
        b.kind === 'fire' &&
        hit.y <= ground(this.field, hit.x, hit.z) + 1.65
      )
        this.changeCrate('ignite')
      runtime.commitPosition(frame,hit||end)
      const clockEnded=runtime.advanceClock(frame),expired=clockEnded&&!(frame.bounded&&hit),below=!voxel&&!nativeGround&&!expired&&b.y<ground(this.field,b.x,b.z)
      if(expired||below||(wall&&hit===wall)){
        // Native terrain competes in the same wall/actor fraction race.
        // Existing exact ties prefer wall group and solid before terrain.
        // Keep semantically distinct normal ground and editable terrain.
        const terrain=voxel&&hit===wall&&wall?.contactPoint&&wall.body.kind==='terrain'
        const groundHit=nativeGround&&hit===wall&&wall?.body?.kind==='terrain'
        const reason=expired?(frame.rangeExpired?'range':'expired'):below||groundHit?'ground':terrain?'terrain':'wall'
        const terminal=runtime.finish(frame,'consume',{reason,contact:reason==='wall'||reason==='terrain'||reason==='ground'&&groundHit})
        if(voxel){
          if(reason==='terrain'&&b.from===this.p&&b.physicalStimulus)contacts.push(terminal)
          else voxel.recordMiss(reason)
        }
        if(groundHit&&reason==='ground'&&b.from===this.p&&b.physicalStimulus&&this.heightfieldVisit&&terminal.contactPoint)heightfieldContacts.push(terminal)
        if(!voxel&&reason==='wall'&&b.from===this.p){
          this.vegetationResponse?.impact(terminal)
          if(this.materialRegion&&b.thermalStimulus){
            const frameOrigin=this.materialRegion.originZ+(this.connection?.active?this.connection.origin:0)
            const result=this.materialState?.impact(terminal,b.thermalStimulus,frameOrigin)
            if(result?.receipt.status==='committed'&&result.receipt.retainedJ>0){
              if(this.connection?.active)this.connection.materialIgnite(result.region)
              else if(result.region.crate===this.crate)this.changeCrate('ignite')
            }
          }
        }
        this.sparks(terminal.projectile,b.kind,7,undefined,undefined,Object.freeze({kind:'terminal',terminal}))
        return false
      }
      if (actor) {
        let terminal
        if (hostile) {
          const protectedNow = this.p.wardUntil > this.time
          if (protectedNow) {
            this.sparks(b, 'ward', 20,undefined,undefined,Object.freeze({kind:'ward-absorbed',projectile:b,point:Object.freeze({x:b.x,y:b.y,z:b.z})}))
            this.fx('clash', 0.4)
            this.learn(this.p.wardPractice)
            if (!this.p.mirror && (this.p.wardRank??this.book.rank('ward')) < 3) {
              runtime.finish(frame,'consume',{reason:'actor',contact:true})
              return false
            }
          }
          const before = this.p.hp
          if (protectedNow || this.hurt(b.from, b.damage, false, b.origin, {travel:{x:b.vx,y:b.vy,z:b.vz},point:{x:b.x,y:b.y,z:b.z}})) {
            b.siphon = false
            // Reuse the intercepted projectile. The return path still collides
            // with scenery and can be dodged after the instant of the parry.
            const source = b.from
            b.from = this.p
            if(protectedNow&&this.p.wardBonus)b.rankBonus=true
            b.kind = 'ice'
            b.life = gameSpec.projectiles.friendly.lifetime
            const dx = source.x - b.x,
              dy = this.eye(source) - 0.29 - b.y,
              dz = source.z - b.z
            const speed = gameSpec.projectiles.friendly.speed[0] / Math.max(0.01, Math.hypot(dx, dy, dz))
            b.vx = dx * speed
            b.vy = dy * speed
            b.vz = dz * speed
            delete b.thermalStimulus
            const reflected=runtime.finish(frame,'reflect',{reason:'actor',contact:true,nextProfile:'friendly',owner:b.from,maxDistanceM:gameSpec.projectiles.friendly.speed[0]*gameSpec.projectiles.friendly.lifetime})
            this.sparks(reflected.projectile, 'ice', 28,undefined,undefined,protectedNow?Object.freeze({kind:'ward-reflected',terminal:reflected}):undefined)
            return true
          }
          if (b.copy && before > this.p.hp) b.from.duel.impact(this, b)
          if (b.siphon && before > this.p.hp) {
            this.p.mana = Math.max(0, this.p.mana - 9)
            this.send('toast', 'Dízimo · −9 mana')
          }
        } else {
          const victim = actor.body
          const beforeHp=victim.hp
          // Consume before dispatch: even an aliased projectile reference
          // cannot damage or recoil the target again in this filter.
          b.life = 0
          terminal=runtime.finish(frame,'consume',{reason:'actor',contact:true})
          const physical = (this.physicalBrasa || this.dizimoPilot?.acceptsImpact(victim)) && b.kind === 'fire' && b.from === this.p
          const rupture = b.kind === 'fire' && this.effects.combine('rupture', victim, this.time)
          if (rupture) {
            this.sparks(victim, 'ice', 34,undefined,undefined,Object.freeze({kind:'rupture',terminal}))
            this.send('toast', 'Geada + Brasa · Ruptura')
          }
          this.effects.apply(b.kind === 'holy' ? 'assist' : physical ? 'brasa-impact' : 'damage', victim, this.time,
            { amount: b.damage * (rupture || 1) }, b.from,
            { combo: rupture ? 'rupture' : b.kind === 'ice' ? 'return' : undefined, ...(physical ? {direction:{x:b.vx,z:b.vz}} : {}) })
          if (b.heavy) {
            this.sparks(terminal.projectile, 'fire', 60,undefined,undefined,Object.freeze({kind:'terminal',terminal}))
            this.fx('burst', 0.5, 1, terminal.projectile)
          }
          if(b.kind==='fire'&&(b.rank===3||b.heavy))
            for(const m of runtime.volume('friendly',b.heavy?'charged':'advanced',victim,this.mobs,{
              eligible:m=>m!==victim&&m.hp>0,visible:(m,origin)=>this.canSee(m,origin)
            }))
              this.effects.apply('damage',m,this.time,{amount:b.heavy?38:20},b.from)
          if(b.kind==='fire' && b.from===this.p && (victim.hp<beforeHp || rupture))this.learn(b.practiceToken)
        }
        if(hostile)terminal=runtime.finish(frame,'consume',{reason:'actor',contact:true})
        this.sparks(terminal.projectile, b.kind,13,undefined,undefined,Object.freeze({kind:'terminal',terminal}))
        return false
      }
      runtime.finish(frame,'continue')
      return true
    },b.rankBonus===true))
    // Resolve after all native queries for this fixed step. The first
    // committed edit must never change a later projectile's contact.
    if(contacts.length)voxel.resolveContacts(contacts)
    if(heightfieldContacts.length)this.heightfieldVisit.resolve(heightfieldContacts)
    if (this.waves && this.mission.finished && !this.open) this.shots.length = 0
    this.warnings = this.warnings.filter((w) => {
      if (w.from.hp <= 0) return false
      w.life -= dt
      if (w.life > 0) return true
      this.sparks(w, w.colour || (w.fissure ? 'ice' : w.imprint ? 'ward' : 'fire'), 52)
      this.fx('burst', 1, 1, w)
      if (dist(w, this.p) < w.r && this.p.y < 0.92) {
        const hp = this.p.hp
        this.hurt(w.from, w.chill || w.judgment ? 13 : 27, true, w.from, {origin:w})
        if ((w.chill || w.fissure) && this.p.hp < hp) this.p.chill = this.time + 1.6
      }
      return false
    })
  }
  walk(a, goal, speed, dt) {
    const heading = steer((a.detour ??= {}), this.time, a, goal, a.r - 0.015, this.obstructed)
    speed *= this.field.pace(a.x, a.z)
    const fromX = a.x,
      fromZ = a.z
    a.x += Math.sin(heading)*speed*dt
    a.z -= Math.cos(heading)*speed*dt
    a.moving = Math.min(speed, Math.hypot(a.x - fromX, a.z - fromZ) / dt)
    a.travel = Math.atan2(a.x - fromX, fromZ - a.z)
    a.cycle += a.moving * dt * 2.95
  }
  ai(dt) {
    if (!this.character) this.createMotion()
    this.syncMotion()
    this.dizimoPilot?.before()
    const agents = this.friends.concat(this.mobs,this.open?.witches??[])
    for (const a of agents) {
      a.startX = a.x
      a.startZ = a.z
    }
    this.intentions(dt,agents)
    for (const a of agents) {
      if (a.hp <= 0) {
        this.dizimoPilot?.step(a,0,0,dt)
        continue
      }
      if(this.open&&a.still&&dist(a,this.p)>64)continue
      const dx = a.x - a.startX, dz = a.z - a.startZ
      // A guide recalled across the map teleports, never sweeps through walls.
      const recall = a.kind === 'friend' && Math.hypot(dx,dz)>8
      if (!recall) { a.x = a.startX; a.z = a.startZ }
      else { a.y = a.vy = a.support = 0 }
      if(!this.dizimoPilot?.step(a,recall?0:dx,recall?0:dz,dt))
        this.character.step(a, dt, { dx: recall?0:dx, dz: recall?0:dz })
      if(a.creatureVisualKey)a.postureDistance+=a.moving*dt
    }
    this.dizimoPilot?.after?.()
    stepGuide(this)
  }
  intentions(dt,agents=this.friends.concat(this.mobs)) {
    const p = this.p,
      g = this.guide
    const sample=this.npcScheduler.select(this.time,this.mobs.filter(a=>a.brain&&a.hp>0&&a.stun<=dt&&!a.push?.impact).map(a=>({id:npcKey(a),dueAt:a.brain.next,urgent:a.alerted===true||(a.awake&&a.senses.until===-Infinity)})))
    for (const a of agents) {

      a.moving = 0
      a.age += dt
      a.wait -= dt
      a.hurt -= dt
      a.stun -= dt
      a.swing -= dt
      if(a.witch){this.open.intent(a,dt);continue}
      if (a.hp <= 0) {
        a.fall -= dt
        continue
      }
      if(this.dizimoPilot?.dynamic(a)){
        this.dizimoPilot.takePush(a)
        continue
      }
      a.duel?.tick(this, a, dt)
      const flow = this.field.drift(a, this.time, dt, this.climate.state.swell)
      a.x += flow.dx
      a.z += flow.dz
      const recoiling = a.push?.impact === true
      if (a.push && !this.dizimoPilot?.takePush(a)) shove(this, a, dt)
      // During the opt-in physical impact the contact owns displacement.
      // AI timers still advance; do not let a fresh walking intent cancel
      // the short visible recoil before Rapier resolves its capsule sweep.
      if (recoiling) { if(a.posture)creatureIntent(this,a,p,dt,true);continue }
      if (a.pulling > 0) pullStep(this, a, dt)
      if (a.duel?.cast || a.duel?.run) continue
      if(a.posture){
        creatureIntent(this,a,p,dt,a.stun>0||a.pulling>0)
        continue
      }
      if (a.stun > 0) {
        a.special = false
        a.leap = 0
        continue
      }
      const d = dist(a, p)
      if (a.kind === 'friend') {
        const enemy = this.nearest(
          this.alive.filter((m) => m.awake && dist(m, a) < 12 && !blocked(this.obstacles, a, m)),
          a,
        )
        const goal = enemy || p
        a.yaw += turn(a.yaw, angle(a, goal)) * Math.min(1, 6 * dt)
        if (a.still) continue
        const side = {
          x: p.x - 1.85 * Math.cos(p.yaw) - 1.3 * Math.sin(p.yaw),
          z: p.z - 1.85 * Math.sin(p.yaw) + 1.3 * Math.cos(p.yaw),
        }
        if (d > 3.4 || d < 1) {
          if (d > 12) {
            a.x = side.x
            a.z = side.z

          } else this.walk(a, side, Math.min(6.5, 1.9 + d * 0.58), dt)
        }
        a.heal -= dt
        if (a.heal <= 0 && p.hp < p.max * 0.44 && d < 6) {
          a.heal = 20
          this.effects.apply('restore', p, this.time, { amount: 26 }, a)
          this.say(a.face === 1 ? 'b8' : 'v13')
          this.sparks(p, 'holy', 34)
          this.fx('bell')
          a.swing = 0.6
        } else if (enemy && a.wait <= 0 && this.entered > 4) {
          a.wait = 3.4
          a.swing = 0.48
          this.shoot(a, enemy, 'holy', 14)
        }
        continue
      }
      const noise=p.cast>0||p.swing>0?10:p.dash>0||p.moving>5?8:p.moving>2?4:0
      const observation=a.brain?senseNpc(this,a,p,sample.has(npcKey(a)),noise):null
      const mode=observation?.mode??observe(a.senses,this.time,a,p,{
        clear:this.canSee,alert:(a.awake&&a.senses.until===-Infinity)||a.alerted,noise,
      })
      a.alerted = false
      if (!a.awake && mode !== 'idle') {
        a.awake = true
        if (a.boss) {
          this.fx('roar', 1, 1, a)
        }
      }
      if (mode === 'idle' && a.wind <= 0) a.awake = false
      const goal = a.senses.point
      const dir = angle(a, goal)
      const approachIntent=observation?npcIntent(observation,{committed:a.wind>0,follow:true}):null
      if(observation&&stepCampaignPatrol(this,a,observation,dt))continue
      if (observation?approachIntent==='patrol':!a.awake) {
        const point = {
          x: a.baseX + Math.sin(this.time * 0.56 + a.id) * 2.1,
          z: a.baseZ + Math.cos(this.time * 0.41 + a.id) * 1.8,
        }
        a.yaw += turn(a.yaw, angle(a, point)) * dt * 3
        if (dist(a, point) > 0.45) this.walk(a, point, 0.72, dt)
        continue
      }
      a.yaw += turn(a.yaw, dir) * Math.min(1, dt * 7)
      if (observation?approachIntent==='investigate':mode!=='track'&&a.wind<=0) {
        if (dist(a, goal) > 0.55) this.walk(a, goal, a.speed * 0.85, dt)
        continue
      }
      if (a.duel && mode === 'track') {
        if (!a.duel.started) a.duel.enter(this, a)
        if (this.time >= a.duel.next && this.canSee(a, p) && d < 18) {
          a.duel.plan(this, a)
          continue
        }
      }
      const reach = a.boss ? 3.15 : 1.89,
        clear = d < 18 && !blocked(this.obstacles, a, p)
      if (a.leap > 0) {
        a.leap -= dt
        if (dist(a, a.mark) > 0.85) this.walk(a, a.mark, 17, dt)
        if (a.leap <= 0 && dist(a, p) < 2.2 && this.canSee(a, p)) this.hurt(a, a.damage * 1.12)
        continue
      }
      if (mode === 'track') preparePower(this, a, d, clear)
      const spell = a.ranged || (a.boss && !a.duel.spec && d > reach && d < 15)
      const attackReady=clear&&d<(spell?16:reach)&&a.wait<=0
      const followReady=!clear||d>(a.ranged?8:reach*.88)
      const moveIntent=observation?npcIntent(observation,{committed:a.wind>0,attack:attackReady,follow:followReady,withdraw:!attackReady&&!followReady&&a.ranged&&d<5}):null
      if (observation?moveIntent==='commit':a.wind>0) {
        a.wind -= dt
        if (a.wind <= 0) {
          a.swing = 0.38
          a.wait = a.ranged ? 2.3 : a.boss ? 1.12 : 1.36
          if (a.special) {
            a.special = false
            if (clear && mode === 'track') releasePower(this, a)
          } else if (a.firing && clear && mode === 'track') {
            for (const k of a.duel?.frost && a.phase === 3 ? [-0.22, 0, 0.22] : [0])
              this.shoot(a, p, 'enemy', a.damage * 0.83, k)
            this.fx('cast', 0.32, 0.72, a)
          } else if (!a.firing && d < reach + 0.57 && clear) this.hurt(a, a.damage)
        }
      } else if (observation?moveIntent==='attack':attackReady) {
        a.wind = a.boss ? 0.78 : a.ranged ? 0.72 : 0.52
        a.firing = spell
        if (turn(p.yaw, angle(p, a)) < -1.02 && g.face === 0) this.say('v11')
      } else if (observation?moveIntent==='follow':followReady) {
        if (!a.boss && clear && d > 3 && d < 11 && (this.i === 0 || this.i === 2 || this.i === 5)) {
          const side = (a.id % 2 ? 1 : -1) * (this.i === 2 ? 4 : 2)
          this.walk(
            a,
            { x: goal.x + Math.cos(dir) * side, z: goal.z + Math.sin(dir) * side },
            a.speed,
            dt,
          )
        } else this.walk(a, goal, a.speed, dt)
      } else if (observation?moveIntent==='retreat':a.ranged&&d<5)
        this.walk(a, { x: a.x * 2 - p.x, z: a.z * 2 - p.z }, a.speed, dt)
      for (let k = -1; k < this.mobs.length; k++) {
        const b = k === -1 ? p : this.mobs[k]
        if (b === a || b.hp <= 0) continue
        const gap = dist(a, b),
          r = a.r + b.r + 0.19
        if (gap < r) {
          const k = 0.4*(r-gap)/(gap||1)
          a.x += (a.x-b.x)*k
          a.z += (a.z-b.z)*k
        }
      }
    }
  }
  sail(dt, power) {
    const b = this.mount.vehicle,
      p = this.p,
      f = this.field
    const x = clamp(b.x + power * dt * 4.8, -51, -7)
    if (x !== b.x) {
      b.x = x
      b.z = f.river(x)
    }
    p.x = x + 1
    p.z = f.river(p.x)
    p.y = 0
    p.deck = f.surface(x) + 0.33 - ground(f, p.x, p.z)
  }
  tick(dt, input = {}) {
    if (this.mode !== 'play') return
    if(this.voxelStreamed&&(!this.voxelPreview?.beforeTick?.(dt)))return
    if(dt===1/60&&this.forestOwnership&&this.i===0&&this.connectionMouth!==null&&!this.connection?.active&&!this.voxelMode)this.prepareForestVisit()
    const vegetation=dt===1/60&&!this.voxelMode&&!this.vegetationResponse?.state.disposed?this.vegetationResponse:null
    vegetation?.frame()
    try {
    this.time += dt
    this.hitFocus.update(dt)
    this.creaturePoison?.tick(this.time)
    if(this.mode!=='play')return
    this.open?.tick(dt)
    this.climate.update(this.open?.state.time??this.time - this.arrival,this.p.x,this.p.z,this.weatherEpoch+this.time)
    if(dt===1/60&&!this.voxelMode&&this.materialRegion)this.materialState.step()
    const burning = this.crate?.heat
    if(this.materialRegion&&this.connection?.active)this.connection.updateMaterialEnvironment(dt,this.climate.state.rain)
    else{
      this.environment.update(dt, this.climate.state.rain)
      if (burning && !this.crate.strength) this.breakCrate()
    }
    monitor.mark('clima e ambiente')
    this.quiet -= dt
    this.entered += dt
    const previous = this.mobs.length
    this.waves?.tick(this, dt)
    if (this.mobs.length > previous) monitor.event('novosInimigos', this.mobs.length - previous)
    monitor.mark('reforços')
    if (this.entered - dt < 0.22 && this.entered >= 0.22) {
      const topic = 'arrival'
      this.say(this.open&&!this.i&&this.open.track==='witch'
        ?'Procure uma cabana entre as árvores. As bruxas conhecem o fogo e a geada. Antes do anoitecer, junte madeira para um abrigo.'
        :memory(this.data, topic))
      if (this.trial&&!this.open) {
        const acquired = unlockChapters.indexOf(this.i)
        if (acquired >= 0) {
          const gift = gifts[this.order[acquired]]
          this.send('toast', gift.key + ' · ' + gift.name + '  —  ' + gift.desc)
        }
      }
    }
    const p = this.p
    for (const k of ['wait', 'swing', 'cast', 'dash', 'dashCD', 'iceCD', 'healCD', 'hurt', 'hit'])
      p[k] -= dt
    const { x = 0, z = 0, run } = input
    const block = p.equipped === 'sword' && input.secondary
    p.switchTime = Math.max(0, (p.switchTime || 0) - dt)
    const spec = this.book.current(p.equipped)
    const release = this.loadout.hold(
      dt,
      input.secondaryHeld ?? input.secondary,
      0.85,
      input.secondary && !!spec && (!this.open||this.book.rank(p.equipped)>=2) && !this.mount?.rider && (!this.voxelMode||this.voxelPreview?.tool?.spell===p.equipped) &&
        !this.book.remaining(p.equipped, this.time) &&
        p.mana >= Math.ceil(spec.cost * 1.6) &&
        p.wait <= 0,
    )
    p.charge = this.loadout.charge
    if (release) castGift(this, p.equipped, true)
    p.aim = !!input.aim
    this.view.update(dt, input.free, input.aim)
    this.view.look(p, (input.look || 0) * dt * 2.15, (input.tilt || 0) * dt * 1.5)
    if (this.mount?.rider) {
      this.cancelStrike()
      p.shield = !!block
      p.guard = block ? p.guard + dt : 0
      this.sail(dt, z)
      this.trial?.tick(dt)
      monitor.mark('movimento e combate')
      this.ai(dt)
      monitor.mark('IA')
      this.projectiles(dt)
      monitor.mark('projéteis')
      this.stepMossEvolution(dt)
      return
    }
    const mag = Math.hypot(x, z),
      sprint = run && mag > 0 && p.energy > 1.5 && !block && !input.aim && !input.walk
    const guarding = block && p.energy > 3 && p.swing <= 0
    p.guard = guarding ? p.guard + dt : 0
    p.shield = !!guarding
    const weight = this.open ? sprint&&this.open.sealed?2.4:1 : this.i === 4 && !this.data.free ? 0.6 + this.level.taken.length * 0.057 : 1
    const speed =
      (p.y > 0 ? 1 : this.field.pace(p.x, p.z)) * (sprint ? gameSpec.rules.sprint : guarding ? gameSpec.rules.guard : gameSpec.rules.walk) * weight
    const pace = p.y > 0 ? 1 : terrainPace(p, this.field, x, z)
    locomotion(
      p,
      x,
      z,
      speed * pace * (p.chill > this.time ? 0.58 : 1) * (input.aim ? 0.53 : input.walk ? 0.49 : 1),
      dt,
      {
        air: p.y > 0,
        slippery: this.i === 3,
      },
    )
    p.energy = clamp(p.energy + dt * (sprint ? this.open?.sealed?-1:-10 : guarding ? 2 : 21), 0, 100)
    p.mana = Math.min(100, p.mana + dt * 6.7)
    if (!this.character) this.createMotion()
    const dx = p.dash > 0 ? p.dx * 23 : p.vx,
      dz = p.dash > 0 ? p.dz * 23 : p.vz
    const startX=p.x,startZ=p.z
    const advance=this.pendingStrike?.sweep.request(this.time)??{dx:0,dz:0}
    if(!p.grounded||p.dash>0){advance.dx=0;advance.dz=0}
    if (p.push) shove(this, p, dt)
    const flow = this.field.drift(p, this.time, dt, this.climate.state.swell)
    const fromX = p.x,
      fromZ = p.z

    const mx = (dx + (this.i === 2 ? Math.sin(this.time * 1.34) * 1.42 : 0)) * dt + flow.dx,
      mz = dz * dt + flow.dz
    this.syncMotion()
    p.x=startX
    p.z=startZ
    const nativeDx=mx+fromX-startX+advance.dx,nativeDz=mz+fromZ-startZ+advance.dz
    if(this.voxelStreamed&&!this.voxelPreview?.permitsMovement?.(dt,nativeDx,nativeDz))return
    this.character.step(p, dt, { dx:nativeDx, dz:nativeDz,
      useMovementClearance:true,
      onSupport:this.cameraSlopeEnabled?normal=>{this.cameraSupport=normal}:undefined,
      onContact:this.connection?undefined:vegetation?.wall })
    if(this.riverLoop)resolveGameRiverLoop(this,{x:startX,z:startZ},mx+fromX-startX+advance.dx)
    this.open?.move()
    p.cycle += Math.min(p.moving, 7) * dt * 2.36
    const contact = this.footfall(p, dt, sprint, (x, z) =>
      (this.voxelMode?p.y+(p.support||0):ground(this.field, x, z)) + this.field.submerged({ x, z }, this.time, this.climate.state.swell))
    if(!this.connection)vegetation?.begin(p,ground(this.field,p.x,p.z)+p.y+(p.support||0),contact)
    if (contact) {
      const material = this.materialRegion&&this.connection?.active?this.connection.materialFootfall(contact):this.environment.react(contact)
      this.footMaterial=material
      this.fx('step', 0.49, 0.95 + Math.random() * 0.15, contact.at, material)
    }
    this.trial?.tick(dt)
    if (!this.voxelMode && input.primary && !input.secondary) this.action('primary')
    if(p.swordAction)p.swordFrame=p.swing>0?swordFrame(p,this.time,p.swingDuration,this.effectiveAim().yaw):null
    if(p.swing<=0)p.swordAction=null
    this.swordContact()
    monitor.mark('movimento e combate')
    if(this.voxelMode)this.voxelPreview?.step()
    else this.ai(dt)
    if(this.voxelMode&&this.mode!=='play')return
    monitor.mark('IA')
    this.projectiles(dt)
    updateStormHazard(this,dt)
    monitor.mark('projéteis')
    this.stepMossEvolution(dt)
    } finally { vegetation?.finish() }
  }
}
