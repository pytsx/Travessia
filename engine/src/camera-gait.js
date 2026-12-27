// First-person presentation derived from resolved character travel and the
// actual contact clock (or the caller’s distance-driven body gait fallback).
// No independent oscillator.
// Velocity lag gives the camera weight on starts/stops and turns.
export function createCameraGait({
  walkSpeed = 4.75, runSpeed = 7.35, walkBob = .03, runBob = .06,
  lateral = .02, response = 12, inertia = .008, maxRoll = .012, maxPitch = .01,
  surfaceProfiles, surfaceResponse=8,
} = {}) {
  const values = [walkSpeed,runSpeed,walkBob,runBob,lateral,response,inertia,maxRoll,maxPitch]
  if (!values.every(Number.isFinite) || values.some(x=>x<0) || walkSpeed<=0 ||
      runSpeed<=walkSpeed || response<=0 || runBob>.1 || walkBob>runBob ||
      lateral>.05 || inertia>.03 || maxRoll>.045 || maxPitch>.045) throw new RangeError('camera gait profile')
  const surfaceKeys=['bob','lateral','inertia','settle','shape']
  const neutral=Object.fromEntries(surfaceKeys.map(key=>[key,1]))
  const surfaces=surfaceProfiles==null?null:structuredClone(surfaceProfiles)
  if(surfaces!==null&&(!surfaces||Object.getPrototypeOf(surfaces)!==Object.prototype||
      !Number.isFinite(surfaceResponse)||surfaceResponse<=0||surfaceResponse>25||
      Object.values(surfaces).some(p=>!p||Object.getPrototypeOf(p)!==Object.prototype||
        Object.entries(p).some(([key,v])=>!surfaceKeys.includes(key)||!Number.isFinite(v)||v<.4||v>2))))
    throw new RangeError('camera gait surface profile')
  let surface={...neutral}
  let envelope=0, vx=0, vz=0
  const zero=()=>({x:0,y:0,z:0,pitch:0,roll:0})
  let last=zero()
  function reset(){envelope=vx=vz=0;surface={...neutral};last=zero()}
  const cap=(x,max)=>Math.max(-max,Math.min(max,x))
  function update(dt,body,{yaw=body.yaw,phase=body.cycle,enabled=true,material}={}){
    if(!enabled){reset();return zero()}
    if(!Number.isFinite(dt)||![body.moving,body.travel,phase,yaw].every(Number.isFinite))return zero()
    if(dt<=0)return last
    const grounded=!(body.y>.02||body.grounded===false||body.deck||body.dash>0)
    const speed=grounded?Math.max(0,Math.min(runSpeed,body.moving)):0
    // Surface is supplied from the real contact event. No lookahead/raycast,
    // separate cadence or synthetic surface. Blend at the render clock.
    if(surfaces){
      const profile=Object.hasOwn(surfaces,material)?surfaces[material]:neutral
      const blend=1-Math.exp(-dt*surfaceResponse)
      for(const key of surfaceKeys)surface[key]+=((profile[key]??1)-surface[key])*blend
    }
    const gain=1-Math.exp(-dt*response*(surfaces?surface.settle:1))
    const expected=Math.min(1,speed/walkSpeed)
    envelope+=(expected-envelope)*gain
    const x=Math.sin(body.travel)*speed,z=-Math.cos(body.travel)*speed
    vx+=(x-vx)*gain;vz+=(z-vz)*gain
    const relativeX=(x-vx)*Math.cos(yaw)+(z-vz)*Math.sin(yaw)
    const relativeForward=(x-vx)*Math.sin(yaw)-(z-vz)*Math.cos(yaw)
    const run=Math.max(0,Math.min(1,(speed-walkSpeed)/(runSpeed-walkSpeed)))
    const side=Math.cos(phase*.5)
    const bob=(walkBob+(runBob-walkBob)*run)*envelope
    const wave=Math.cos(phase), shaped=surfaces?Math.sign(wave)*Math.abs(wave)**surface.shape:wave
    const lateralScale=surfaces?surface.lateral:1,inertiaScale=surfaces?surface.inertia:1
    last = {
      x:cap(side*lateral*lateralScale*(.25+.75*run)*envelope-cap(relativeX*inertia*inertiaScale,.025),.075),
      y:-shaped*Math.min(.10,bob*(surfaces?surface.bob:1)),
      z:cap(relativeForward*inertia*inertiaScale,.025),
      pitch:cap(relativeForward*.002,maxPitch),
      roll:cap(-side*maxRoll*(.4+.6*run)*envelope-relativeX*.003,maxRoll),
    }
    return last
  }
  return {update,reset}
}
