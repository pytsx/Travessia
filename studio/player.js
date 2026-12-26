import { studioSpec, movementProfile } from './world.js'
import { studioMotion } from './player-motion.js'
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
  const taps=keyboardDoubleTap(studioSpec.input.doubleTap)
  let body, physics, motion,
    dragging = false,
    jump = false
  const clear = () => {
    keys.clear();taps.reset();motion?.clear(body)
    jump = false
    dragging = false
  }
  const focused=()=>document.activeElement===canvas||document.pointerLockElement===canvas
  function key(event, pressed) {
    if(!body)return
    if(!pressed){keys.delete(event.code);taps.keyup(event);return}
    if(browserShortcut(event)){clear();return}
    if(!movement.has(event.code)||!focused())return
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
    async prepare() { await prepareCharacters() },
    enter(obstacles, field, profileId) {
      clear()
      motion=studioMotion(movementProfile(profileId))
      physics?.dispose()
      physics = characterController(studioSpec, field, { splitSupport: false })
      physics.sync(obstacles)
      body = Object.assign(spawnCharacter(studioSpec, { z: 7 }), { pitch: -0.04 })
      // The outer strip is clear of authored objects, even in a crowded test.
      if (blocked(obstacles, body, body, body.r)) body.z = 31.5
      canvas.focus()
    },
    exit() {
      physics?.dispose()
      physics = undefined
      clear()
      body = motion = undefined
      if (document.pointerLockElement === canvas) document.exitPointerLock()
    },
    step(dt, sim, field) {
      if (!body) return
      const x = Number(keys.has('KeyD')) - Number(keys.has('KeyA'))
      const z = Number(keys.has('KeyW')) - Number(keys.has('KeyS'))
      const fast = keys.has('ShiftLeft') || keys.has('ShiftRight')
      physics.sync(sim.colliders())
      motion.step(body,dt,{x,z,fast,jump},field,physics,sim.push)
      jump = false
    },
  }
}
