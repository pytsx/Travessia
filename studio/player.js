import { studioSpec, movementProfile } from './world.js'
import { createContactCameraImpact } from '@travessia/engine/camera-effects'
import { studioMotion } from './player-motion.js'
import { studioInteractions } from './world-interaction.js'
import { characterController, prepareCharacters } from '@travessia/engine/character-controller'
import {
  blocked,
  spawnCharacter,
  rotateView,
  keyboardDoubleTap,
  browserShortcut,
} from '@travessia/engine'

const movement = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight'])

export function studioPlayer(canvas, { fire, leave, camera }) {
  const keys = new Set()
  // Approved Studio presentation profile; no rotation, no change of aim.
  const cameraContacts = createContactCameraImpact({profile:{maxTranslation:.10,maxRotation:0}})
  const contactCameraRequested=new URLSearchParams(globalThis.location?.search).get('contactCamera')!=='0'
  const reducedMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  const contactCameraEnabled=()=>contactCameraRequested&&!reducedMotion?.matches
  const taps=keyboardDoubleTap(studioSpec.input.doubleTap)
  let body, physics, motion, interactions, residency, ownsPhysics=true, usePending = false, useHeld = false,
    dragging = false,
    jump = false
  const clear = () => {
    keys.clear();taps.reset();motion?.clear(body);cameraContacts.reset()
    jump = usePending = useHeld = false
    interactions?.cancel()
    dragging = false
  }
  const focused=()=>document.activeElement===canvas||document.pointerLockElement===canvas
  function key(event, pressed) {
    if(!body)return
    if(!pressed){keys.delete(event.code);taps.keyup(event);if(event.code==='KeyE')useHeld=false;return}
    if(browserShortcut(event)){clear();return}
    if(!focused())return
    if(event.code==='KeyE'){
      if(!event.repeat&&!useHeld){usePending=true;useHeld=true}
      event.preventDefault()
      return
    }
    if(!movement.has(event.code))return
    if(event.code==='Space'&&!event.repeat)jump=true
    const gesture=taps.keydown(event)
    if(gesture?.action==='dash')motion.request(gesture.direction)
    keys.add(event.code);event.preventDefault()
  }
  window.addEventListener('keydown', (event) => {
    if(body&&event.code==='Escape'&&!event.repeat){event.preventDefault();leave()}
    else if(body&&event.code==='KeyV'&&!event.repeat&&focused()&&!browserShortcut(event)){event.preventDefault();camera()}
    else key(event,true)
  })
  window.addEventListener('keyup', (event) => key(event, false))
  window.addEventListener('blur', clear)
  canvas.addEventListener('blur', clear)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clear()})
  document.addEventListener('pointerlockchange', () => {
    if (body && document.pointerLockElement !== canvas) clear()
  })
  canvas.addEventListener('pointerdown', (event) => {
    if (!body || event.button !== 0) return
    if (document.pointerLockElement === canvas) fire()
    else {
      dragging = true
      canvas.focus()
      canvas.requestPointerLock?.()?.catch(() => {})
    }
  })
  window.addEventListener('pointerup', () => {
    dragging = false
  })
  window.addEventListener('mousemove', (event) => {
    if (body && (dragging || document.pointerLockElement === canvas))
      rotateView(body, event.movementX * 0.0024, -event.movementY * 0.0024)
  })
  return {
    get body() {
      return body
    },
    get stats(){return motion?.stats},
    get cameraImpact(){return contactCameraEnabled()?cameraContacts.sample():undefined},
    get interaction(){return interactions?.status},
    async prepare() { await prepareCharacters() },
    enter(sim, field, profileId, saved = null, sectors=null, document=null) {
      clear()
      motion=studioMotion(movementProfile(profileId))
      if(ownsPhysics)physics?.dispose()
      ownsPhysics=!sectors;residency=sectors?.residency
      physics = sectors?.physics??characterController(studioSpec, field, { splitSupport: false })
      const obstacles = sim.colliders()
      physics.sync(obstacles)
      body = Object.assign(spawnCharacter(studioSpec, { z: 7 }), { pitch: -0.04 })
      let restored=false
      if(saved){
        const candidate=Object.assign(spawnCharacter(studioSpec,{x:saved.x,z:saved.z,yaw:saved.yaw}),{pitch:saved.pitch})
        if(!blocked(obstacles,candidate,candidate,candidate.r)){body=candidate;restored=true}
      }
      // The outer strip is clear of authored objects, even in a crowded test.
      if (blocked(obstacles, body, body, body.r)) body.z = 31.5
      interactions?.dispose()
      interactions=undefined
      interactions = studioInteractions(sim, {
        actor: () => body && ({ x: body.x, y: field.height(body.x,body.z) + body.y + .9,
          z: body.z, yaw: body.yaw }),
        clearSegment: (from, to, id) => physics.clearSegment(from, to, id),
        document,canReach:()=>body?.grounded===true&&Math.abs(body.y)<=.45
      })
      canvas.focus()
      return restored
    },
    exit() {
      if(ownsPhysics)physics?.dispose()
      physics = residency = undefined;ownsPhysics=true
      clear()
      interactions?.dispose()
      interactions = body = motion = undefined
      if (document.pointerLockElement === canvas) document.exitPointerLock()
    },
    step(dt, sim, field, waterClock) {
      if (!body) return
      const x = Number(keys.has('KeyD')) - Number(keys.has('KeyA'))
      const z = Number(keys.has('KeyW')) - Number(keys.has('KeyS'))
      const fast = keys.has('ShiftLeft') || keys.has('ShiftRight')
      physics.sync(sim.colliders())
      if(residency&&!residency.ready(body,body,body.r))return
      // Only the actual physics port resolves movement. If the swept
      // footprint is not resident, retain support and defer displacement.
      const motionPhysics=residency?{step(actor,interval,options={}){
        const to={x:actor.x+(options.dx??actor.vx*interval),z:actor.z+(options.dz??actor.vz*interval)}
        return physics.step(actor,interval,residency.ready(actor,to,actor.r)?options:{...options,dx:0,dz:0,jump:false})
      }}:physics
      cameraContacts.begin()
      motion.step(body,dt,{x,z,fast,jump},field,motionPhysics,(id,vx,vz)=>{
        sim.push(id,vx,vz)
        if(contactCameraEnabled())cameraContacts.contact(id,vx,vz,{x:body.x,y:field.height(body.x,body.z)+body.y,z:body.z,yaw:body.yaw,pitch:body.pitch,kind:'feet'})
      },waterClock)
      cameraContacts.end(dt,contactCameraEnabled())
      interactions.step(usePending)
      jump = usePending = false
    },
  }
}
