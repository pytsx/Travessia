// First-person presentation derived from resolved character travel and the
// actual contact clock (or the caller’s distance-driven body gait fallback).
// No independent oscillator.
// Velocity lag gives the camera weight on starts/stops and turns.
export function createCameraGait({
  walkSpeed = 4.75, runSpeed = 7.35, walkBob = .03, runBob = .06,
  lateral = .02, response = 12, inertia = .008, maxRoll = .012, maxPitch = .01,
} = {}) {
  const values = [walkSpeed,runSpeed,walkBob,runBob,lateral,response,inertia,maxRoll,maxPitch]
  if (!values.every(Number.isFinite) || values.some(x=>x<0) || walkSpeed<=0 ||
      runSpeed<=walkSpeed || response<=0 || runBob>.1 || walkBob>runBob ||
      lateral>.05 || inertia>.03 || maxRoll>.045 || maxPitch>.045) throw new RangeError('camera gait profile')
  let envelope=0, vx=0, vz=0
  const zero=()=>({x:0,y:0,z:0,pitch:0,roll:0})
  let last=zero()
  function reset(){envelope=vx=vz=0;last=zero()}
  const cap=(x,max)=>Math.max(-max,Math.min(max,x))
  function update(dt,body,{yaw=body.yaw,phase=body.cycle,enabled=true}={}){
    if(!enabled){reset();return zero()}
    if(!Number.isFinite(dt)||![body.moving,body.travel,phase,yaw].every(Number.isFinite))return zero()
    if(dt<=0)return last
    const grounded=!(body.y>.02||body.grounded===false||body.deck||body.dash>0)
    const speed=grounded?Math.max(0,Math.min(runSpeed,body.moving)):0
    const gain=1-Math.exp(-dt*response)
    const expected=Math.min(1,speed/walkSpeed)
    envelope+=(expected-envelope)*gain
    const x=Math.sin(body.travel)*speed,z=-Math.cos(body.travel)*speed
    vx+=(x-vx)*gain;vz+=(z-vz)*gain
    const relativeX=(x-vx)*Math.cos(yaw)+(z-vz)*Math.sin(yaw)
    const relativeForward=(x-vx)*Math.sin(yaw)-(z-vz)*Math.cos(yaw)
    const run=Math.max(0,Math.min(1,(speed-walkSpeed)/(runSpeed-walkSpeed)))
    const side=Math.cos(phase*.5)
    const bob=(walkBob+(runBob-walkBob)*run)*envelope
    last = {
      x:side*lateral*(.25+.75*run)*envelope-cap(relativeX*inertia,.025),
      y:-Math.cos(phase)*bob,
      z:cap(relativeForward*inertia,.025),
      pitch:cap(relativeForward*.002,maxPitch),
      roll:cap(-side*maxRoll*(.4+.6*run)*envelope-relativeX*.003,maxRoll),
    }
    return last
  }
  return {update,reset}
}
