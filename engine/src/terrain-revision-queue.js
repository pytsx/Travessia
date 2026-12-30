// Revision gate for an inactive view of an authoritative terrain. Callers own
// actual mutability and must refuse activation until ready. One explicit work
// call prepares or applies at most one part; no background frame is promised.
export function terrainRevisionQueue({revision=0,preparePart}){
 if(!Number.isSafeInteger(revision)||revision<0||typeof preparePart!=='function')throw RangeError('Invalid terrain revision queue')
 let target=revision,applied=revision,pending=new Map(),prepared=null,failure=null,workSerial=0
 const ready=()=>!failure&&pending.size===0&&prepared===null&&applied===target
 function stage(parts,next){
  if(failure||!Number.isSafeInteger(next)||next!==target+1||!Array.isArray(parts)||!parts.length||parts.some(p=>!Number.isInteger(p)||p<0))throw Error('Invalid terrain revision stage')
  const old={target,pending,prepared,applied},serial=workSerial
  let committed=false
  return {commit(){
   if(committed||failure||target!==old.target||workSerial!==serial)throw Error('Stale terrain revision stage')
   committed=true;pending=new Map(pending)
   for(const part of parts){pending.set(part,next);if(prepared?.part===part)prepared=null}
   target=next
  },rollback(){
   if(!committed)return
   if(target!==next||workSerial!==serial)throw Error('Cannot undo terrain revision after work')
   target=old.target;pending=old.pending;prepared=old.prepared;applied=old.applied;committed=false
  }}
 }
 function work(){
  if(failure||ready())return false
  workSerial++
  try{
   if(!prepared){
    const part=Math.min(...pending.keys()),version=pending.get(part),stage=preparePart(part,version,target)
    if(typeof stage?.commit!=='function'||typeof stage?.rollback!=='function')throw Error('Invalid staged terrain part')
    prepared={part,version,stage};return true
   }
   const {part,version,stage}=prepared
   if(pending.get(part)!==version)throw Error('Obsolete terrain revision stage')
   try{stage.commit()}catch(error){try{stage.rollback()}catch(rollback){throw new AggregateError([error,rollback],'Terrain staging rollback failed')}throw error}
   prepared=null;pending.delete(part)
   if(!pending.size)applied=target
   return true
  }catch(error){failure=error;return false}
 }
 return Object.freeze({stage,work,get ready(){return ready()},get failed(){return failure!==null},get failure(){return failure},
  get targetRevision(){return target},get appliedRevision(){return applied},get pendingParts(){return [...pending.keys()].sort((a,b)=>a-b)}})
}
