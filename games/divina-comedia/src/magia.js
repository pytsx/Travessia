import { createBrasaArmContact } from './brasa-arm-contact.js'
import {brasaReadyOrb} from './brasa-ready-orb.js'
import {brasaReadyGain,brasaReadySource,sampleBrasaReady} from './brasa-ready-state.js'
import {masteryVisualScale} from './gifts.js'
import { handInteractionPhase, handInteractionAnchor } from '@travessia/engine/spell-hands'
import { spellPresentation, spellActionHands,brasaGameplayInteraction } from './spell-presentation.js'
import { spellState } from './spell-state.js'
import {rankReleaseActor} from './rank-vignette.js'
import { spellHandEffects, pullLinkEndpoint } from './spell-hand-effects.js'
import {brasaFlightPresenter} from './brasa-flight.js'
import {createVfx,vfxHands} from '@travessia/engine/vfx'
import {elementalPresenter,elementalKind,elementalRecipes,elementalHandInstanceBudget} from './vfx-adoption/elemental.js'
import {contextualPresenter,contextualKinds} from './vfx-adoption/contextual.js'
import {worldFeedbackPresenter} from './vfx-adoption/world-feedback.js'
import {combatFeedbackPresenter} from './vfx-adoption/combat-feedback.js'
import {brasaTerminalPresenter,brasaTerminalRecipes} from './vfx-adoption/brasa-terminal.js'
import {rankHandsPresenter} from './vfx-adoption/rank-hands.js'
import {rankPulsePresenter} from './vfx-adoption/rank-pulse.js'
import {handAdornmentPresenter} from './vfx-adoption/hand-adornment.js'
import {receiptSeed,sparkReceiptPresenter,projectileReceiptPresenter,linkReceiptPresenter} from './vfx-adoption/receipts.js'
import { gameSpec } from '../game.js'
import { streakBatch } from '@travessia/engine/graphics'
import * as T from '@travessia/engine/three'
import { ground } from './mundo.js'

const tau = Math.PI * 2
const fire = new T.Color(0xff6222),
  ice = new T.Color(0x39ceff),
  holy = new T.Color(0xffd775)
const white = new T.Color(0xfff5d4)
const palette = {
  fire,
  ice,
  holy,
  pull: new T.Color(0x33edb1),
  ward: new T.Color(0xaf76ff),
  heal: holy,
  bolt: new T.Color(0x739aff),
  gust: new T.Color(0x71ffbc),
  drain: new T.Color(0xff2569),
  enemy: new T.Color(0xff1848),
}
const vector = () => new T.Vector3()
// Live production owns no historical capsule storage. Keep the stable
// regional parent and a diagnostic sentinel: an unexpected old submission
// is counted as a regression, not silently drawn or hidden by the test.
function retiredBatch(){
  const mesh=new T.Group(),stats={count:0,dropped:0,capacity:0}
  const attempted=()=>{stats.count++;stats.dropped++}
  return {mesh,stats,point:attempted,segment:attempted,begin(){stats.count=stats.dropped=0},end(){}}
}

