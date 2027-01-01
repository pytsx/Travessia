import {createStudioControlProfile,validatePlayProfile,resolvePlayFeedback} from './play-profile.js'
import {resolvePlayerSpawn,resolveCampaignCheckpoint} from "./player-spawn.js"
import { studioSpec, movementProfile, worldExtent } from './world.js'
import { createContactCameraImpact } from '@travessia/engine/camera-effects'
import { studioMotion } from './player-motion.js'
import {createStudioBoundaryTopology,resolveStudioBoundaryStep} from './boundary-authoring.js'
import {createStudioPlayerSceneBinding} from './player-scene-binding.js'
import {operationVfxTarget} from './operation-vfx.js'
import {studioEcologyContact} from './ecology-contact.js'
import { prepareCharacters } from '@travessia/engine/character-controller'
import {
  blocked,
  spawnCharacter,
  rotateView,
  activateViewport,
} from '@travessia/engine'

export function studioPlayer(canvas, { fire, leave, camera, operationPresentation, ecologyPresentation }) {
  const cameraContacts = createContactCameraImpact({profile:{maxTranslation:.10,maxRotation:0}})
  const contactCameraRequested=new URLSearchParams(globalThis.location?.search).get('contactCamera')!=='0'
  const reducedMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  const hardware=()=>({contactCameraRequested,reducedMotion:reducedMotion?.matches===true})
  let profile=validatePlayProfile(undefined),control,body,motion,binding,running=false,dragging=false,pointerOwner,voxelMode=false,voxelSpawn=null
  const contactCameraEnabled=()=>resolvePlayFeedback(profile,hardware()).contact
  const neutralize=()=>{motion?.clear(body);cameraContacts.reset();binding?.interactions?.cancel();dragging=false}
  const clear=(focusLost=false)=>{control?.suspend({focusLost});if(focusLost)pointerOwner=undefined;neutralize()}
  const focused=()=>document.hasFocus()&&(document.activeElement===canvas||document.pointerLockElement===canvas)
  function context(){
    const focus=focused(),visible=!document.hidden
    if(!focus||!visible)pointerOwner=undefined
    const result=control?.context({playing:!!body,running,focused:focus,visible})
    if(result?.neutralize)neutralize()
    return result?.active===true
  }
  window.addEventListener('keydown',event=>{
    if(!body)return
    if(event.code==='Escape'&&!event.repeat){event.preventDefault();leave();return}
    context()
    if(binding?.field.ecology&&['KeyH','KeyJ'].includes(event.code)&&event.target?.matches?.('input,textarea,select,[contenteditable]'))return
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
    if(!body||event.button!==0||pointerOwner!==undefined)return
    canvas.focus({preventScroll:true})
    context()
    pointerOwner=event.pointerId
    const result=control.pointerDown(event.button,{locked:document.pointerLockElement===canvas})
    if(result.fire)fire()
    else if(result.capture){
      // Shift-drag keeps the cursor free for an aimed gesture. A plain
      // click still requests the engine's regular first-person capture.
      dragging=true
      activateViewport(canvas,{pointerLock:!event.shiftKey})
    }
  })
  // The press owns the logical primary button until its own release. Native
  // pointercancel/lostpointercapture report no released button (-1).
  const releasePointer=event=>{
    if(pointerOwner===undefined||pointerOwner!==event.pointerId)return
    pointerOwner=undefined
    control?.pointerUp(0)
    dragging=false
  }
  window.addEventListener('pointerup',event=>{if(event.button===0)releasePointer(event)})
  window.addEventListener('pointercancel',releasePointer)
  canvas.addEventListener('lostpointercapture',releasePointer)
  window.addEventListener('mousemove',event=>{
    if(!body)return
    context()
    const delta=control.lookDelta(event.movementX,event.movementY,{dragging,locked:document.pointerLockElement===canvas})
    if(delta)rotateView(body,delta.yaw,delta.pitch)
  })
  return {
    get hardware(){return hardware()},
    setRunning(value){running=value===true;if(!running)clear();else if(body)context()},
    get patrolPhysics(){return binding?.physics},
    get body() {
      return body
    },
    get stats(){return motion?.stats},
    get cameraImpact(){return contactCameraEnabled()?cameraContacts.sample():undefined},
    get cameraSupport(){return binding?.support??null},
    get boundary(){const topology=binding?.topology;return topology?{revision:topology.revision,mist:topology.mist(body),last:topology.last}:null},
    saveOperations(){return binding?.interactions?.checkpoint()},
    campaignCheckpoint(){
      if(!body?.grounded||!binding)return null
      const ecology=binding.field.ecology?.colliders(body.x,body.z)??[],obstacles=binding.sim.colliders(true).concat(ecology)
      // The resume host initially has no sector terrain. Do not create a
      // save on a sector object whose support cannot be checked on reopen.
      try{
        // A dynamic support may have moved during this tick's rigid step.
        // Revalidate the save against exactly the colliders it will restore.
        if(!binding.residency)binding.physics.sync(binding.sim.colliders().concat(ecology))
        return resolveCampaignCheckpoint(body,{field:binding.field,obstacles,physics:binding.physics,resident:!binding.residency,radius:studioSpec.character.radius,height:studioSpec.character.height,maxStep:studioSpec.character.maxStep})
      }catch{return null}
    },
    get interaction(){return binding?.interactions?.status},
    async prepare() { await prepareCharacters() },
    enter(sim, field, profileId, saved = null, sectors=null, document=null) {
      clear()
      pointerOwner=undefined
      if(binding)binding.support=null
      profile=validatePlayProfile(document?.playProfile)
      const movement=movementProfile(profileId)
      control=createStudioControlProfile(profile,{dashEnabled:!!movement.dash,ecologyEnabled:!!field.ecology})
      motion=studioMotion(movement)
      const topology=createStudioBoundaryTopology(document?.boundaryTopology,field)
      const obstacles=sim.colliders(true)
      voxelMode=!!document?.voxelTerrain
      if(voxelMode&&(!sectors?.physics||!sectors.voxelSpawn||saved||profile.camera.startPOV!=='first'))throw Error('A exploração volumétrica exige cápsula nativa e primeira pessoa.')
      voxelSpawn=voxelMode?sectors.voxelSpawn:null
      const requested=saved?.campaign?{version:1,x:saved.x,z:saved.z,yaw:Math.atan2(Math.sin(saved.yaw),Math.cos(saved.yaw))}:document?.playerSpawn
      if(field.ecology){
        const at=saved??requested??{x:0,z:7}
        obstacles.push(...field.ecology.colliders(at.x,at.z))
      }
      const spawn=voxelMode?{position:voxelSpawn,legacy:false}:saved?.campaign?{position:requested,legacy:false}:resolvePlayerSpawn(requested,{field,obstacles,radius:studioSpec.character.radius,maxStep:studioSpec.character.maxStep})
      const previous=binding
      previous?.releasePhysics()
      binding=createStudioPlayerSceneBinding({sim,field,document,sectors,topology})
      body = Object.assign(spawnCharacter(studioSpec, spawn.position), { pitch: -0.04 },voxelMode?{grounded:true,support:voxelSpawn.support}:{})
      let restored=false
      if(saved?.campaign){
        binding.physics.sync(sim.colliders().concat(field.ecology?.colliders(saved.x,saved.z)??[]))
        const pose=resolveCampaignCheckpoint(saved,{field,obstacles,physics:binding.physics,resident:!binding.residency,radius:studioSpec.character.radius,height:studioSpec.character.height,maxStep:studioSpec.character.maxStep})
        body=Object.assign(spawnCharacter(studioSpec,pose),{...pose,grounded:true,support:pose.y});restored=true
      }else if(saved){
        const candidate=Object.assign(spawnCharacter(studioSpec,{x:saved.x,z:saved.z,yaw:saved.yaw}),{pitch:saved.pitch})
        if(!blocked(obstacles,candidate,candidate,candidate.r)){body=candidate;restored=true}
      }
      // The outer strip is clear of authored objects, even in a crowded test.
      if(spawn.legacy&&blocked(obstacles,body,body,body.r))body.z=document?.terrainProfile===undefined?31.5:worldExtent(document)-.5
      previous?.releaseInteractions()
      if(!voxelMode)binding.attachInteractions(()=>body,{saved:saved?.operations,onOperationPresentation:document?.studioRecipes?.links.some(l=>operationVfxTarget(l.target)!==undefined)?operationPresentation:undefined})
      canvas.focus()
      context()
      return restored
    },
    exit() {
      binding?.releasePhysics()
      if(binding)binding.support=null
      clear()
      binding?.releaseInteractions()
      binding = body = motion = control = undefined;pointerOwner=undefined;voxelMode=false;voxelSpawn=null
      if (document.pointerLockElement === canvas) document.exitPointerLock()
    },
    step(dt, sim, field, waterClock) {
      if (!body) return
      context()
      binding.assertResident(sim,field)
      const {physics,residency,topology,interactions}=binding
      physics.sync(field.ecology?sim.colliders().concat(field.ecology.colliders(body.x,body.z)):sim.colliders())
      binding.support=null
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
          if(event){binding.support=event.normal;cameraContacts.reset()}
        }
        return result
      }}:physics
      const {x,z,fast,jump,use,dash,ecology}=control.consumeTick()
      if(dash)motion.request(dash)
      cameraContacts.begin()
      motion.step(body,dt,{x,z,fast,jump},field,motionPhysics,(id,vx,vz)=>{
        sim.push(id,vx,vz)
        if(contactCameraEnabled())cameraContacts.contact(id,vx,vz,{x:body.x,y:field.height(body.x,body.z)+body.y,z:body.z,yaw:body.yaw,pitch:body.pitch,kind:'feet'})
      },waterClock,resolvePlayFeedback(profile,hardware()).motion?normal=>{binding.support=normal}:undefined)
      cameraContacts.end(dt,contactCameraEnabled())
      const activeInteraction=ecology&&interactions?.status?.active
      interactions?.step(use)
      if(ecology&&!use&&!activeInteraction&&!interactions?.status?.active){
        const changed=studioEcologyContact({body,field,physics,action:ecology})
        ecologyPresentation?.(ecology,changed)
      }
      if(voxelMode&&body.y<-.5){Object.assign(body,spawnCharacter(studioSpec,voxelSpawn),{pitch:-.04,grounded:true,support:voxelSpawn.support});motion.clear(body);cameraContacts.reset()}
    },
  }
}
