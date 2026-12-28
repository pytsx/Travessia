import {createStudioControlProfile,validatePlayProfile,resolvePlayFeedback} from './play-profile.js'
import {resolvePlayerSpawn} from "./player-spawn.js"
import { studioSpec, movementProfile, physicalTerrainExtent, worldExtent } from './world.js'
import { createContactCameraImpact } from '@travessia/engine/camera-effects'
import { studioMotion } from './player-motion.js'
import {createStudioBoundaryTopology,resolveStudioBoundaryStep} from './boundary-authoring.js'
import { studioInteractions } from './world-interaction.js'
import { characterController, prepareCharacters } from '@travessia/engine/character-controller'
import {
  blocked,
  spawnCharacter,
  rotateView,
  activateViewport,
} from '@travessia/engine'

export function studioPlayer(canvas, { fire, leave, camera }) {
  const cameraContacts = createContactCameraImpact({profile:{maxTranslation:.10,maxRotation:0}})
  const contactCameraRequested=new URLSearchParams(globalThis.location?.search).get('contactCamera')!=='0'
  const reducedMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  const hardware=()=>({contactCameraRequested,reducedMotion:reducedMotion?.matches===true})
  let profile=validatePlayProfile(undefined),control,body,physics,motion,interactions,residency,topology,support=null,ownsPhysics=true,running=false,dragging=false,voxelMode=false,voxelSpawn=null
  const contactCameraEnabled=()=>resolvePlayFeedback(profile,hardware()).contact
  const neutralize=()=>{motion?.clear(body);cameraContacts.reset();interactions?.cancel();dragging=false}
  const clear=(focusLost=false)=>{control?.suspend({focusLost});neutralize()}
  const focused=()=>document.hasFocus()&&(document.activeElement===canvas||document.pointerLockElement===canvas)
  function context(){
    const result=control?.context({playing:!!body,running,focused:focused(),visible:!document.hidden})
    if(result?.neutralize)neutralize()
    return result?.active===true
  }
  window.addEventListener('keydown',event=>{
    if(!body)return
    if(event.code==='Escape'&&!event.repeat){event.preventDefault();leave();return}
    context()
    const result=control.keyDown(event)
    if(result.neutralize)neutralize()
    if(result.camera)camera()
    if(result.accepted)event.preventDefault()
  })
  window.addEventListener('keyup',event=>control?.keyUp(event))
  window.addEventListener('blur',()=>clear(true))
  canvas.addEventListener('blur',()=>clear(true))
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clear(true)})
  document.addEventListener('pointerlockchange',()=>{
    if(!body)return
    const locked=document.pointerLockElement===canvas
    if(locked)context()
    const response=control.pointerLock(locked)
    if(response.neutralize)neutralize()
    if(response.result==='reject'&&locked)document.exitPointerLock()
  })
  canvas.addEventListener('pointerdown',event=>{
    if(!body||event.button!==0)return
    canvas.focus({preventScroll:true})
    context()
    const result=control.pointerDown(event.button,{locked:document.pointerLockElement===canvas})
    if(result.fire)fire()
    else if(result.capture){dragging=true;activateViewport(canvas)}
  })
  window.addEventListener('pointerup',event=>{control?.pointerUp(event.button);if(event.button===0)dragging=false})
  canvas.addEventListener('pointercancel',event=>{control?.pointerUp(event.button);dragging=false})
  window.addEventListener('mousemove',event=>{
    if(!body)return
    context()
    const delta=control.lookDelta(event.movementX,event.movementY,{dragging,locked:document.pointerLockElement===canvas})
    if(delta)rotateView(body,delta.yaw,delta.pitch)
  })
  return {
    get hardware(){return hardware()},
    setRunning(value){running=value===true;if(!running)clear();else if(body)context()},
    get body() {
      return body
    },
    get stats(){return motion?.stats},
    get cameraImpact(){return contactCameraEnabled()?cameraContacts.sample():undefined},
    get cameraSupport(){return support},
    get boundary(){return topology?{revision:topology.revision,mist:topology.mist(body),last:topology.last}:null},
    get interaction(){return interactions?.status},
    async prepare() { await prepareCharacters() },
    enter(sim, field, profileId, saved = null, sectors=null, document=null) {
      clear()
      support=null
      profile=validatePlayProfile(document?.playProfile)
      const movement=movementProfile(profileId)
      control=createStudioControlProfile(profile,{dashEnabled:!!movement.dash})
      motion=studioMotion(movement)
      topology=createStudioBoundaryTopology(document?.boundaryTopology,field)
      const obstacles=sim.colliders(true)
      voxelMode=!!document?.voxelTerrain
      if(voxelMode&&(!sectors?.physics||!sectors.voxelSpawn||saved||profile.camera.startPOV!=='first'))throw Error('A exploração volumétrica exige cápsula nativa e primeira pessoa.')
      voxelSpawn=voxelMode?sectors.voxelSpawn:null
      const spawn=voxelMode?{position:voxelSpawn,legacy:false}:resolvePlayerSpawn(document?.playerSpawn,{field,obstacles,radius:studioSpec.character.radius,maxStep:studioSpec.character.maxStep})
      if(ownsPhysics)physics?.dispose()
      ownsPhysics=!sectors;residency=sectors?.residency
      physics = sectors?.physics??characterController(studioSpec, field, {extent:physicalTerrainExtent(document),splitSupport:false})
      physics.sync(sim.colliders())
      body = Object.assign(spawnCharacter(studioSpec, spawn.position), { pitch: -0.04 },voxelMode?{grounded:true,support:voxelSpawn.support}:{})
      let restored=false
      if(saved){
        const candidate=Object.assign(spawnCharacter(studioSpec,{x:saved.x,z:saved.z,yaw:saved.yaw}),{pitch:saved.pitch})
        if(!blocked(obstacles,candidate,candidate,candidate.r)){body=candidate;restored=true}
      }
      // The outer strip is clear of authored objects, even in a crowded test.
      if(spawn.legacy&&blocked(obstacles,body,body,body.r))body.z=document?.terrainProfile===undefined?31.5:worldExtent(document)-.5
      interactions?.dispose()
      interactions=undefined
      if(!voxelMode)interactions = studioInteractions(sim, {
        actor: () => body && ({ x: body.x, y: field.height(body.x,body.z) + body.y + .9,
          z: body.z, yaw: body.yaw }),
        clearSegment: (from, to, id) => physics.clearSegment(from, to, id),
        document,canReach:()=>body?.grounded===true&&Math.abs(body.y)<=.45
      })
      canvas.focus()
      context()
      return restored
    },
    exit() {
      if(ownsPhysics)physics?.dispose()
      physics = residency = undefined;ownsPhysics=true;support=null
      clear()
      interactions?.dispose()
      interactions = body = motion = control = topology = undefined;voxelMode=false;voxelSpawn=null
      if (document.pointerLockElement === canvas) document.exitPointerLock()
    },
    step(dt, sim, field, waterClock) {
      if (!body) return
      context()
      physics.sync(sim.colliders())
      support=null
      if(residency&&!residency.ready(body,body,body.r))return
      // Only the actual physics port resolves movement. If the swept
      // footprint is not resident, retain support and defer displacement.
      const motionPhysics=residency||topology?{step(actor,interval,options={}){
        const previous={x:actor.x,z:actor.z},delta={x:options.dx??actor.vx*interval,z:options.dz??actor.vz*interval}
        const to={x:actor.x+delta.x,z:actor.z+delta.z},ready=!residency||residency.ready(actor,to,actor.r)
        const result=physics.step(actor,interval,ready?options:{...options,dx:0,dz:0,jump:false})
        // Resident authoring is explicit; no topology is valid on a sector
        // world with a potentially unloaded destination. Resolve only after
        // the one existing native step, never a new physics simulation.
        if(topology&&ready){
          const event=resolveStudioBoundaryStep(topology,actor,{previous,delta,eligible:!options.jump&&!actor.dash,physics,height:studioSpec.character.height})
          if(event){support=event.normal;cameraContacts.reset()}
        }
        return result
      }}:physics
      const {x,z,fast,jump,use,dash}=control.consumeTick()
      if(dash)motion.request(dash)
      cameraContacts.begin()
      motion.step(body,dt,{x,z,fast,jump},field,motionPhysics,(id,vx,vz)=>{
        sim.push(id,vx,vz)
        if(contactCameraEnabled())cameraContacts.contact(id,vx,vz,{x:body.x,y:field.height(body.x,body.z)+body.y,z:body.z,yaw:body.yaw,pitch:body.pitch,kind:'feet'})
      },waterClock,resolvePlayFeedback(profile,hardware()).motion?normal=>{support=normal}:undefined)
      cameraContacts.end(dt,contactCameraEnabled())
      interactions?.step(use)
      if(voxelMode&&body.y<-.5){Object.assign(body,spawnCharacter(studioSpec,voxelSpawn),{pitch:-.04,grounded:true,support:voxelSpawn.support});motion.clear(body);cameraContacts.reset()}
    },
  }
}
