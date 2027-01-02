import {reserveCampaignIncomingPadding} from './campaign-bridge-lights.js'
import {campaignLinkFor} from './campaign-bridge-layout.js'
import {production} from './adventure-content.js'
import {campaignOpticalProfile} from './settings.js'
import { monitor, sweepCamera, createCameraChargeTension } from '@travessia/engine'
import {chargeCameraProfiles,chargeCameraState} from './charge-camera.js'
import {surfaceCameraProfiles,terrainSlopeCameraProfile,terrainStabilityProfile,terrainStabilityRequested} from './surface-camera.js'
import { Display, invalidateReflections, followCamera, createCameraGait, createCameraSlope, createCameraTerrainStability, projectedAreaMarker, createAreaMarkerLayer, withAtmosphereVisibility, enableLayeredAtmosphere } from '@travessia/engine/graphics'
import { gameSpec } from '../game.js'
import { isDamageImpact } from './player-impact.js'
import { createPlayerCameraImpact } from './player-camera-impact.js'
import * as T from '@travessia/engine/three'
import { Art, dispose } from './arte.js'
import { makeLevel } from './cenarios.js'
import {resolveCloudDetail,setSceneCloudDetail,DEFAULT_CLOUD_PREFERENCE} from '@travessia/engine/spatial-sky'
import { Cast } from './elenco.js'
import { angle, ground, clamp, turn } from './mundo.js'
import { magicEffects } from './magia.js'
import { createStormVisuals } from './storm-visuals.js'
import { opticalTargets } from './optical-targets.js'
import { rankPreviewActor,rankFogProfile } from './rank-vignette.js'
import {riverLoopFog} from './river-loop.js'
import {workshopView} from './open-workshop.js'
const smooth = (x) => x * x * (3 - 2 * x)
// Project the warning footprint once. Scaling it as the attack charges
// would lift the outer edge off slopes and submerge it on river banks.
const warningColors = { fire: 0xff3916, bolt: 0x839dff, pull: 0x41f7bd, drain: 0xff346c }
function warning(field, attack) {
  return projectedAreaMarker(field,{
    x:attack.x,z:attack.z,radius:attack.r,
    color:warningColors[attack.colour] ??
      (attack.fissure ? 0x3acbff : attack.imprint ? 0xce6eff : 0xff3916),
  })
}