export function magicEffects(scene, hero, quality, viewmodel, {historicalFlight=false,game}={}) {
  const adopted=!!(game&&!historicalFlight)
  const batch = adopted?retiredBatch():streakBatch(gameSpec.budgets.particles * (quality + 1))
  const overlay = viewmodel ? adopted?retiredBatch():streakBatch(480) : null
  const bloodBatch = adopted?null:streakBatch(48,{mode:'alpha'})
  if(bloodBatch){bloodBatch.mesh.name='Gotas de impacto';bloodBatch.mesh.renderOrder=4;bloodBatch.mesh.visible=false;scene.add(bloodBatch.mesh)}
  const bloodColor=new T.Color(0x5a1017)
  let bloodSeed=1
  // Dedicated visual PRNG, does not consume simulation/audio Math.random.
  const bloodRandom=()=>{bloodSeed=(Math.imul(bloodSeed,1664525)+1013904223)>>>0;return bloodSeed/4294967296}
  const actionHands=spellActionHands()
  const overlayMagicLight=viewmodel?new T.PointLight(0xffffff,0,.72,2):null
  if(overlayMagicLight)viewmodel.scene.add(overlayMagicLight)
  if (overlay) { overlay.mesh.renderOrder = 4; viewmodel.scene.add(overlay.mesh) }
  let { point, segment } = batch
  batch.mesh.name = 'Centelhas'
  batch.mesh.renderOrder = 4
  scene.add(batch.mesh)
  // Child of the existing live world batch: both cross a regional rebase
  // together, not with the retired static scene.
  const brasaFlight=historicalFlight?null:brasaFlightPresenter(batch.mesh,quality)
  const palm = hero.getObjectByName('Chama'), supportPalm = hero.getObjectByName('Chama suporte'),
    blade = hero.getObjectByName('Espada do peregrino')
  const eyePalm = viewmodel?.root.getObjectByName('Chama'), eyeSupport = viewmodel?.root.getObjectByName('Chama suporte'),
    eyeBlade = viewmodel?.root.getObjectByName('Espada do peregrino')
  // Existing game host owns one shared world/overlay factory for receipt,
  // elemental and terminal adapters. Scoped pools are bounded independently.
  // Historical laboratory A deliberately retains the old presentation.
  const worldRoot=adopted?new T.Group():null,handRoot=adopted&&overlay?new T.Group():null
  if(worldRoot){worldRoot.name='Dons · VFX compartilhado';batch.mesh.add(worldRoot)}
  if(handRoot){handRoot.name='Dons · VFX compartilhado 1P';overlay.mesh.add(handRoot)}
  const height=(x,z)=>game.field.height(x,z)
  const worldBudget={effects:64,particles:[512,1024,2048][quality],segments:[1536,3072,6144][quality],spheres:16,instances:128,near:16,far:120,height}
  const handBudget={effects:4,particles:128,segments:320,spheres:4,instances:elementalHandInstanceBudget,near:3,far:12}
  const worldFx=worldRoot?createVfx(worldRoot,worldBudget):null,handFx=handRoot?createVfx(handRoot,handBudget):null
  if(worldFx)worldFx.prepare([...Object.values(brasaTerminalRecipes),...Object.values(elementalRecipes.hands),...Object.values(elementalRecipes.idle),...Object.values(elementalRecipes.burst),...Object.values(elementalRecipes.impact),elementalRecipes.link,elementalRecipes.ward,...[7,8,9,11,12,13].map(elementalRecipes.wave)])
  handFx?.prepare([...Object.values(elementalRecipes.hands),...Object.values(elementalRecipes.idle)])
  const elemental=adopted?elementalPresenter({world:worldFx,overlay:handFx??worldFx,height}):null
  const adornment=adopted?handAdornmentPresenter(worldFx,handFx??worldFx):null
  const contextWorld=adopted?contextualPresenter(batch.mesh,quality,{height}):null
  const contextEye=adopted&&overlay?contextualPresenter(overlay.mesh,quality,{handOnly:true}):null
  const feedback=adopted?combatFeedbackPresenter(batch.mesh,overlay?.mesh,quality):null
  const worldFeedback=adopted?worldFeedbackPresenter(batch.mesh,quality):null
  const terminal=adopted?brasaTerminalPresenter(worldFx,height):null
  const rankPulse=adopted?rankPulsePresenter(batch.mesh):null,novaPulse=adopted?rankPulsePresenter(batch.mesh):null
  const rankHands=adopted&&eyePalm&&eyeSupport?rankHandsPresenter(viewmodel.scene,quality,{l:eyePalm,r:eyeSupport,primary:actionHands.magic}):null
  // The direct standalone native-renderer test host (no Game) retains the
  // independent Brasa proof. Production uses the complete ceremony adapter.
  const rankFire=!adopted&&!historicalFlight&&overlay?brasaFlightPresenter(overlay.mesh,quality):null
  let rankFireTime=null
  const receipts=adopted?sparkReceiptPresenter(worldFx):null,projectiles=adopted?projectileReceiptPresenter(worldFx):null,liveLinks=adopted?linkReceiptPresenter(worldFx):null
  const worldHands=adopted?vfxHands({l:palm,r:supportPalm,primary:actionHands.magic}):null
  const visibleHands=adopted&&eyePalm&&eyeSupport?vfxHands({l:eyePalm,r:eyeSupport,primary:actionHands.magic}):null
  const lossStats=s=>s?(s.droppedSegments??0)+(s.droppedEffects??0)+(s.droppedParticles??0)+(s.droppedCoverage??0)+(s.droppedSpheres??0)+(s.droppedInstances??0)+(s.droppedHalos??0):0
  const losses=fx=>lossStats(fx?.stats)
  let factoryTime=null,factoryElapsed=0
  let eyeMode = false
  // One moving light for the nearest bolt or impact, independent of population.
  const light = new T.PointLight(0xffffff, 0, 5)
  scene.add(light)
  const heldLight=adopted?new T.PointLight(0xffa34c,0,4.5,2):null
  if(heldLight){heldLight.name='Brasa · luz portátil';batch.mesh.add(heldLight)}
  const readyArmContact=createBrasaArmContact()
  let readyArmPressure=0
  const readyOrb=heldLight?brasaReadyOrb(batch.mesh,overlay?.mesh??batch.mesh,heldLight,overlayMagicLight):null
  const center = vector(),
    a = vector(),
    b = vector(),
    dir = vector(),
    axis = vector(),
    side = vector(),
    up = vector()
  const accents=spellHandEffects(), secondHand = vector(),
    hand = vector(),
    tail = vector()
  const trail = Array.from({ length: 10 }, () => ({ outer: vector(), inner: vector(), age: 1 }))
  const sparks = Array.from({ length: adopted?0:[260, 520, 920][quality] }, () => ({
    p: vector(),
    v: vector(),
    life: 0,
  }))
  const pulses = Array.from({ length: 16 }, () => ({ p: vector(), life: 0 }))
  const nova = vector()
  let cursor = 0,
    pulse = 0,
    novaTime = 0,
    novaRadius = 7,
    novaColor = ice,
    guard = 0,
    cut = 0
  function arc(origin, x, y, r, start, span, n, width, c, opacity) {
    a.copy(origin)
      .addScaledVector(x, r * Math.cos(start))
      .addScaledVector(y, r * Math.sin(start))
    for (let j = 1; j <= n; j++) {
      const t = start + (span * j) / n
      b.copy(origin)
        .addScaledVector(x, r * Math.cos(t))
        .addScaledVector(y, r * Math.sin(t))
      segment(a, b, width, c, opacity)
      a.copy(b)
    }
  }
  function crest(camera, r, c, t, intensity) {
    side.setFromMatrixColumn(camera.matrixWorld, 0)
    up.setFromMatrixColumn(camera.matrixWorld, 1)
    arc(center, side, up, r * 0.7, 0, tau, 40, r * 0.035, c, 0.49 * intensity)
    for (let j = 0; j < 3; j++) {
      const angle = t + (j * tau) / 3
      arc(center, side, up, r, angle, 1.58, 14, r * 0.044, c, 0.84 * intensity)
      for (const sign of [-1, 1]) {
        a.copy(center)
          .addScaledVector(side, r * 0.7 * Math.cos(angle + sign * 0.45))
          .addScaledVector(up, r * 0.7 * Math.sin(angle + sign * 0.45))
        b.copy(center)
          .addScaledVector(side, r * 1.16 * Math.cos(angle))
          .addScaledVector(up, r * 1.16 * Math.sin(angle))
        segment(a, b, r * 0.04, white, 0.76 * intensity)
      }
      point(b, r * 0.19, c, intensity)
    }
  }
  // All six stages share the existing spell batch and its depth test.
  function duelFX(g, m, t, camera) {
    const d = m.duel,
      exposed = d.exposed > g.time
    const tint = exposed ? holy : d.frost ? ice : palette.ward
    const pulse = 0.5 + 0.5 * Math.sin(4 * t)
    side.setFromMatrixColumn(camera.matrixWorld, 0)
    up.set(0, 1, 0)
    axis.set(m.x, g.eye(m) + 0.95, m.z)
    if (d.spec) {
      if ((d.cast || exposed)&&!worldFeedback?.has(m,'guardian')) {
        const k = d.cast ? Math.max(0, (d.cast.at - g.time) / 1.35) : 0
        const color = exposed ? holy : palette[m.tint]
        arc(axis, side, up, 0.32 + k, t, tau, 30, 0.045, color, 0.9)
        point(axis, 0.42 + (0.92 - k) * 0.65, color, 0.86)
      }
      return
    }
    const charge = d.pending ? Math.max(0, (d.pending.at - g.time) / 1.42) : 0
    if (d.frost) {
      // The crown separates into more spires with every fracture.
      const n = 4 + m.phase * 2
      if(!worldFeedback?.has(m,'frostCrown'))for (let i = 0; i < n; i++) {
        const w = t * 0.65 + (i * tau) / n
        a.set(Math.sin(w) * 0.58, 0, Math.cos(w) * 0.58).add(axis)
        b.copy(a).addScaledVector(up, (i % 2 ? 0.25 : 0.54) + pulse * 0.08)
        b.x += Math.sin(w) * 0.24
        b.z += Math.cos(w) * 0.24
        segment(a, b, 0.066, tint, 0.86)
        point(b, 0.17, white, 0.92)
      }
      for (const wave of d.rings) {
        if (g.time < wave.at) {
          center.set(wave.x, ground(g.field, wave.x, wave.z) + 0.22, wave.z)
          dir.set(1, 0, 0)
          tail.set(0, 0, 1)
          if(!worldFeedback?.has(wave,'frostWarning'))arc(center, dir, tail, 0.58 + (wave.at - g.time) * 0.63, t, tau, 36, 0.06, ice, 0.8)
          continue
        }
        if(worldFeedback?.has(wave,'frostWave'))continue
        const n = 24 + Math.floor(wave.r * 4)
        for (let j = 0; j <= n; j++) {
          const w = (j * tau) / n
          b.set(wave.x + Math.sin(w) * wave.r, 0, wave.z + Math.cos(w) * wave.r)
          b.y = ground(g.field, b.x, b.z) + 0.18
          if (j) segment(a, b, 0.135, ice, 0.99)
          if (j % 2 === 0) {
            tail.copy(b)
            tail.y += 0.18 + 0.23 * Math.abs(Math.sin(17 * w - t * 6))
            segment(b, tail, 0.052, white, 0.85)
          }
          a.copy(b)
        }
      }
    } else {
      if(!worldFeedback?.has(m,'echoPhase'))for (let i = 0; i < m.phase; i++) {
        const w = t * (i % 2 ? -1 : 1)
        arc(axis, side, up, 0.64 + i * 0.18, w, 5.35, 32, 0.033, tint, 0.82)
      }
      if (d.pending&&!worldFeedback?.has(m,'pending')) {
        arc(axis, side, up, 0.31 + charge * 1.3, -t, tau, 36, 0.07, white, 0.94)
        point(axis, 1.6 - charge, palette[d.pending.mark], 0.94)
      }
    }
    for (const node of d.nodes) {
      if (d.frost && node.used && !exposed) continue
      const c = node.used ? ice : holy
      center.set(node.x, ground(g.field, node.x, node.z) + 0.12, node.z)
      dir.set(1, 0, 0)
      tail.set(0, 0, 1)
      const nodeBase=worldFeedback?.has(node,'nodeBase')
      if(!nodeBase)arc(center, dir, tail, 0.83, t, tau, 32, 0.048, c, 0.9)
      a.copy(center)
      center.y += 1.17 + pulse * 0.12
      if(!nodeBase){segment(a, center, 0.024, c, 0.53)
      point(center, 0.86, c, 0.58)}
      if (d.frost) {
        // Interlocking links become taut when the player springs the trap.
        if(!worldFeedback?.has(node,'frostLinks'))for (let k = -1; k <= 1; k++) {
          tail.copy(center).addScaledVector(up, k * 0.38)
          dir.copy(side).multiplyScalar(k === 0 ? 0.6 : 1)
          arc(tail, dir, up, 0.29, t, tau, 16, 0.054, c, 0.95)
        }
      } else {
        if(!worldFeedback?.has(node,'nodeDiamond'))for (const s of [-1, 1]) {
          a.copy(center).addScaledVector(up, s * 0.83)
          for (const h of [-1, 1]) {
            b.copy(center).addScaledVector(side, h * 0.58)
            segment(a, b, 0.047, c, 0.96)
          }
          point(a, 0.25, white, 0.95)
        }
        arc(center, side, up, 0.35, t, tau, 28, 0.04, node.used ? holy : palette.ward, 0.97)
        if (d.pending && !node.used&&!worldFeedback?.has(node,'mirrorPending')) point(center, 1.48 - charge, palette[d.pending.mark], 1)
      }
      tail.set(m.x, g.eye(m) - 0.39, m.z)
      if (!worldFeedback?.has(node,'nodeLink')&&g.canSee(node, m)) {
        const active = node.used && exposed
        segment(center, tail, active ? 0.047 : 0.014, c, active ? 0.9 : 0.34)
        a.copy(center).lerp(tail, node.used ? t % 1 : 1 - (t % 1))
        point(a, 0.25, c, 0.9)
      }
    }
  }
  // The same world graph stays resident across the camera change and actual
  // shot arrival. Project authored viewmodel sockets into the live camera
  // basis, including the size of a tiny lateral reference at the focus.
  const brasaPoints=Object.fromEntries(['focus','l','r','tip','tip2','measure'].map(k=>[k,vector()]))
  function sampleBrasaPalms(palms,focus,projectionCamera,worldCamera){
    const p=brasaPoints
    p.focus.copy(focus);p.l.copy(palms.l);p.r.copy(palms.r)
    p.tip.copy(focus).add(a.set(.008,.102,0));p.tip2.copy(focus).add(a.set(-.036,.065,.009))
    let projection=1
    if(projectionCamera!==worldCamera){
      p.measure.setFromMatrixColumn(projectionCamera.matrixWorld,0).multiplyScalar(.01).add(focus)
      for(const point of Object.values(p))point.project(projectionCamera).unproject(worldCamera)
      projection=p.measure.distanceTo(p.focus)/.01
    }
    return {...p,projection}
  }
  function weapon(g, camera, t, dt, palm, blade, supportPalm, liveCamera,suppressHand=false,preview=false) {
    const player = rankReleaseActor(g.p,g.time)
    if (!player.hp || !hero.parent) {
      readyOrb?.hide()
      if(liveCamera&&adopted){elemental.sampleHands(player,{kind:null});contextWorld.clearHand();contextEye?.clearHand()}
      for (const sample of trail) sample.age = 1
      return
    }
    const casting = player.cast > 0
    const u = casting ? 1 - player.cast / player.castDuration : 0
    const charge = player.charge || Math.sin(Math.PI * u) * (player.heavy ? 1.55 : 1)
    const c = (casting && palette[player.castKind]) || palette[player.equipped] || fire
    // Both sockets are physical slots. Divina uses one dominant magic
    // hand policy; weapon grip remains its existing right slot.
    const primary=player.equipped!=='sword'?actionHands.magic:'l'
    const chosenPalm=primary==='r'&&supportPalm?supportPalm:palm
    const otherPalm=primary==='r'?palm:supportPalm
    hand.setFromMatrixPosition(chosenPalm.matrixWorld)
    center.copy(hand)
    const kind=casting?player.castKind:player.equipped
    const profile=readyOrb&&liveCamera?brasaGameplayInteraction(...spellState(player)):spellPresentation(...spellState(player))
    const interaction=handInteractionPhase({handInteraction:profile,
      magic:player.equipped!=='sword',armed:player.equipped==='sword',charge:player.charge||0,
      castPhase:u,casting,heavy:!!player.heavy})
    let adoptedHand=false
    if(adopted&&liveCamera){
      const first=camera!==liveCamera,ports=first?visibleHands:worldHands,ability=spellState(player)[0]
      const rank=casting?player.castRank:player.equippedRank,sublevel=casting?player.castSublevel:player.equippedSublevel
      const level=masteryVisualScale(rank,sublevel),heavy=casting?!!player.heavy:player.charge>0
      if(ports&&otherPalm){
        ports.update(interaction)
        adoptedHand=elemental.sampleHands(player,{state:interaction,sockets:ports.sockets,first,kind:ability,level,heavy})
        const owner=first?contextEye:contextWorld,other=first?contextWorld:contextEye
        other?.clearHand()
        if(owner&&contextualKinds.includes(ability)){
          secondHand.setFromMatrixPosition(otherPalm.matrixWorld)
          adoptedHand=owner.sampleHand(ability,{source:hand,support:secondHand,details:{rank,sublevel,heavy,charge:player.charge??0,gain:interaction?.gain??(casting?Math.sin(Math.PI*u):.35)}})
        }else owner?.clearHand()
      }else elemental.sampleHands(player,{kind:null})
    }
    // A custom profile owns the whole hand effect. The generic shared
    // effect below is exclusively for abilities that have no custom profile.
    if(readyOrb&&liveCamera){
      const gain=kind==='fire'&&player.equipped==='fire'&&!casting&&!suppressHand?brasaReadyGain(g.p):0
      if(gain>0){
        const level=masteryVisualScale(player.equippedRank,player.equippedSublevel)
        const held=readyOrb.palm({socket:chosenPalm,support:otherPalm,camera,worldCamera:liveCamera,gain,source:brasaReadySource(g.p),charge:player.charge||0,level,t,worldContact:readyArmPressure,worldObstruction:g.character?.toolOcclusion})
        if(held&&player.charge>0&&interaction?.charging&&otherPalm){
          secondHand.setFromMatrixPosition(otherPalm.matrixWorld)
          const palms=primary==='r'?{r:hand,l:secondHand}:{l:hand,r:secondHand}
          center.fromArray(readyOrb.held.local)
          // Preserve the existing heavy formation graph and its accepted
          // handoff, but the shared spherical core is the only visible core.
          brasaFlight.charge({...sampleBrasaPalms(palms,center,camera,liveCamera),level,gain:interaction.gain,phase:interaction.phase/interaction.profile.markers.prepared,externalCore:true})
        }
      }else readyOrb.hide()
      if(kind==='fire'&&casting&&player.castVariant==='hold'&&otherPalm&&!player.rankReleaseVisual){
        secondHand.setFromMatrixPosition(otherPalm.matrixWorld)
        const palms=primary==='r'?{r:hand,l:secondHand}:{l:hand,r:secondHand}
        brasaFlight.release(sampleBrasaPalms(palms,hand,camera,liveCamera))
      }
      // Only the sustained single orb owns Brasa hand visuals. Accepted
      // projectile and terminal graph keep all non-core effects.
      if(kind==='fire')return
    }
    if(profile && otherPalm && player.equipped!=='sword'){
      secondHand.setFromMatrixPosition(otherPalm.matrixWorld)
      const palms=primary==='r'?{r:hand,l:secondHand}:{l:hand,r:secondHand}
      handInteractionAnchor(interaction,palms,center)
      const level=masteryVisualScale(casting?player.castRank:player.equippedRank,casting?player.castSublevel:player.equippedSublevel)
      // PreviewHands (rank ceremony) deliberately does not submit live charge.
      const formation=preview?rankFire:liveCamera?brasaFlight:null
      const newCharge=formation&&kind==='fire'&&interaction?.charging&&player.charge>0&&!player.rankReleaseVisual
      if(newCharge)formation.charge({...sampleBrasaPalms(palms,center,camera,liveCamera??camera),level,gain:interaction.gain,phase:interaction.phase/interaction.profile.markers.prepared})
      if(brasaFlight&&liveCamera&&kind==='fire'&&!interaction?.charging&&casting&&player.castVariant==='hold'&&!player.rankReleaseVisual)
        brasaFlight.release(sampleBrasaPalms(palms,center,camera,liveCamera))
      const idleAdopted=adopted&&liveCamera&&kind==='fire'&&!newCharge&&(!interaction||interaction.gain<.005)&&adornment.idle(hand,camera!==liveCamera)
      if(!newCharge&&!adoptedHand&&!idleAdopted&&!suppressHand)accents.draw(kind,{state:interaction,palms,sockets:{l:palm,r:supportPalm},primary,masteryScale:level,
        anchor:center,t,point,segment})
      // One small reusable practical light on the viewmodel material gives
      // the glow a local response without creating new world lights.
      if(overlayMagicLight&&palm===eyePalm&&interaction){
        overlayMagicLight.position.copy(center);overlayMagicLight.color.copy(c)
        overlayMagicLight.intensity=(kind==='fire'?(interaction.charging?.10:0):kind==='ice'?.065:.035)*interaction.gain
      }
    }
    if (player.equipped !== 'sword' && !profile&&!adoptedHand&&!suppressHand) {
      point(hand, 0.061 + 0.045 * charge, c, 0.68)
      point(hand, 0.017 + 0.019 * charge, white, 1)
      point(hand, 0.126 + 0.09 * charge, c, 0.22)
      // Three interlaced paths orbit the actual palm socket.
      for (let i = 0; i < 3; i++) {
        const r = 0.021 + 0.016 * charge + 0.003 * i
        for (let j = 0; j <= 16; j++) {
          const w = t * (2 + i) + j * 0.26 + (i * tau) / 3
          b.set(Math.cos(w) * r, Math.sin(w) * r, Math.sin(w * 2 + i) * r * 0.64)
            .applyQuaternion(camera.quaternion)
            .add(hand)
          if (j) segment(a, b, 0.0028 + 0.002 * charge, c, 0.7)
          a.copy(b)
        }
        point(b, 0.006, white, 0.98)
      }
      for (let k = 0; k < 15; k++) {
        const age = (t * 0.92 + k * 0.618) % 1
        b.set(
          Math.cos(17 * k + t) * (0.009 + age * 0.023),
          age * 0.084,
          Math.sin(13 * k + t) * 0.02,
        ).add(hand)
        point(b, 0.0035 * (1 - age * 0.55), c, 1 - age)
      }
      if (charge > 0) crest(camera, 0.046 + charge * 0.092, c, t * 3, charge)
      if (player.charge) {
        side.setFromMatrixColumn(camera.matrixWorld, 0)
        up.setFromMatrixColumn(camera.matrixWorld, 1)
        arc(hand, side, up, 0.09 + 0.05 * charge, t * 4, tau * charge, 40, 0.006, white, 0.96)
        for (let i = 0; i < 18; i++) {
          const phase = (t * 1.55 + i * 0.618) % 1,
            theta = i * 2.4 + t * 3
          b.copy(hand)
            .addScaledVector(side, Math.cos(theta) * phase * 0.21)
            .addScaledVector(up, Math.sin(theta) * phase * 0.21)
          point(b, 0.015, c, 1 - phase)
        }
      }
    }
    if(player.equipped!=='sword'){guard=0;for(const sample of trail)sample.age=1}
    else guard = T.MathUtils.damp(guard, Number(player.shield), 20, dt)
    if (guard > 0.015&&!suppressHand) {
      center.set(0, 0.1, 0.046).applyMatrix4(blade.matrixWorld)
      if(!(adornment&&liveCamera&&adornment.guard(center,camera,guard,t,camera!==liveCamera)))crest(camera, 0.21 * guard, ice, t * 0.72, 0.8 * guard)
    }
    const strike = player.swing > 0 && player.equipped==='sword' ? 1 - player.swing / player.swingDuration : 0
    for (const sample of trail) sample.age += dt
    if ((!adopted||!liveCamera)&&!suppressHand&&strike > 0.22 && strike < 0.75 && dt > 0) {
      cut = (cut + 1) % trail.length
      const sample = trail[cut]
      sample.outer.set(0, 1.04, 0).applyMatrix4(blade.matrixWorld)
      sample.inner.set(0, 0.5, 0).applyMatrix4(blade.matrixWorld)
      sample.age = 0
    }
    if((!adopted||!liveCamera)&&!suppressHand)for (let j = 0; j < trail.length - 1; j++) {
      const k = (cut + trail.length - j) % trail.length
      const fresh = trail[k],
        old = trail[(k + trail.length - 1) % trail.length]
      if (old.age > 0.105 || fresh.outer.distanceToSquared(old.outer) > 2.5) break
      const f = 1 - old.age / 0.105
      segment(old.outer, fresh.outer, 0.06, holy, f * 0.65)
      segment(old.outer, fresh.outer, 0.016, white, f)
      for (let n = 1; n < 7; n++) {
        a.lerpVectors(old.outer, old.inner, n / 7)
        b.lerpVectors(fresh.outer, fresh.inner, n / 7)
        segment(a, b, 0.082, holy, f * (7 - n) * 0.052)
      }
    }
  }
  function projectile(shot, t, distance, rich, player, energy) {
    const c =
      shot.kind === 'enemy' && shot.from?.tint
        ? palette[shot.tint || shot.from.tint]
        : palette[shot.kind]
    dir.set(shot.vx, shot.vy, shot.vz).normalize()
    const age = 3.5 - shot.life
    const own = shot.from === player && shot.kind === 'fire'
    const size=own?masteryVisualScale(shot.rank,shot.sublevel):1
    // Draw from the palm along the simulated trajectory, including the brief
    // part of the flight inside the near plane. Physics remains authoritative.
    center.copy(shot)
    if (own && age < 0.075) center.lerp(hand, 1 - age / 0.075)
    const len = Math.min(shot.kind === 'enemy' ? 1.26 : 2.45, Math.max(0.01, age * 23))
    tail.copy(center).addScaledVector(dir, -len)
    if (own && age < 0.15) tail.copy(hand)
    // Exclusive replacement of the accepted player fire projectile in flight.
    // Charge, terminal impact and all other projectile families are unchanged.
    if(own&&brasaFlight){const core=readyOrb?.sample(shot,a.copy(shot),t)??false;if(core){center.copy(a);if(age<.15)tail.copy(center)}brasaFlight.sample(shot,center,tail,size,energy,{externalCore:core});return}
    if(projectiles){projectiles.sample(shot,center,tail,shot.kind==='enemy'?(shot.tint||shot.from?.tint||'enemy'):shot.kind,energy);return}
    point(center, (shot.heavy ? 1.16 : 0.45)*size, c, 0.63 * energy)
    point(center, 0.145*size, white, energy)
    segment(center, tail, 0.123*size, c, 0.78 * energy, 0.017)
    segment(center, tail, 0.048*size, white, 0.86 * energy, 0.003)
    if (!rich || distance > 32 * 32) return
    axis.set(Math.abs(dir.y) > 0.9 ? 1 : 0, Math.abs(dir.y) > 0.9 ? 0 : 1, 0)
    side.crossVectors(dir, axis).normalize()
    up.crossVectors(side, dir)
    const steps = distance < 16 * 16 ? 12 : 6
    for (let j = 0; j < 2; j++) {
      a.copy(center)
      for (let k = 1; k <= steps; k++) {
        const u = k / steps,
          angle = t * 13 + u * 8 + j * Math.PI,
          r = 0.128 * size * Math.sin(u * Math.PI)
        b.lerpVectors(center, tail, u)
          .addScaledVector(side, Math.cos(angle) * r)
          .addScaledVector(up, Math.sin(angle) * r)
        segment(a, b, 0.038 * (1 - u) + 0.008, c, (0.82 - u * 0.5) * energy)
        a.copy(b)
      }
    }
  }
  function drawNova(field,origin,radius,color,remaining){
        const f = remaining / 0.52,
          r = radius * (1 - f * f)
        // Follow the terrain all the way around the expanding front.
        for (let j = 0; j <= 96; j++) {
          const angle = (tau * j) / 96
          b.set(origin.x + r * Math.cos(angle), 0, origin.z + r * Math.sin(angle))
          b.y = ground(field, b.x, b.z) + 0.13
          if (j) segment(a, b, 0.17, color, f)
          a.copy(b)
          if (j % 3 === 0) {
            center.copy(b)
            center.y += f * (0.4 + Math.sin(j * 57) ** 2)
            segment(b, center, 0.103, white, f, 0.008)
          }
        }
  }
  return {
    stats: batch.stats,
    get brasaFlightStats(){return brasaFlight?.stats??null},
    get presentationSegments(){return batch.stats.count+(brasaFlight?.segments??0)+(worldFx?.stats.segments??0)+(handFx?.stats.segments??0)+(contextWorld?.stats.segments??0)+(contextEye?.stats.segments??0)+(feedback?.segments??0)+(worldFeedback?.stats.segments??0)+(rankPulse?.stats.segments??0)+(novaPulse?.stats.segments??0)},
    get presentationDropped(){return batch.stats.dropped+(brasaFlight?.dropped??0)+losses(worldFx)+losses(handFx)+(feedback?.dropped??0)+lossStats(worldFeedback?.stats)+lossStats(contextWorld?.stats)+lossStats(contextEye?.stats)+lossStats(rankPulse?.stats)+lossStats(novaPulse?.stats)},
    get presentationCapacity(){return batch.stats.capacity+(brasaFlight?.segmentCapacity??0)+(adopted?worldBudget.segments+(handFx?handBudget.segments:0)+(feedback?.capacity??0)+(contextWorld?.stats.segmentCapacity??0)+(contextEye?.stats.segmentCapacity??0)+[4096,8192,12288][quality]+258:0)},
    get vfxAdoptionStats(){return adopted?{world:{...worldFx.stats},hand:handFx?{...handFx.stats}:null,elemental:elemental.inspect(),adornment:adornment.stats,context:contextWorld.stats,contextEye:contextEye?.stats,worldFeedback:worldFeedback.stats,combat:feedback.stats,terminal:terminal.stats,receipts:receipts.stats,projectiles:projectiles.stats,links:liveLinks.stats,rank:rankHands?.stats,rankPulse:rankPulse.stats,novaPulse:novaPulse.stats}:null},
    inspectContextLink(link){return contextWorld?.inspectLink(link)}, inspectContextEvent(event){return contextWorld?.inspectEvent(event)}, inspectContextHand(){return contextEye?.inspectHand()??contextWorld?.inspectHand()},
    inspectBrasaFlight(shot){return brasaFlight?.inspect(shot)??null},
    inspectBrasaCharge(){return brasaFlight?.inspectCharge()??null},
    inspectBrasaPreview(){return rankFire?.inspectCharge()??null},
    get legacyOverlaySegments(){return overlay?.stats.count??0},
    // Exactly the normal hand renderer, actual sockets/profile and the
    // existing viewmodel batch; no projectile/area/world particle renderer.
    previewHands(actor,t,camera=viewmodel?.camera){
      if(!overlay||!viewmodel?.active||!eyePalm||!eyeBlade)return {count:0}
      overlay.begin()
      if(overlayMagicLight)overlayMagicLight.intensity=0
      ;({point,segment}=overlay)
      let preview
      if(rankHands)preview=rankHands.sample(actor,t,camera)
      if(rankFire){if(rankFireTime!==null&&t<rankFireTime)rankFire.reset();rankFire.begin(t);rankFireTime=t}
      weapon({p:actor,time:0},camera,t,0,eyePalm,eyeBlade,eyeSupport,undefined,!!rankHands,!!rankFire)
      rankFire?.end(camera.position)
      overlay.end()
      ;({point,segment}=batch)
      return rankHands?preview:rankFire?.inspectCharge()?{...overlay.stats,count:rankFire.segments,dropped:rankFire.dropped,graph:true}:overlay.stats
    },
    endRankPreview(){rankHands?.reset();rankPulse?.reset();rankFire?.reset();rankFireTime=null},
    get bloodStats(){return feedback?.bloodStats??bloodBatch?.stats??{count:0,capacity:0}},
    worldLight: light,
    inspectBrasaReady(){return readyOrb?.held??null},inspectBrasaOrb(shot){return readyOrb?.inspect(shot)??null},get brasaReadyLight(){return heldLight},
    rebaseZ(offset) { for (const s of sparks) s.p.z+=offset; for(const p of pulses)p.p.z+=offset; for(const t of trail){t.outer.z+=offset;t.inner.z+=offset} nova.z+=offset;light.position.z+=offset;if(heldLight)heldLight.position.z+=offset;readyOrb?.rebaseZ(offset);brasaFlight?.rebaseZ(offset);elemental?.rebaseZ(offset);adornment?.rebaseZ(offset);contextWorld?.rebaseZ(offset);worldFeedback?.rebaseZ(offset);feedback?.rebaseZ(offset);receipts?.rebaseZ(offset);terminal?.rebaseZ(offset);projectiles?.rebaseZ(offset);liveLinks?.rebaseZ(offset);worldFx?.rebase({x:0,y:0,z:offset}) },
    dispose() { readyOrb?.dispose();heldLight?.removeFromParent();heldLight?.dispose();rankFire?.dispose();rankHands?.dispose();rankPulse?.dispose();novaPulse?.dispose();brasaFlight?.dispose();elemental?.dispose();adornment?.dispose();contextWorld?.dispose();contextEye?.dispose();worldFeedback?.dispose();feedback?.dispose();terminal?.dispose();receipts?.dispose();projectiles?.dispose();liveLinks?.dispose();worldFx?.dispose();handFx?.dispose();worldRoot?.removeFromParent();handRoot?.removeFromParent();overlayMagicLight?.removeFromParent(); if (overlay) {overlay.mesh.removeFromParent(); overlay.mesh.geometry?.dispose(); overlay.mesh.material?.dispose()} },
    reset() {
      readyOrb?.reset();rankFire?.reset();rankFireTime=null;rankHands?.reset();rankPulse?.reset();novaPulse?.reset();brasaFlight?.reset()
      elemental?.reset();adornment?.reset();contextWorld?.reset();contextEye?.reset();worldFeedback?.reset();feedback?.reset();terminal?.reset();receipts?.reset();projectiles?.reset();liveLinks?.reset();worldFx?.reset();handFx?.reset();factoryTime=null;factoryElapsed=0
      for (const s of sparks) s.life = 0
      for (const p of pulses) p.life = 0
      novaTime = guard = light.intensity = 0
      if(overlayMagicLight)overlayMagicLight.intensity=0
      for (const sample of trail) sample.age = 1
      batch.begin()
      batch.end()
      bloodBatch?.begin()
      bloodBatch?.end()
      if(bloodBatch)bloodBatch.mesh.visible=false
      overlay?.begin()
      overlay?.end()
    },
    burst(p) {
      if(adopted&&((p.presentation?.kind==='ice'&&elemental.nova(p))||(p.presentation?.kind==='gust'&&contextWorld.acceptNova(p,p.presentation))))return
      novaColor = palette[p.kind] || ice
      nova.set(p.x, 0, p.z)
      novaTime = 0.52
      novaRadius = p.radius ?? 7
    },
    sparks(field, data) {
      const {kind,n,strength,direction}=data,at=data.contact?.target??data.at
      if(adopted){
        // blood used its own RNG; every other existing receipt consumed four
        // global draws per particle synchronously, even a duplicate terminal.
        if(kind==='blood'){feedback.accept(data);return}
        const seed=receiptSeed(n)
        const hit=at.from&&at.vy!==undefined,y=hit?at.y:ground(field,at.x,at.z)+(at.y||0)+(at.boss?2:1)
        if(hit||n>=28){const p=pulses[pulse++%pulses.length];p.p.set(at.x,y,at.z);p.color=palette[kind];p.life=.29}
        if(feedback.accept(data)||terminal.accept(data,game.p,seed)||elemental.contact(data,game.p,game.time,seed)||
          (data.presentation&&elemental.release(data,game.p,seed))||
          (data.presentation&&contextWorld.acceptSpark(data,game.p,data.presentation,seed))||receipts.accept(data,at,field,seed))return
        return // no second emitter on an accepted or invalid receipt
      }
      if(kind==='blood'){
        for(let k=0;k<Math.min(10,n);k++){
          const s=sparks[cursor++%sparks.length], spread=.45+bloodRandom()*.6
          const speed=.7+strength*1.25+bloodRandom()*.45
          s.p.set(at.x,at.y,at.z)
          // Move out from the source-facing surface, not into the camera
          // or along a screen-space spray. Scatter has a small finite cone.
          s.v.set(-(direction?.x??0)*speed+(bloodRandom()-.5)*spread,
            -(direction?.y??0)*speed*.3+.2+bloodRandom()*.62,
            -(direction?.z??0)*speed+(bloodRandom()-.5)*spread)
          s.life=s.duration=.18+bloodRandom()*.16
          s.radius=.008+bloodRandom()*.007
          s.color=bloodColor;s.blood=true
        }
        return
      }
      const hit = at.from && at.vy !== undefined
      const y = hit ? at.y : ground(field, at.x, at.z) + (at.y || 0) + (at.boss ? 2 : 1)
      const color = palette[kind]
      if (hit || n >= 28) {
        const p = pulses[pulse++ % pulses.length]
        p.p.set(at.x, y, at.z)
        p.color = color
        p.life = 0.29
      }
      for (let k = 0; k < n; k++) {
        const s = sparks[cursor++ % sparks.length]
        const w = Math.random() * tau,
          r = 1 + Math.random() * 4
        s.p.set(at.x, y, at.z)
        s.v.set(Math.cos(w) * r, Math.random() * 6 - 1, Math.sin(w) * r)
        s.life = s.duration = 0.23 + Math.random() * 0.53
        s.color = color
        s.blood = false
      }
    },
    draw(g, camera, t, dt, motion=true, entryWave=null,ceremony=false) {
      if(!ceremony&&rankFireTime!==null){rankFire?.reset();rankFireTime=null}
      batch.begin()
      bloodBatch?.begin()
      overlay?.begin()
      if(overlayMagicLight)overlayMagicLight.intensity=0
      const first = !!(viewmodel?.active && eyePalm && eyeBlade)
      if (first !== eyeMode) {
        for (const sample of trail) sample.age = 1
        eyeMode = first
      }
      if(readyOrb)sampleBrasaReady(g);readyOrb?.begin(g,!ceremony);if(ceremony)readyOrb?.hide();brasaFlight?.begin(g.time)
      readyArmPressure=0
      if(first&&readyOrb&&!ceremony){
        const casting=g.p.cast>0&&g.p.castKind==='fire'
        if(g.p.equipped==='fire'||casting)readyArmPressure=readyArmContact(viewmodel,camera,g.character?.toolOcclusion,1,{charge:g.p.charge||0,both:!!g.p.charge||(casting&&g.p.castVariant==='hold')})
      }
      if(adopted){
        factoryElapsed=factoryTime===null?0:Math.max(0,Math.min(1,g.time-factoryTime));factoryTime=g.time
        elemental.begin(g.time);adornment.begin();contextWorld.begin(g.time);contextEye?.begin(g.time);feedback.begin(g.time,first,motion);feedback.sampleBlade(g.p,first?eyeBlade:blade);projectiles.begin();liveLinks.begin()
      }
      if (first) {
        ({point, segment} = overlay)
        weapon(g, viewmodel.camera, t, dt, eyePalm, eyeBlade, eyeSupport,ceremony?undefined:camera,ceremony)
        // Projection only: effects originate on the visible palm. The actual
        // projectile and hit coordinates still come from the simulation.
        hand.project(viewmodel.camera).unproject(camera)
        overlay.end()
        ;({point, segment} = batch)
      } else {
        weapon(g, camera, t, dt, palm, blade, supportPalm,ceremony?undefined:camera,ceremony)
        overlay?.end()
      }
      if(adopted&&ceremony){brasaFlight?.hideCharge();elemental.hideHand();adornment.hideHand();contextWorld.hideHand();contextEye?.hideHand()}
      worldFeedback?.draw(g,camera,t,dt,hand)
      for (const link of g.links)
        if (link && link.until > g.time) {
          const k = (link.until - g.time) / 0.36
          const color = palette[link.kind]
          tail.copy(link)
          const start = link.origin || hand
          if(adopted){
            if(link.presentation?.kind===link.kind&&(elemental.sampleLink(link,hand,g.time)||contextWorld.sampleLink(link,{source:hand,mobs:g.mobs,eye:m=>g.eye(m),details:link.presentation})))continue
            liveLinks.sample(link,start,g.time);continue
          }
          if(link.kind==='pull'&&!link.origin){
            if(pullLinkEndpoint(link,g.mobs,m=>g.eye(m),tail))accents.tether({start,end:tail,time:g.time,until:link.until,t,point,segment})
            continue
          }
          if (link.kind === 'bolt') {
            a.copy(start)
            for (let i = 1; i <= 18; i++) {
              const u = i / 18,
                noise = Math.sin(Math.PI * u) * 0.37
              b.lerpVectors(start, tail, u)
              b.x += Math.sin(i * 52 + t * 70) * noise
              b.y += Math.cos(i * 29 + t * 65) * noise
              segment(a, b, 0.18, color, k)
              segment(a, b, 0.045, white, k)
              a.copy(b)
            }
            continue
          }
          segment(start, tail, 0.045, white, k)
          for (let j = 0; j < 2; j++) {
            a.copy(start)
            for (let i = 1; i <= 24; i++) {
              const u = i / 24,
                w = t * 19 + u * 13 + j * Math.PI
              b.lerpVectors(start, tail, u)
              const radius = Math.sin(Math.PI * u) * 0.18 * k
              b.x += Math.cos(w) * radius
              b.y += Math.sin(w) * radius
              b.z += Math.cos(w) * radius
              segment(a, b, 0.085, color, k)
              a.copy(b)
            }
          }
        }
      const wardAdopted=adopted&&elemental.sampleWard(g.p,g.eye(g.p),g.time)
      if (g.p.wardUntil > g.time&&!wardAdopted) {
        const p = g.p,
          fade = Math.min(1, (p.wardUntil - g.time) * 2)
        side.set(1, 0, 0)
        up.set(0, 0, 1)
        for (let j = 0; j < 3; j++) {
          center.set(p.x, g.eye(p) - 1.3 + j * 0.57 + Math.sin(t * 4 + j) * 0.09, p.z)
          arc(center, side, up, 1.42, t * 2 + j * 2.1, 4.4, 30, 0.039, palette.ward, fade * 0.8)
        }
      }
      if (g.trial?.memory&&!worldFeedback) {
        const m = g.trial.memory
        center.set(m.x, ground(g.field, m.x, m.z) + 1.36 + Math.sin(t * 3) * 0.14, m.z)
        if(!worldFeedback?.has(m,'memoryCore')){point(center, 1.56, holy, 0.64)
        point(center, 0.33, white, 1)}
        side.setFromMatrixColumn(camera.matrixWorld, 0)
        up.setFromMatrixColumn(camera.matrixWorld, 1)
        if(!worldFeedback?.has(m,'memoryArc'))arc(center, side, up, 0.36, t * 2, 5.3, 36, 0.029, holy, 0.85)
        if (!worldFeedback?.has(m,'memoryLink')&&Math.hypot(m.x - g.p.x, m.z - g.p.z) < 6) segment(center, hand, 0.019, holy, 0.7)
      }
      for (const m of g.mobs) {
        if (m.hp > 0 && m.duel?.started&&!worldFeedback) duelFX(g, m, t, camera)
        if (m.hp > 0 && m.aegis > g.time&&!worldFeedback) {
          center.set(m.x, g.eye(m) - 0.44, m.z)
          side.set(1, 0, 0)
          up.set(0, 0, 1)
          for (let i = 0; i < 3; i++) {
            arc(center, side, up, 0.87, t * 4 + i * 2, 4, 22, 0.05, palette.ward, 0.86)
            center.y += 0.29
          }
        }
        // Upright creature cast uses its pose and the single actual projectile,
        // not the legacy whole-body warning ring. Other attacks retain it.
        if (m.hp > 0 && m.wind > 0 && !['rise','cast','return'].includes(m.postureFrame?.state)&&!worldFeedback) {
          center.set(m.x, g.eye(m) + 0.24, m.z)
          side.setFromMatrixColumn(camera.matrixWorld, 0)
          up.setFromMatrixColumn(camera.matrixWorld, 1)
          arc(
            center,
            side,
            up,
            0.16 + m.wind * 0.38,
            t * 5,
            tau,
            24,
            0.034,
            palette[m.tint] || palette.enemy,
            0.88,
          )
        }
        if (m.hp <= 0 || !(m.frozenUntil > g.time || m.boundUntil > g.time)||worldFeedback) continue
        const frozen = m.frozenUntil > g.time
        center.set(m.x, g.eye(m) - 0.3, m.z)
        side.set(1, 0, 0)
        up.set(0, 0, 1)
        arc(center, side, up, m.r + 0.26, t * 3, 5.5, 20, 0.057, frozen ? ice : palette.pull, 0.85)
      }
      let nearest = Infinity
      light.intensity = 0
      if (g.p.charge > 0&&!readyOrb?.held) {
        const primary=actionHands.magic==='r'&&supportPalm?'r':'l'
        light.position.setFromMatrixPosition((primary==='r'?supportPalm:palm).matrixWorld)
        const profile=spellPresentation(g.p.equipped,g.p.equippedRank,'hold')
        if(profile && supportPalm){
          const state=handInteractionPhase({handInteraction:profile,magic:true,charge:g.p.charge})
          secondHand.setFromMatrixPosition((primary==='r'?palm:supportPalm).matrixWorld)
          const palms=primary==='r'?{r:light.position,l:secondHand}:{l:light.position,r:secondHand}
          handInteractionAnchor(state,palms,light.position)
        }
        light.color.copy(palette[g.p.equipped])
        light.intensity = 2 * g.p.charge
      }
      // Prioritise cores over detail when large volleys exhaust the budget.
      const rich = g.shots.length * 28 < batch.stats.capacity - 1200
      const energy = Math.min(1, Math.pow(32 / Math.max(1, g.shots.length), 0.72))
      for (const shot of g.shots) {
        const distance = camera.position.distanceToSquared(shot)
        projectile(shot, t, distance, rich, g.p, energy)
        if (distance < nearest) {
          nearest = distance
          light.position.copy(center)
          light.color.copy(palette[shot.kind])
          light.intensity = 5
        }
      }
      brasaFlight?.end(camera.position)
      if(adopted){projectiles.end();liveLinks.end();elemental.end();adornment.end();contextWorld.end(camera.position);contextEye?.end(viewmodel?.camera.position);feedback.end(camera.position,viewmodel?.camera.position);receipts.update(camera);terminal.end();if(worldFx.stats.effects||worldFx.stats.particles)worldFx.update(factoryElapsed,camera.position);if(handFx&&(handFx.stats.effects||handFx.stats.particles))handFx.update(factoryElapsed,viewmodel?.camera.position)}
      for (const s of sparks) {
        if (s.life <= 0 || (s.life -= dt) <= 0) continue
        s.v.y -= dt * 9
        s.p.addScaledVector(s.v, dt)
        if(s.blood){
          if(!motion){s.life=0;continue}
          a.copy(s.p).addScaledVector(s.v,-.018)
          bloodBatch.segment(s.p,a,s.radius,s.color,.78*(s.life/s.duration),s.radius*.52)
        }else{
          a.copy(s.p).addScaledVector(s.v, -0.026)
          segment(s.p, a, 0.022, s.color, (s.life / s.duration) * Math.sqrt(energy), 0.005)
        }
      }
      side.setFromMatrixColumn(camera.matrixWorld, 0)
      up.setFromMatrixColumn(camera.matrixWorld, 1)
      for (const p of pulses) {
        if (p.life <= 0 || (p.life -= dt) <= 0) continue
        const f = p.life / 0.29,
          intensity = f * Math.sqrt(energy)
        if(!adopted){point(p.p, 1.48 * f, p.color, 0.93 * intensity)
        point(p.p, 0.51 * f, white, intensity)
        arc(p.p, side, up, 0.15 + 1.06 * (1 - f * f), 0, tau, 36, 0.063 * f, p.color, intensity)}
        if (p.p.distanceToSquared(camera.position) < nearest) {
          nearest = p.p.distanceToSquared(camera.position)
          light.position.copy(p.p)
          light.color.copy(p.color)
          light.intensity = f * 19
        }
      }
      if(novaTime>0){novaTime=Math.max(0,novaTime-dt);if(novaPulse)novaPulse.sample(g.field,nova,novaRadius,novaColor,novaTime);else drawNova(g.field,nova,novaRadius,novaColor,novaTime)}else novaPulse?.reset()
      if(entryWave){if(rankPulse)rankPulse.sample(g.field,g.p,entryWave.radius,entryWave.color??palette.gust,entryWave.remaining);else drawNova(g.field,g.p,entryWave.radius,entryWave.color??palette.gust,entryWave.remaining)}else rankPulse?.reset()
      batch.end()
      bloodBatch?.end()
      if(bloodBatch)bloodBatch.mesh.visible=bloodBatch.stats.count>0
    },
  }
}
