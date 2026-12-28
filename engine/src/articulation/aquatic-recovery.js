// Admission evidence only, not another motor, physics owner or recovery
// solver. The existing native controller/probe remains authoritative.
const finite=Number.isFinite
const id=v=>typeof v==='string'&&v.length>0&&v.length<=64
const validBool=v=>typeof v==='boolean'
const failure=()=>{throw RangeError('Invalid aquatic support witness')}
export function classifyAquaticSupport({mass,fluid=[],contacts=[],reactions=[],supports=[],phase,
  restReady=false,reachableFloor=false,recoverAllowed=false}={}){
  if(!finite(mass)||mass<=0||!Array.isArray(fluid)||fluid.length>120||!Array.isArray(contacts)||
    !Array.isArray(reactions)||!Array.isArray(supports)||!supports.every(id)||new Set(supports).size!==supports.length||
    !id(phase)||![restReady,reachableFloor,recoverAllowed].every(validBool))failure()
  let wetVolume=0,displacedMass=0
  for(const r of fluid){
    if(!r||!finite(r.wetVolume)||r.wetVolume<0||!finite(r.displacedMass)||r.displacedMass<0||
      (r.wetVolume===0)!==(r.displacedMass===0))failure()
    wetVolume+=r.wetVolume;displacedMass+=r.displacedMass
  }
  if(!finite(wetVolume)||!finite(displacedMass))failure()
  // The existing native controller already filters floor-like normals and
  // reports actual solver reactions. Require both positive reaction and
  // measured contact within the same 2mm criterion; a geometric touch alone
  // supplies neither load nor ownership. Do not invent a second support test.
  const touching=new Set(),loads=new Map()
  for(const c of contacts){if(!c||!id(c.id)||!finite(c.signed))failure();if(c.signed<=.002)touching.add(c.id)}
  for(const r of reactions){if(!r||!id(r.id)||!finite(r.ns)||r.ns<0)failure();if(r.ns>0&&touching.has(r.id))loads.set(r.id,(loads.get(r.id)??0)+r.ns)}
  const loaded=[...loads.keys()].sort(),pads=supports.filter(s=>loads.has(s)).sort(),groundNs=[...loads.values()].reduce((a,v)=>a+v,0),buoyancyRatio=displacedMass/mass
  if(!finite(groundNs)||!finite(buoyancyRatio))failure()
  const wet=wetVolume>0,fluidDominant=wet&&buoyancyRatio>=1
  const physicalFloorSupport=loaded.length>0&&!fluidDominant
  const mode=!wet?'dry':fluidDominant?'floating':pads.length?'wading':loaded.length?'wet-floor-supported':'submerged-unsupported'
  // Keep the real existing rest/clearance/handoff authorities. In wet
  // support, invite only an existing recovery request after a genuine stable
  // rest and reachable floor. Prone hands/trunk may be legitimate support;
  // a standing sole pair is still required by the actual later native gate.
  const admission=physicalFloorSupport&&phase==='resting'&&restReady&&reachableFloor&&recoverAllowed
  const handoff=physicalFloorSupport&&phase==='controlled'&&pads.length>0&&reachableFloor
  return Object.freeze({mode,wet,wetVolume,displacedMass,buoyancyRatio,fluidDominant,groundNs,
    loaded:Object.freeze(loaded),pads:Object.freeze(pads),physicalFloorSupport,
    recovery:wet?(admission?'existing-recover-eligible':'defer'):'legacy',
    adoption:wet?(handoff?'existing-probe-required':'defer'):'legacy',supportAdmission:admission,supportHandoff:handoff})
}

// Optional future host adapter: observe a genuine support re-entry, then
// spend at most one recovery request per continuous physical support island.
// This grants no pose, force, transfer, teleport or automatic cancellation.
// A never-wet actor remains on its exact existing dry path. Once wetted,
// losing support keeps the native lease; do not manufacture a get-up in
// water or reset the existing recovery budget. Caller applies any actual
// allowed request through the original native controller and probe.
export function createAquaticRecoveryEligibility(){
  // Use the same 24 fixed-tick stable rest witness already used by the
  // existing intent controller, additionally requiring actual load on each
  // witnessed tick. No wall-clock or independent simulation step. A gap or
  // unsupported frame cannot be counted as stable loaded rest.
  const restTicksRequired=24
  let encounteredWet=false,openSupport=false,generation=0,spent=0,current=null,lastTick=-1,loadedRestTicks=0
  function observe(input){
    const sample=classifyAquaticSupport(input),tick=input.tick
    if(!Number.isSafeInteger(tick)||tick<0||tick<=lastTick)failure()
    if(tick!==lastTick+1||!sample.physicalFloorSupport||input.phase!=='resting')loadedRestTicks=0
    if(sample.physicalFloorSupport&&input.phase==='resting')loadedRestTicks=Math.min(restTicksRequired,loadedRestTicks+1)
    lastTick=tick
    encounteredWet||=sample.wet
    if(!encounteredWet){
      current=Object.freeze({...sample,decision:'legacy',adoptionDecision:'legacy',generation:null,loadedRestTicks})
      return current
    }
    if(!sample.physicalFloorSupport)openSupport=false
    else if(!openSupport){openSupport=true;generation++}
    const decision=sample.supportAdmission&&loadedRestTicks>=restTicksRequired?(spent===generation?'already-requested':'existing-recover-candidate'):'defer'
    const adoptionDecision=sample.supportHandoff?'existing-probe-required':'defer'
    current=Object.freeze({...sample,decision,adoptionDecision,generation:openSupport?generation:null,loadedRestTicks})
    return current
  }
  function reserve(token){
    if(!Number.isSafeInteger(token)||!current||current.decision!=='existing-recover-candidate'||token!==generation||spent===generation||!openSupport)return false
    spent=generation;return true
  }
  return {observe,reserve,get current(){return current}}
}
