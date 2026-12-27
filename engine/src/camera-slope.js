// Presentation only. Caller supplies the real resolved support normal and
// movement, never an inferred terrain-height derivative or input intention.
const cap=(x,m)=>Math.max(-m,Math.min(m,x))
const zero=()=>({pitch:0,roll:0})
export function createCameraSlope({
  response=9, recovery=12, walkSpeed=4.75,
  pitchGain=.65, rollGain=.8, restGain=.35,
  maxPitch=Math.PI/9, maxRoll=Math.PI/8, deadZone=.015,
}={}){
  const ranges=[[response,1,25],[recovery,1,25],[walkSpeed,.1,15],[pitchGain,0,1],
    [rollGain,0,1],[restGain,0,1],[maxPitch,0,Math.PI/4],[maxRoll,0,Math.PI/4],[deadZone,0,.05]]
  if(ranges.some(([v,min,max])=>!Number.isFinite(v)||v<min||v>max))
    throw new RangeError('camera slope profile')
  let pose=zero()
  function reset(){pose=zero()}
  function update(dt,body,{support,yaw=body.yaw,enabled=true}={}){
    if(!enabled){reset();return pose}
    if(!Number.isFinite(dt)||dt<=0)return pose
    let target=zero()
    const valid=body.grounded===true&&!body.deck&&support&&
      [support.x,support.y,support.z,yaw,body.moving].every(Number.isFinite)&&
      support.y>0&&Math.abs(Math.hypot(support.x,support.y,support.z)-1)<.01
    if(valid){
      const right=support.x*Math.cos(yaw)+support.z*Math.sin(yaw)
      const forward=support.x*Math.sin(yaw)-support.z*Math.cos(yaw)
      const moving=Math.max(0,Math.min(1,body.moving/walkSpeed))
      const gain=restGain+(1-restGain)*moving
      // Small native capsule/triangle noise on nominally level terrain
      // must not tilt the horizon. Continuous dead zone, not a snap.
      const angle=v=>Math.sign(v)*Math.max(0,Math.abs(v)-deadZone)
      target={pitch:cap(angle(-Math.atan2(forward,support.y))*gain*pitchGain,maxPitch),
        roll:cap(angle(-Math.atan2(right,support.y))*gain*rollGain,maxRoll)}
    }
    const blend=1-Math.exp(-dt*(valid?response:recovery))
    pose={pitch:pose.pitch+(target.pitch-pose.pitch)*blend,roll:pose.roll+(target.roll-pose.roll)*blend}
    if(target.pitch===0&&Math.abs(pose.pitch)<1e-7)pose.pitch=0
    if(target.roll===0&&Math.abs(pose.roll)<1e-7)pose.roll=0
    return pose
  }
  return {update,reset}
}
