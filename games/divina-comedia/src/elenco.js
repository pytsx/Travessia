import { fitCharacter } from '@travessia/engine/body-factory'
import {sampleBrasaReady,brasaReadyGain} from './brasa-ready-state.js'
import { supportHeight, ActorPool, actorPoseInterval } from '@travessia/engine'
import * as T from '@travessia/engine/three'
import { guideIntent } from './guide-behavior.js'
import { model } from './personagens.js'
import { waveCapacity } from './missao.js'
import {rankReleaseActor,rankPulseActor} from './rank-vignette.js'

const visualKey=m=>m.witch?'witch':m.creatureVisualKey??m.kind
const poseTiers=[{until:225,idle:0,active:0},{until:900,idle:.08,active:.055},{until:Infinity,idle:.2,active:.125}]
// Each slot owns a complete rig and its instanced accessories. A detached
// rig costs no matrix traversal, and can be reused by the next wave.
export class Cast {
  constructor(scene, art, g) {
    this.scene = scene
    this.art = art
    this.game = g
    this.pool = new ActorPool({
      archetype:visualKey,
      bind:(slot,actor)=>{
        slot.last=-1
        slot.visualOffset=0
        slot.rankPulseElapsed=0
        // Reset per-entity presentation state when a reserved rig is reissued.
        for(const key of Object.keys(slot.pose))delete slot.pose[key]
        Object.assign(slot.pose,actor)
        if(slot.bound)slot.run.reset?.()
        slot.bound=true
      },
      detach:slot=>{
        slot.group.removeFromParent()
        // A free rig does not keep the previous simulation actor's brain,
        // duel or transient payload alive. Only its immutable visual key.
        const {kind,creatureVisualKey}=slot.pose
        for(const key of Object.keys(slot.pose))delete slot.pose[key]
        Object.assign(slot.pose,{kind,...(creatureVisualKey?{creatureVisualKey}:{})})
      },
    })
    this.batches = new Map()
    this.shared = new Set(Object.values(art.g))
    this.frustum = new T.Frustum()
    this.vp = new T.Matrix4()
    this.bounds = new T.Sphere()
    this.hero = this.create(g.p)
    this.friends = g.friends.map((m) => this.create(m))
    if(g.dizimoBodyEnabled===true||(typeof __TEST__!=='undefined'&&__TEST__&&new URLSearchParams(globalThis.location?.search).get('dizimo-body')==='1')){
      if(!g.researchRuntime)throw Error('Visita corporal sem capacidade de pesquisa.')
      this.dizimoPilot=g.researchRuntime.createDizimoPilot(this);g.dizimoPilot=this.dizimoPilot
    }
  }
  get slots(){return this.pool.slots}
  // The campaign may leave seven survivors of one type. Free play has a
  // fixed roster. Reserve before play so even a sudden camera turn is safe.
  preparation(g = this.game, reuse = false) {
    const jobs = [], available = new Map()
    if(reuse)for(const slot of this.slots)available.set(visualKey(slot.pose),(available.get(visualKey(slot.pose))||0)+1)
    const reserve = (m) => {
      if(available.get(visualKey(m))>0){available.set(visualKey(m),available.get(visualKey(m))-1);return}
      jobs.push(() => {
        this.create(m,false)
      })
    }
    if (g.waves) {
      if(g.open&&g.field.forest)reserve({...g.guide,witch:true,face:3})
      for (const kind of g.region.threats)
        for (let i = 0; i < waveCapacity; i++) reserve(g.enemy(kind, 0, 0, 100 + i))
      if (g.region.boss) reserve(g.enemy(g.region.boss, 0, 0, g.mission.bossId))
    } else for (const m of g.mobs) reserve(m)
    return jobs
  }
  warm(display) {
    const camera = display.cam.clone()
    camera.position.set(0, 1.6, 5)
    camera.lookAt(0, 1, 0)
    for (const slot of this.pool.prewarmCandidates()) {
      this.scene.add(slot.group)
      slot.group.updateMatrixWorld(true)
    }
    for (const { mesh } of this.batches.values()) mesh.count = 1
    try {
      display.prime(this.scene, camera)
    } finally {
      for (const slot of this.slots) if (!slot.actor) slot.group.removeFromParent()
      for (const { mesh } of this.batches.values()) mesh.count = 0
    }
  }
  // Background staging compiles only the new rig programs against the actual
  // regional light configuration. It never renders/clears the active canvas.
  *warmPrograms(display, targetScene=this.scene) {
    const camera=display.cam.clone(),pending=[]
    camera.position.set(0,1.6,5);camera.lookAt(0,1,0)
    let failure=null,finished=0
    const compile=root=>{
      const promise=display.gl.compileAsync(root,camera,targetScene)
      pending.push(promise);promise.then(()=>finished++,error=>{failure=error;finished++})
    }
    for(const slot of this.pool.prewarmCandidates()){compile(slot.group);yield}
    for(const {mesh} of this.batches.values()){compile(mesh);yield}
    while(finished<pending.length)yield
    if(failure)throw failure
  }
  create(m, active = true) {
    const group = new T.Group()
    const pose = { ...m }
    const game = this.game
    const run = model(group, this.art, pose, { get i(){return game.field.i}, get time(){return game.time},
      get surfaces(){return game.character?.surfaces}, height:(x,z)=>game.field.height(x,z) })
    // Bind common rigid accessories across the entire cast, including new arrivals.
    const parts = []
    group.traverse((o) => {
      if (
        !o.isMesh ||
        o.isSkinnedMesh ||
        !this.shared.has(o.geometry) ||
        o.material.transparent ||
        !o.visible
      )
        return
      const key = (m.kind === 'player' ? 'hero:' : '') + o.material.id + '-' + o.geometry.id
      let batch = this.batches.get(key)
      if (!batch) {
        batch = { mesh: null, allocated: 0, hero: m.kind === 'player' }
        this.batches.set(key, batch)
      }
      if (!batch.mesh || batch.allocated >= batch.mesh.instanceMatrix.count) {
        const old = batch.mesh
        if (old) {
          old.removeFromParent()
          old.dispose()
        }
        const mesh = new T.InstancedMesh(
          o.geometry,
          o.material,
          old ? old.instanceMatrix.count * 2 : 8,
        )
        mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
        mesh.frustumCulled = false
        mesh.castShadow = o.castShadow
        mesh.receiveShadow = o.receiveShadow
        this.scene.add(mesh)
        batch.mesh = mesh
      }
      batch.allocated++
      parts.push({ batch, o })
      o.visible = false
    })
    group.matrixWorldAutoUpdate = false
    const slot=this.pool.reserve(m,()=>({group,pose,run,parts,last:-1}))
    if(active)this.pool.rebind(slot,m)
    return slot
  }
  replaceHero(recipe){
    const player=this.game.p,old=this.hero
    const draft={...player,bodyRecipe:recipe}
    fitCharacter(draft,recipe,this.art.tex.actors)
    // Build first. If composition fails the live actor still owns its slot.
    const slot=this.create(draft,false)
    this.pool.retire(old)
    Object.assign(player,{bodyRecipe:recipe,bodyPhysics:draft.bodyPhysics,r:draft.r})
    this.pool.rebind(slot,player)
    this.hero=slot
    this.blade=null
    old.run.viewmodel?.dispose()
    old.run.dispose?.()
    for(const {batch} of old.parts)batch.allocated--
    for(const [id,batch] of this.batches)if(batch.hero&&!batch.allocated){
      batch.mesh.removeFromParent()
      batch.mesh.dispose()
      this.batches.delete(id)
    }
    const shared=new Set([...this.shared,...this.art.mats.values()])
    const owned=new Set()
    old.group.traverse(o=>{
      for(const resource of [o.geometry,o.material,o.skeleton]){
        if(resource && !shared.has(resource))owned.add(resource)
      }
    })
    for(const resource of owned)resource.dispose?.()
  }
  restore() {
    this.dizimoPilot?.dispose()
    if(this.game.dizimoPilot===this.dizimoPilot)delete this.game.dizimoPilot
    // Restore detached actors before disposing shared level resources.
    this.hero.run.viewmodel?.dispose()
    for (const s of this.slots) {
      s.run.dispose?.()
      if (!s.group.parent) this.scene.add(s.group)
    }
  }
  draw(t, camera, outside, speaker, jaw, rankFrame=null) {
    sampleBrasaReady(this.game)
    const g = this.game
    this.frustum.setFromProjectionMatrix(
      this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    for (const slot of this.slots) {
      const m = slot.actor
      if (m && m !== g.p && (m.witch?!g.open.witches.includes(m):m.kind !== 'friend' && !g.mobs.includes(m))) {
        this.pool.release(slot)
      }
    }
    this.blade ??= this.hero.group.getObjectByName('Espada do peregrino')
    if (this.blade) this.blade.visible = rankReleaseActor(g.p,g.time).equipped === 'sword'
    this.hero.run.viewmodel?.resize(camera.aspect)
    if(!rankFrame)this.show(this.hero, g.p, t, outside)
    for (const m of g.friends) this.visible(m, t, camera, speaker, jaw)
    for(const w of g.open?.witches??[])this.visible(w,t,camera,-1,0)
    for (const m of g.mobs) this.visible(m, t, camera, speaker, jaw, rankFrame)
    this.updateBatches()
  }
  // The preview uses this hero's existing model and a copy of its render
  // data. Other actors keep their last scene transforms and animations.
  rankPreview(actor,t,elapsed,camera,full){
    const hero=this.hero
    Object.assign(hero.pose,actor,{lookYaw:actor.yaw,lookPitch:0,stepRise:0})
    this.blade??=hero.group.getObjectByName('Espada do peregrino')
    if(this.blade)this.blade.visible=actor.equipped==='sword'
    hero.run.viewmodel?.resize(camera.aspect)
    if(!hero.group.parent)this.scene.add(hero.group)
    hero.rankElapsed=elapsed
    hero.run(t+(hero.visualOffset||0)+elapsed,0,false,full)
    hero.group.updateMatrixWorld(true)
    this.updateBatches()
  }
  endRankPreview(){
    // The hero's private visual clock never runs backwards after the
    // cinematic. Scene time, other actors and simulation clocks stay frozen.
    this.hero.visualOffset=(this.hero.visualOffset||0)+(this.hero.rankElapsed||0)
    this.hero.rankElapsed=0
    for(const slot of this.slots){if(slot.rankPulseElapsed){slot.visualOffset=(slot.visualOffset||0)+slot.rankPulseElapsed;slot.rankPulseElapsed=0}}
  }
  updateBatches(){
    for (const { mesh } of this.batches.values()) mesh.count = 0
    for (const slot of this.slots) {
      if (!slot.group.parent) continue
      for (const { batch, o } of slot.parts) {
        let node = o.parent
        while (node && node.visible) node = node.parent
        if (!node) batch.mesh.setMatrixAt(batch.mesh.count++, o.matrixWorld)
      }
    }
    for (const { mesh, hero } of this.batches.values()) {
      if(hero) mesh.layers.mask = this.hero.run.viewmodel?.active ? 0 : 1
      mesh.visible = mesh.count > 0
      if (mesh.visible) {
        mesh.instanceMatrix.clearUpdateRanges()
        mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16)
        mesh.instanceMatrix.needsUpdate = true
      }
    }
  }
  visible(m, t, camera, speaker, jaw, rankFrame=null) {
    let slot = this.pool.get(m)
    const sphere = this.bounds
    sphere.center.set(m.x, this.game.field.height(m.x, m.z) + m.y + (m.boss ? 2 : 1), m.z)
    sphere.radius = m.boss ? 5 : 2.25
    if ((m.hp <= 0 && m.fall <= 0) || !this.frustum.intersectsSphere(sphere)) {
      slot?.group.removeFromParent()
      return
    }
    if (!slot) {
      slot = this.pool.acquire(m)
    }
    const speaking = m.face === speaker
    const d = sphere.center.distanceToSquared(camera.position)
    // Keep the existing distance tiers. Idle distant actors need fewer poses,
    // but attacks, damage, dialogue and animation transitions take priority.
    const idle = !m.moving && !m.swing && !m.wind && !m.hurt && !m.fall && !m.stun && !m.boss
    const interval = actorPoseInterval(d,idle,speaking,poseTiers)
    if (!speaking && slot.group.parent && t - slot.last < interval) return
    const pulse=rankFrame&&this.game.rankPulseVisuals.get(m)
    const elapsed=pulse?.phase==='land'?rankFrame.landElapsed:rankFrame?.elapsed
    const actor=pulse?rankPulseActor(m,elapsed,pulse.displaced):m
    this.show(slot, m, t, true, speaking, jaw,actor,rankFrame?.elapsed)
  }
  show(slot, m, t, full, speaking = false, jaw = 0, cinematicActor=m, cinematicElapsed=0) {
    if (!slot.group.parent) this.scene.add(slot.group)
    Object.assign(slot.pose, m===this.game.p?rankReleaseActor(m,this.game.time):cinematicActor)
    if(m===this.game.p)slot.pose.brasaReadyGain=brasaReadyGain(m)
    const p = this.game.p,
      pose = slot.pose,
      attention = guideIntent(this.game, m)
    pose.lookYaw = m.yaw
    pose.lookPitch = m.pitch || 0
    if (m === p) {
      // The model's temporary combat pose follows the same effective aim as
      // targeting/projectiles. Base actor heading and travel remain untouched.
      const effective=this.game.effectiveAim?.()??m
      pose.yaw=pose.lookYaw=effective.yaw
      pose.pitch=pose.lookPitch=effective.pitch
      const heading = m.travel ?? m.yaw
      pose.stepRise =
        m.moving > 0.1
          ? supportHeight(
              this.game.obstacles,
              {
                x: m.x + 0.44 * Math.sin(heading),
                z: m.z - 0.44 * Math.cos(heading),
                r: m.r,
              },
              m.stepHeight,
            ) - m.support
          : 0
      pose.lookYaw += this.game.view.yaw
      pose.lookPitch += this.game.view.pitch
    } else if (!speaking && attention?.capability === 'look-up' && m.stun <= 0 && m.hp > 0 && m.swing <= 0) {
      pose.lookPitch = 0.62
    } else if (speaking || (attention ? attention.capability === 'look' :
      m.kind === 'friend' && Math.hypot(m.x - p.x, m.z - p.z) < 4)) {
      pose.lookYaw = Math.atan2(p.x - m.x, m.z - p.z)
      pose.lookPitch = Math.atan2(
        this.game.eye(p) - this.game.eye(m),
        Math.max(0.5, Math.hypot(m.x - p.x, m.z - p.z)),
      )
    }
    if(cinematicActor!==m)slot.rankPulseElapsed=cinematicElapsed
    if(!this.dizimoPilot?.owns(m))slot.run(t+(slot.visualOffset||0)+(slot.rankPulseElapsed||0), speaking ? jaw : 0, speaking, full)
    slot.group.updateMatrixWorld(true)
    slot.last = t
  }
}
