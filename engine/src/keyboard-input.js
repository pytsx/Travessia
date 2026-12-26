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