export class View {
  constructor(canvas, tex, settings) {
    this.tex = tex
    this.settings = settings
    this.display = Display.forGame(canvas, gameSpec, {...settings,opticalProfile:campaignOpticalProfile(gameSpec.visuals,settings)})
    this.gl = this.display.gl
    this.cam = this.display.cam
    this.follow = followCamera(this.cam, gameSpec.camera)
    // Directional impact and first-person gait are on by default. The explicit
    // query opt-outs disable cosmetics only; accepted hits still disturb aim.
    this.directionalImpact = new URLSearchParams(globalThis.location?.search).get('cameraImpact') !== '0'
    this.playerImpact = createPlayerCameraImpact()
    this.chargeTension=createCameraChargeTension(chargeCameraProfiles)
    // Test A/B only; production follows existing reduced-motion setting.
    this.chargeCameraEnabled=!(typeof __TEST__!=='undefined'&&__TEST__&&new URLSearchParams(globalThis.location?.search).get('cameraCharge')==='0')
    this.cinematicGait = new URLSearchParams(globalThis.location?.search).get('cameraWalk') !== '0'
    // Approved material-specific presentation. Baseline A/B opt-out is test-only.
    this.surfaceCameraEnabled=!(typeof __TEST__!=='undefined'&&__TEST__&&new URLSearchParams(globalThis.location?.search).get('cameraSurface')==='0')
    this.cameraGait = createCameraGait({walkSpeed:gameSpec.rules.walk,runSpeed:gameSpec.rules.sprint,
      surfaceProfiles:this.surfaceCameraEnabled?surfaceCameraProfiles:undefined})
    this.cameraSlopeEnabled=!(typeof __TEST__!=='undefined'&&__TEST__&&new URLSearchParams(globalThis.location?.search).get('cameraSlope')==='0')
    this.cameraSlope=createCameraSlope({walkSpeed:gameSpec.rules.walk,...terrainSlopeCameraProfile})
    // Approved Divina default; explicit 0 provides the same legacy comparison.
    this.terrainStabilityEnabled=terrainStabilityRequested(globalThis.location?.search)
    this.terrainStability=this.terrainStabilityEnabled?createCameraTerrainStability(terrainStabilityProfile):null
    this.resize()
  }
  resize() {
    this.display.resize(this.settings.quality)
  }
  // Only the actual pause/menu path calls this. Never reconstruct the world
  // at a bridge handoff; both the current and staged scenes retain ownership.
  applyCloudPreference(){
    if(!this.scene||this.game?.connection?.active)return false
    const preference=this.settings.cloudDetail??DEFAULT_CLOUD_PREFERENCE,tier=resolveCloudDetail(this.settings.quality,preference)
    if(this.builtCloudDetail===preference&&this.builtCloudTier===tier)return false
    const changed=setSceneCloudDetail(this.scene,tier)
    this.campaignBridge?.applyCloudDetail?.(tier)
    this.builtCloudDetail=preference
    this.builtCloudTier=tier
    return changed
  }
  build(g, deferred = false) {
    this.endRankVignette()
    this.stormVisual?.dispose();this.stormVisual=null
    g.cameraSlopeEnabled=this.cameraSlopeEnabled
    g.cameraSupport=null
    this.playerImpact.reset()
    this.chargeTension.reset()
    this.cameraGait.reset()
    this.cameraSlope.reset()
    this.terrainStability?.reset()
    // A retry keeps the world, shaders, terrain and actor pools resident.
    if (
      this.game === g &&
      this.builtField === g.field &&
      this.builtQuality === this.settings.quality &&
      this.builtCloudDetail === (this.settings.cloudDetail??DEFAULT_CLOUD_PREFERENCE) &&
      (this.builtMossHabitat??null)===(g.mossHabitat??null) &&
      ((this.builtForestVisit??null)===(g.forestVisit??null)||!!(g.forestVisit&&this.animateLevel?.rebindForest?.(g.forestVisit,g.environment)))
    ) {
      invalidateReflections(this.scene)
      this.builtForestVisit=g.forestVisit??null
      this.builtMossHabitat=g.mossHabitat??null
      this.cast.pool.rebind(this.cast.hero, g.p)
      this.cast.friends.forEach((slot, i) => this.cast.pool.rebind(slot, g.friends[i]))
      this.magic.reset()
      this.animateLevel?.torchSmoke?.reset()
      this.follow.reset()
      return
    }
    this.builtField = g.field
    this.builtForestVisit = g.forestVisit??null
    this.builtMossHabitat = g.mossHabitat??null
    this.builtQuality = this.settings.quality
    this.builtCloudDetail = this.settings.cloudDetail??DEFAULT_CLOUD_PREFERENCE
    this.builtCloudTier = resolveCloudDetail(this.settings.quality,this.builtCloudDetail)
    const shared = new Set([
      this.tex.sky,
      this.tex.light,
      ...this.tex.tiles,
      ...Object.values(this.tex.plants).map((a) => a.tex),
      ...this.tex.armor,
    ])
    if(g.voxelPreview){g.voxelPreview.dispose();g.voxelPreview=null}
    if (this.scene) {
      this.workshop?.dispose()
      this.warnings?.clear()
      this.magic.dispose()
      this.animateLevel?.torchSmoke?.dispose()
      this.cast.restore()
      dispose(this.scene, shared)
    }
    this.game = g
    const scene = (this.scene = new T.Scene()),
      art = (this.art = new Art(this.tex))
    if(g.voxelMode&&!g.researchRuntime)throw Error('Visita voxel sem capacidade de pesquisa.')
    this.animateLevel = g.voxelMode?g.researchRuntime.makeVoxelPreview(scene, art, g, this.settings.quality, {mountSelvaArt:g.researchRuntime.mountSelvaVoxelArt}):makeLevel(scene, art, g, this.settings.quality,this.settings.cloudDetail??DEFAULT_CLOUD_PREFERENCE)
    // Directly opened chapter: if the staged destination has its own
    // outgoing reserve, match that real light census in the current prime.
    // Do not add a second pair to the staged destination; its live incoming
    // bridge already supplies those lights upon rebase.
    const outgoing=campaignLinkFor(g.i)
    if(!g.voxelMode&&g.connectionMouth===-1&&!g.data.free&&outgoing&&campaignLinkFor(outgoing.to))
      reserveCampaignIncomingPadding(scene)
    enableLayeredAtmosphere(scene)
    this.follow.reset()
    this.cast = new Cast(scene, art, g)
    this.workshop=g.open?workshopView(scene,g.open):null
    this.age = 0
    this.warnings = createAreaMarkerLayer(()=>this.scene)
    this.magic = magicEffects(scene, this.cast.hero.group, this.settings.quality, this.cast.hero.run.viewmodel,{game:g})
    const jobs = this.cast.preparation()
    jobs.push(() => {
      this.cast.warm(this.display)
      this.animateLevel.daylight?.invalidate()
    })
    if (deferred) return jobs
    for (const job of jobs) job()
  }
  applyBody(recipe){
    this.cast.replaceHero(recipe)
    this.magic.dispose()
    this.magic=magicEffects(this.scene,this.cast.hero.group,this.settings.quality,this.cast.hero.run.viewmodel,{game:this.game})
    this.game.data.bodyRecipe=recipe
    this.game.save()
    this.draw(.016,null)
  }
  sparks(data) {
    if (data.kind === 'blood' && !this.settings.motion) return
    // Accepted semantic contact selects the existing world-space target.
    // Legacy direct presentation events still use their authored position.
    this.magic.sparks(this.game.field, data)
  }
  burst(p) {
    this.magic.burst(p)
  }
  effects(dt) {
    const g = this.game
    this.warnings.sync(g.warnings,{
      create:item=>warning(g.field,item),
      progress:item=>1-item.life/(item.colour?1.35+item.delay:1.65),
    })
    if(this.stormVisual&&(this.stormVisual.scene!==this.scene||g.i!==2)){this.stormVisual.dispose();this.stormVisual=null}
    if(g.i===2&&g.stormPresentation&&!this.stormVisual)this.stormVisual=createStormVisuals(this.scene)
    this.stormVisual?.update(g,this.cam)
    this.magic.draw(g, this.cam, this.age, dt, this.settings.motion)
    monitor.mark('projéteis: visual')
  }
  camera(dt, film) {
    const g = this.game,
      p = g.p,
      cam = this.cam,
      i = g.i
    const pos = (x, y, z) => new T.Vector3(x, y + ground(g.field, x, z), z)
    this.outside = !!film
    let fov = this.settings.fov
    const events = g.playerImpacts?.splice(0) ?? []
    if (film || !this.settings.motion || !this.directionalImpact) this.playerImpact.reset()
    else for (const event of events) if(!isDamageImpact(event.type))
      this.playerImpact.impulse(event.direction,event.strength)
    const effective=g.effectiveAim?.()??{yaw:p.yaw,pitch:p.pitch,roll:0}
    const impact=this.playerImpact.update(dt,
      !film?g.hitFocus?.sample():null,effective,this.settings.motion&&this.directionalImpact)
    const tension=this.chargeTension.update(dt,chargeCameraState(g,events,
      this.chargeCameraEnabled&&!film&&this.settings.motion&&this.directionalImpact))
    if (film) {
      this.cameraGait.reset()
      this.cameraSlope.reset()
      this.terrainStability?.reset()
      const k = smooth(clamp(film.progress, 0, 1))
      const m = g.boss || g.questNPC || g.guide
      const shot=!film.exit&&g.region.shots?.[film.part]
      if(shot?.mode==='track'){
        const target=shot.target==='player'?g.p:shot.target==='guide'?g.guide:shot.target==='star'?g.star:g.items[0]
        const a=shot.angle+k*shot.arc
        cam.position.copy(pos(target.x+Math.sin(a)*shot.distance,shot.height,target.z+Math.cos(a)*shot.distance))
        cam.lookAt(pos(target.x,1.3,target.z))
      } else if (film.exit) {
        cam.position.copy(pos(0, 2.2 + k * 1.8, -37 - k * 7))
        cam.lookAt(pos(0, 3.2 + k * 7, -48))
      } else if (film.part === 0 && g.trial && [1, 2, 3, 5, 6, 7].includes(i)) {
        // Move from a chapter landmark toward the guide in the next shot.
        const subject = i === 1 ? g.mount.vehicle : g.items[0]
        const x = subject.x,
          z = subject.z
        const radius = i === 7 ? 7 : 5
        const sweep = (i % 2 ? 1 : -1) * (k - 0.5) * 1.3
        cam.position.copy(
          pos(x + radius * Math.sin(sweep), 3.6 - 1.4 * k, z + radius * Math.cos(sweep)),
        )
        cam.lookAt(pos(x, i === 1 ? 0.96 : 1.45, z))
      } else if (film.part === 0) {
        const z = 34 - k * 13
        cam.position.copy(pos(2.7 - k * 5, 8.5 - k * 4.4, z))
        cam.lookAt(pos(0, [2.1, 2.8, 1, 7, 4.6, 2, 5, 9][i], -11))
      } else {
        const height = m.boss ? 3.23 : 1.59
        cam.position.copy(
          pos(m.x + 0.79 - k * 1.39, height + 0.16, m.z + (m.boss ? 7 : 3.7) - k * 1.76),
        )
        cam.lookAt(pos(m.x, height - 0.075, m.z))
      }
      fov = shot?.mode==='track'?shot.fov:film.part === 1 ? 44 : 68
    } else {
      const rig = g.view
      const pitch = clamp(effective.pitch + rig.pitch, -1.49, 1.49)
      const third = !g.voxelMode&&(this.settings.third || rig.free || Math.abs(rig.yaw) > 0.03 || Math.abs(rig.pitch) > 0.03)
      const gait = this.cameraGait.update(dt,p,{yaw:p.yaw+rig.yaw,phase:g.footfall?.phase??p.cycle,material:g.footMaterial,
        enabled:this.cinematicGait && this.settings.motion && !third})
      const eye=g.eye(p),terrain=this.terrainStability?.update(dt,p,{eye,support:g.cameraSupport,enabled:!third})??{eye,support:g.cameraSupport}
      const slope=this.cameraSlope.update(dt,p,{support:terrain.support,yaw:effective.yaw+rig.yaw,
        enabled:this.cameraSlopeEnabled&&this.settings.motion&&!third})
      const shoulder = Math.cos(pitch) ** 2
      if (this.settings.motion) fov += p.dash > 0 ? 9 : Math.max(0, p.moving - 5) * 1.4
      this.outside = this.follow.update(dt, {
        body: p, eye, eyeTarget:terrain.eye, yaw: effective.yaw + rig.yaw, pitch, fov, zoom: rig.zoom,
        third, gait: this.cinematicGait ? gait : undefined, slope,
        shoulder: gameSpec.camera.shoulder * shoulder * rig.shoulder,
        elevation: (0.59 - 0.37 * rig.zoom) * shoulder,
        distance: rig.distance(p.moving, gameSpec.camera.distance), aimDistance: 10,
        forward: rig.eyeOffset(pitch, p.moving, dt), motion: this.settings.motion, impact: this.directionalImpact||impact.aimLock ? impact : undefined,
        tension,obstacles: g.obstacles, height: g.field.cameraHeight,
      })
      return
    }
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov += clamp(dt * 10, 0, 1) * (fov - cam.fov)
      cam.updateProjectionMatrix()
    }
    cam.updateMatrixWorld()
  }
  project(o, h) {
    const g = this.game
    const point = new T.Vector3(o.x, ground(g.field, o.x, o.z) + h, o.z).project(this.cam)
    return {
      x: (point.x * 0.5 + 0.5) * innerWidth,
      y: (0.5 - point.y * 0.5) * innerHeight,
      visible: point.z < 1 && point.z > 0 && Math.abs(point.x) < 0.96 && Math.abs(point.y) < 0.9,
      side: Math.sign(turn(g.p.yaw, angle(g.p, o))),
    }
  }
  beginRankVignette(){
    this.endRankVignette()
    this.playerImpact.reset()
    this.chargeTension.reset()
    this.cameraGait.reset()
    this.cameraSlope.reset()
    this.terrainStability?.reset()
    this.game.playerImpacts?.splice(0)
    // The gameplay camera is never moved or toggled. Every preview renders
    // from a temporary first-person eye and the existing camera-local arms.
    const camera=this.cam.clone()
    const light=new T.PointLight(0xffdca6,0,1.8,2)
    this.rankView={camera,light,overlayCamera:null,formation:null,fogAmount:0}
    this.display.post?.reset()
  }
  drawRankVignette(frame){
    if(!this.rankView||!frame)return
    const g=this.game,p=g.p,eye=g.eye(p),{camera,light}=this.rankView
    const dx=Math.sin(p.yaw)*.045,dz=-Math.cos(p.yaw)*.045,dy=frame.lift
    const safe=sweepCamera(p,eye,g.obstacles,g.field.cameraHeight,dx,dy,dz)
    camera.position.set(p.x+dx*safe,eye+dy*safe,p.z+dz*safe)
    const pitch=-.13
    camera.lookAt(camera.position.x+Math.sin(p.yaw)*Math.cos(pitch),camera.position.y+Math.sin(pitch),camera.position.z-Math.cos(p.yaw)*Math.cos(pitch))
    camera.fov=T.MathUtils.lerp(74,62,frame.worldFade);camera.aspect=this.cam.aspect
    camera.updateProjectionMatrix();camera.updateMatrixWorld()
    // Never pass the exterior/full-body flag. Native first-person rendering
    // masks the world actor and draws only the source arm geometry.
    // Native exponential atmosphere, not a black screen or a new pass.
    // Camera-proximal actors remain visible; the distant environment recedes.
    this.rankView.fogAmount=frame.worldFade
    this.cast.draw(this.age,camera,false,-1,0,frame)
    const pulseAge=frame.landElapsed>0?frame.landElapsed:frame.elapsed
    const wave=pulseAge<.32?{radius:3,remaining:.52*(1-pulseAge/.32),
      color:(this.scene.fog?.color?.clone()??new T.Color(0x8da6b5)).lerp(new T.Color(0xe8f3f4),.75)}:null
    this.magic.draw(g,camera,this.age,0,this.settings.motion,wave,true)
    const actor=rankPreviewActor(p,frame)
    this.cast.rankPreview(actor,this.age,frame.sourceTime,camera,false)
    const hands=this.cast.hero.run.viewmodel
    let overlayCamera=hands?.camera
    if(hands?.active){
      if(light.parent!==hands.scene)hands.scene.add(light)
      light.position.copy(hands.camera.position).add(new T.Vector3(0,.15,.18))
      light.color.setHex(frame.id==='ice'?0xd4efff:0xffdca6)
      light.intensity=1.3*frame.darkness
      // Actual native charged hand effect, sampled on the same slow clock.
      // Only the existing charged hand renderer, with no new projectiles.
      // Frame the two actual wrists/sockets rather than altering the rig.
      // The temporary optical camera blends back to native framing as the
      // temporary atmosphere disperses; gameplay/viewmodel camera never changes.
      overlayCamera=this.rankView.overlayCamera??=hands.camera.clone()
      overlayCamera.copy(hands.camera,false)
      const center=new T.Vector3()
      for(const side of ['l','r'])center.add(hands.bones['hand_'+side].getWorldPosition(new T.Vector3()))
      center.multiplyScalar(.5)
      overlayCamera.lookAt(center)
      const framed=overlayCamera.quaternion.clone()
      overlayCamera.quaternion.copy(hands.camera.quaternion).slerp(framed,frame.worldFade)
      overlayCamera.fov=T.MathUtils.lerp(hands.camera.fov,72,frame.worldFade)
      overlayCamera.updateProjectionMatrix();overlayCamera.updateMatrixWorld(true)
      this.rankView.formation=this.magic.previewHands(actor,frame.sourceTime,overlayCamera)
    }
    withAtmosphereVisibility(this.scene,rankFogProfile,frame.worldFade,state=>{
      this.rankView.renderedFogDensity=state.density
      this.rankView.renderedHorizon=state.horizon
      this.display.present(this.scene,hands?.active?hands.scene:undefined,overlayCamera,camera)
    },{heightOrigin:eye-1.3,time:frame.elapsed,worldOffset:[0,0,this.animateLevel.atmosphereOrigin??0]})
  }
  endRankVignette(){
    if(!this.rankView)return
    const {light}=this.rankView
    light.removeFromParent();light.dispose()
    this.cast?.endRankPreview()
    this.magic?.endRankPreview()
    this.rankView=null
    this.display.post?.reset()
  }
  draw(dt, film, speakFace = -1, jaw = 0) {
    this.campaignBridge?.work()
    monitor.mark('ponte: preparação por frame')
    this.age += dt
    const t = this.age,
      g = this.game
    monitor.event('mapa', g.i)
    monitor.event('inimigos', g.mobs.length)
    monitor.event('chuva', g.climate.state.rain)
    monitor.event('npcVivos', g.mobs.reduce((n, m) => n + Number(m.hp > 0), 0) + g.friends.length)
    monitor.event('projeteisAtivos', g.shots.length)
    monitor.event(
      'projeteisHostis',
      g.shots.reduce((n, b) => n + Number(b.kind === 'enemy'), 0),
    )
    monitor.event('avisosAtaque', g.warnings.length)
    const riverLoop=!g.connection?g.riverLoop:null
    if(g.open?.rebased){
      g.open.rebased=false
      invalidateReflections(this.scene);this.follow.reset();this.display.post?.reset()
    }
    if(riverLoop?.revision!==this.lastRiverLoopRevision){if(riverLoop?.revision>0){invalidateReflections(this.scene);this.follow.reset();this.display.post?.reset();this.display.opticalTargetResolver?.reset()}this.lastRiverLoopRevision=riverLoop?.revision}
    if(this.editor)this.editor.camera(dt)
    else this.camera(dt, film)
    this.workshop?.update(this.editor)
    this.editor?.draw()
    monitor.mark('câmera')
    this.cast.draw(t, this.cam, this.outside, speakFace, jaw)
    monitor.mark('personagens')
    this.effects(dt)
    monitor.mark('partículas')
    monitor.event('particulasAtivas', this.magic.presentationSegments)
    this.animateLevel(t, dt, this.cam, this.settings.motion)
    monitor.mark('cenário')
    const hands = this.cast.hero.run.viewmodel
    // Generic dynamic optics remain exercisable only in test builds; the normal campaign exposes fixed/off.
    if(typeof __TEST__!=='undefined'&&__TEST__&&this.settings.depthOfField&&this.settings.focusMode==='dynamic'&&this.display.postprocessing&&!film)this.display.setOpticalTargets(opticalTargets(g,this.cast,this.scene,this.cam,g.interact()?.o),(a,b,target)=>g.character?.clearSegment(a,b,target.object)??true)
    const mouthMist=!film&&!g.connection?(riverLoop?.mist(g.p)??0):0
    if(this.editor)this.editor.present(()=>this.display.present(this.scene))
    else if(mouthMist>0)withAtmosphereVisibility(this.scene,riverLoopFog,mouthMist,()=>this.display.present(this.scene,hands?.active?hands.scene:undefined,hands?.camera),{keepFogColor:true,heightOrigin:g.eye(g.p)-1.5,time:g.time})
    else this.display.present(this.scene,hands?.active?hands.scene:undefined,hands?.camera)
    if (this.display.probesEnabled) {
      const { x, z } = g.p
      this.display.updateProbes(
        this.scene,
        g.climate.state,
        new T.Vector3(x, ground(g.field, x, z) + 4.15, z),
      )
    }
  }
}
