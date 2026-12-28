// Optional ground presentation only. Native support and eye remain caller
// authority. Never filter an airborne, vehicle, dash, free/third-person cut.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v))
const validNormal=n=>n&&[n.x,n.y,n.z].every(Number.isFinite)&&n.y>0&&Math.abs(Math.hypot(n.x,n.y,n.z)-1)<.01
const unit=n=>{const l=Math.hypot(n.x,n.y,n.z);return {x:n.x/l,y:n.y/l,z:n.z/l}}
export function createCameraTerrainStability({
  eyeResponse=10,maxEyeCorrection=.08,normalResponse=18,groundedHold=.05,maxVerticalSpeed=12
}={}){
  const ranges=[[eyeResponse,1,25],[maxEyeCorrection,0,.08],[normalResponse,1,40],[groundedHold,0,.05],[maxVerticalSpeed,1,20]]
  if(ranges.some(([v,min,max])=>!Number.isFinite(v)||v<min||v>max))throw RangeError('camera terrain stability profile')
  let trackedEye=null,lastEye=null,velocity=0,normal=null,missing=0,lastPosition=null
  function reset(){trackedEye=lastEye=null;velocity=0;normal=null;missing=0;lastPosition=null}
  function update(dt,body,{eye,support,enabled=true}={}){
    if(!Number.isFinite(eye))throw RangeError('camera terrain eye')
    if(!enabled||body.grounded!==true||body.deck||body.dash>0||!Number.isFinite(dt)||dt<0||dt>.1){
      reset();return {eye,support}
    }
    if(dt===0)return {eye:trackedEye===null?eye:clamp(trackedEye,eye-maxEyeCorrection,eye+maxEyeCorrection),support:missing>groundedHold+1e-9?null:normal??support}
    const position=[body.x,body.z].every(Number.isFinite)?{x:body.x,z:body.z}:null
    const cut=position&&lastPosition&&Math.hypot(position.x-lastPosition.x,position.z-lastPosition.z)>Math.max(.45,15*dt)
    if(trackedEye===null||cut||Math.abs(eye-lastEye)>.7){
      trackedEye=eye;velocity=0
      normal=null;missing=0
    }else{
      // Constant-velocity alpha-beta tracker with a repeated decaying pole.
      // A continuous grade follows its true vertical trend rather than the
      // steady offset of an extra low-pass. Bound correction around the
      // accepted eye so spikes cannot move the camera far from its body.
      const decay=Math.exp(-eyeResponse*dt),alpha=1-decay*decay,beta=(1-decay)**2
      const predicted=trackedEye+velocity*dt,residual=eye-predicted
      trackedEye=clamp(predicted+alpha*residual,eye-maxEyeCorrection,eye+maxEyeCorrection)
      velocity=clamp(velocity+beta*residual/dt,-maxVerticalSpeed,maxVerticalSpeed)
    }
    lastEye=eye;lastPosition=position
    // Only bridge a short missing query while the real controller still
    // reports grounded. An actual airborne event never keeps stale support.
    if(validNormal(support)){
      missing=0
      if(!normal)normal=unit(support)
      else{
        const b=1-Math.exp(-normalResponse*dt)
        normal=unit({x:normal.x+(support.x-normal.x)*b,y:normal.y+(support.y-normal.y)*b,z:normal.z+(support.z-normal.z)*b})
      }
    }else{
      missing+=dt
      if(missing>groundedHold+1e-9){
        // Never publish a stale support after the bounded hold. Reacquire
        // the next *valid* native normal smoothly from neutral, avoiding a
        // second artificial impulse at the first observed contact.
        normal=normal?{x:0,y:1,z:0}:null
        return {eye:trackedEye,support:null}
      }
    }
    return {eye:trackedEye,support:normal}
  }
  return {update,reset}
}
