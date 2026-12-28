import {createReleaseGate,createReleaseLatch} from './timed-sequence.js'
import {capture} from './look.js'

// Keyboard gestures are measured on the monotonic DOM input clock, not
// render FPS/simulation time. Browser-owned modifier chords are not used.
export function browserShortcut(event) {
  return !!(event.ctrlKey || event.metaKey || event.altKey ||
    /^(Control|Meta|Alt)(Left|Right)$/.test(event.code))
}
const code = v => typeof v==='string'&&/^Key[A-Z]$/.test(v)
const action = v => typeof v==='string'&&/^[a-z][a-z0-9-]*$/.test(v)
const record = v => v&&Object.getPrototypeOf(v)===Object.prototype
export function validateDoubleTap(config) {
  if(!record(config)||!Number.isFinite(config.windowMs)||config.windowMs<=0||config.windowMs>1000||
     !record(config.bindings)||!Object.keys(config.bindings).length||
     Object.entries(config.bindings).some(([key,b])=>!code(key)||!record(b)||!action(b.action)||
       !Array.isArray(b.direction)||b.direction.length!==2||
       !b.direction.every(Number.isFinite)||Math.abs(Math.hypot(...b.direction)-1)>1e-9))
    throw new TypeError('Invalid keyboard double-tap configuration')
  return config
}
export function keyboardDoubleTap(definition) {
  const config=validateDoubleTap(structuredClone(definition)), held=new Set()
  let pending=null
  function reset(){held.clear();pending=null}
  return {
    reset,
    keyup(event){
      if(event.isTrusted===false)return
      held.delete(event.code)
      if(pending?.code===event.code)pending.released=true
    },
    keydown(event){
      if(browserShortcut(event)){reset();return null}
      const key=event.code
      if(!Object.hasOwn(config.bindings,key)||event.isTrusted===false)return null
      if(event.repeat||held.has(key))return null
      const now=event.timeStamp
      if(!Number.isFinite(now)||now<0){reset();return null}
      held.add(key)
      const matched=pending?.code===key&&pending.released&&now>=pending.at&&now-pending.at<=config.windowMs
      // A different direction replaces the pending tap. A completed pair
      // is consumed even if the game rejects it for cooldown or stamina.
      pending=matched?null:{code:key,at:now,released:false}
      if(!matched)return null
      const {action,direction}=config.bindings[key]
      return {action,direction:[...direction]}
    }
  }
}
// Same local world-heading convention as moveRelative: +X is strafe right,
// +Z is forward input. Explicit directional gestures must not inherit stale
// diagonal velocity from the first tap or cosmetic camera orbit.
export function worldInputDirection(yaw,direction) {
  if(!Number.isFinite(yaw)||!Array.isArray(direction)||direction.length!==2||!direction.every(Number.isFinite))return null
  const [x,z]=direction,mag=Math.hypot(x,z)
  if(!mag||!Number.isFinite(mag))return null
  const sin=Math.sin(yaw),cos=Math.cos(yaw)
  return {x:(x*cos+z*sin)/mag,z:(x*sin-z*cos)/mag}
}

/** A host-owned control session. The engine never changes menus, player
 * values or key bindings. Host declares semantic bindings and observes
 * actual focus/pointer-lock state; physical release gates reuse timeline. */
export function createControlSession({bindings={},doubleTap,padButtons=[]}={}){
 if(!record(bindings)||Object.keys(bindings).length>128||Object.entries(bindings).some(([key,id])=>typeof key!=='string'||!key||!action(id))||
    !Array.isArray(padButtons)||padButtons.some(i=>!Number.isInteger(i)||i<0||i>31)||new Set(padButtons).size!==padButtons.length)throw TypeError('Invalid control bindings')
 const map=Object.freeze({...bindings}),buttons=Object.freeze([...padButtons]),keys=new Set(),pointers=new Set(),keyLatch=createReleaseLatch(),pointerLatch=createReleaseLatch()
 const taps=doubleTap?keyboardDoubleTap(doubleTap):null,gate=createReleaseGate()
 const byAction=new Map();for(const [key,id] of Object.entries(map)){if(!byAction.has(id))byAction.set(id,[]);byAction.get(id).push(key)}
 let active=false,captured=false
 function suspend({forgetPhysical=false}={}){
  if(forgetPhysical){keyLatch.clear();pointerLatch.clear()}
  else {for(const k of keys)keyLatch.hold(k);for(const b of pointers)pointerLatch.hold(b)}
  keys.clear();pointers.clear();taps?.reset();gate.block();active=false
 }
 function setActive(value){value=!!value;if(value===active)return;if(value){active=true;gate.block()}else suspend()}
 function blockKey(event,knownOnly=false){if(!browserShortcut(event)&&(!knownOnly||Object.hasOwn(map,event.code)))keyLatch.hold(event.code)}
 function keyDown(event,{gestures=true}={}){
  if(browserShortcut(event)){taps?.reset();return {reserved:true,accepted:false}}
  const key=event.code,id=map[key]
  if(!active){blockKey(event,true);return {accepted:false,blocked:true}}
  if(keyLatch.held(key)||event.repeat&&!keys.has(key)){blockKey(event,true);return {accepted:false,blocked:true}}
  if(!Object.hasOwn(map,key))return {accepted:false}
  const first=!keys.has(key)&&!event.repeat;keys.add(key)
  const gesture=gestures?taps?.keydown(event)??null:null
  if(!gestures)taps?.reset()
  return {accepted:true,first,action:id,gesture}
 }
 function keyUp(event){keyLatch.release(event.code);keys.delete(event.code);taps?.keyup(event)}
 function gamepad(pad){
  const sample=gate.sample(buttons.map(i=>pad.down(i)),Math.max(Math.hypot(pad.x,pad.z),Math.hypot(pad.look,pad.tilt),pad.releaseMagnitude??0))
  const blocked=!active||sample.blocked
  return {blocked,x:blocked?0:pad.x,z:blocked?0:pad.z,look:blocked?0:pad.look,tilt:blocked?0:pad.tilt,
   down:i=>!blocked&&pad.down(i),pressed:i=>!blocked&&pad.pressed(i)}
 }
 function pointerLock(locked,allowed=true){
  if(locked){captured=!!allowed;return allowed?'acquired':'reject'}
  if(captured){captured=false;return 'lost'}
  return 'none'
 }
 return {setActive,suspend,focusLost(){suspend({forgetPhysical:true})},blockKey,keyDown,keyUp,
  keyLatched:key=>keyLatch.held(key),resetGestures(){taps?.reset()},
  down:id=>active&&(byAction.get(id)?.some(k=>keys.has(k))??false),
  blockPointer:b=>pointerLatch.hold(b),pointerLatched:b=>pointerLatch.held(b),
  pointerDown(b){if(!active||pointerLatch.held(b))return false;pointers.add(b);return true},
  pointerUp(b){pointers.delete(b);pointerLatch.release(b)},blockPad:gate.block,gamepad,pointerLock,
  releasePointer(){captured=false},get active(){return active}}
}
// Programmatic focus does not add a new tab stop or commandeer browser
// shortcuts. Pointer capture remains the existing optional platform path.
export function activateViewport(canvas,{pointerLock=true}={}){
 if(!canvas.hasAttribute('tabindex'))canvas.tabIndex=-1
 canvas.focus?.({preventScroll:true})
 if(pointerLock)return capture(canvas)
}
