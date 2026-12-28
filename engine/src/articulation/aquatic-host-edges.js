// Pure optional host edge budget. This takes only receipts from the existing
// native aquatic support gate, owns no force/pose/clock/movement, and does not
// replace the native recovery, clearance or read-only KCC probe.
// One instance per live articulated lease, not per simulation tick/impact.
export function createAquaticHostEdges(){
  let current=null,spentRecovery=0,assisted=0,spentProbe=0,denied=null,lostAfterDenial=false,accepted=false
  function observe(receipt){
    current=receipt
    if(denied!==null&&receipt&&!receipt.physicalFloorSupport)lostAfterDenial=true
  }
  const isWetHistory=()=>current&&current.decision!=='legacy'
  function eligibleRecovery(){
    return !accepted&&isWetHistory()&&current.decision==='existing-recover-candidate'&&
      current.physicalFloorSupport&&current.loadedRestTicks>=24&&Number.isSafeInteger(current.generation)&&
      current.generation>spentRecovery&&
      (denied===null||(lostAfterDenial&&current.generation>denied))
  }
  function recover(nativeRecover){
    if(!eligibleRecovery())return 'defer'
    spentRecovery=current.generation
    if(nativeRecover()===true){assisted=spentRecovery;return 'assisted'}
    return 'blocked'
  }
  function mayProbe(){
    return !accepted&&isWetHistory()&&current.adoptionDecision==='existing-probe-required'&&
      current.physicalFloorSupport&&Number.isSafeInteger(current.generation)&&current.generation>spentProbe&&
      (denied===null||(lostAfterDenial&&current.generation>denied&&assisted===current.generation))
  }
  // Invoke only INSIDE the existing handoff(adopt) callback, after the native
  // prepareHandoff clearance has succeeded. A clearance denial never spends
  // this budget. A native probe denial spends it for this support island.
  function probe(nativeProbe){
    if(!mayProbe())return false
    const generation=current.generation
    spentProbe=generation
    // Fail closed on callback failure or exception, no duplicate retry.
    denied=generation
    lostAfterDenial=false
    const ok=nativeProbe()===true
    if(ok){accepted=true;denied=null}
    return ok
  }
  // Optional tracking on the exact untouched legacy dry path. It does not
  // restrict or repeat legacy return values. If wet history begins while
  // support never actually broke, it cannot create a fake retry edge.
  function noteLegacyDenial(){
    if(!isWetHistory()){denied=0;lostAfterDenial=false}
  }
  return {observe,recover,mayProbe,probe,noteLegacyDenial,get receipt(){
    return Object.freeze({spentRecovery,assisted,spentProbe,denied,lostAfterDenial,accepted})
  }}
}
