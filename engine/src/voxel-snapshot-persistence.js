// Local, bounded optional voxel save adapter. Native edit commit stays owned
// by the caller; persistence success never determines geometry authority.
// Keep existing keys and exact v1 snapshots for worlds without SI events.
import {createVoxelField,voxelRecipe} from './voxel-world.js'
import {maxSnapshotText} from './voxel-leases.js'
export const voxelSnapshotTextLimit=maxSnapshotText // UTF-16 code units, not bytes/quota
const result=(status,extra={})=>Object.freeze({status,...extra})
const validText=text=>typeof text==='string'&&text.length<=voxelSnapshotTextLimit
const reason=error=>error?.name==='QuotaExceededError'||error?.name==='NS_ERROR_DOM_QUOTA_REACHED'?'quota':error?.name==='SecurityError'||error?.name==='NotAllowedError'?'denied':'unavailable'
function validateSnapshot(recipe,value){
 if(value===null||value===undefined)throw RangeError('Missing voxel snapshot')
 return createVoxelField(recipe,value).snapshot()
}
function decode(recipe,text){
 if(!validText(text))throw RangeError('Voxel snapshot text limit')
 return validateSnapshot(recipe,JSON.parse(text))
}
// Explicit download/upload can use these without touching storage or native
// geometry. Import is a validated proposal only, scoped to the exact recipe.
export function exportVoxelSnapshot(recipe,snapshot){
 const text=JSON.stringify(validateSnapshot(voxelRecipe(recipe),snapshot))
 if(!validText(text))throw RangeError('Voxel snapshot text limit')
 return text
}
export function importVoxelSnapshot(recipe,text){
 try{return result('validated',{snapshot:decode(voxelRecipe(recipe),text)})}
 catch{return result('invalid')}
}
export function createVoxelSnapshotPersistence({recipe,key,storage=()=>globalThis.localStorage}={}){
 const canonical=voxelRecipe(recipe)
 if(typeof key!=='string'||!key.length||key.length>256||typeof storage!=='function')throw TypeError('Invalid voxel snapshot storage port')
 let observed,baseline=false,lastRead
 function port(operation){
  try{
   const p=storage()
   if(!p||typeof p.getItem!=='function'||operation==='write'&&typeof p.setItem!=='function')return result('unavailable')
   return result('available',{port:p})
  }catch(error){return result(reason(error))}
 }
 function read(){
  baseline=false;observed=undefined;lastRead=undefined
  const access=port('read');if(access.status!=='available'){lastRead=access.status;return access}
  let raw
  try{raw=access.port.getItem(key)}catch(error){lastRead=reason(error);return result(lastRead)}
  if(raw===null){observed=null;baseline=true;return result('empty')}
  try{const snapshot=decode(canonical,raw);observed=raw;baseline=true;return result('loaded',{snapshot,revision:snapshot.revision})}
  catch{lastRead='invalid-existing';return result('invalid')}
 }
 function write(snapshot){
  let next,text
  try{next=validateSnapshot(canonical,snapshot);text=JSON.stringify(next);if(!validText(text))throw RangeError('Voxel snapshot text limit')}catch{return result('invalid')}
  if(!baseline)return result(['denied','quota','unavailable'].includes(lastRead)?lastRead:'blocked',{reason:lastRead??'read-first',revision:next.revision})
  const access=port('write');if(access.status!=='available')return result(access.status,{revision:next.revision})
  let current
  try{current=access.port.getItem(key)}catch(error){return result(reason(error),{revision:next.revision})}
  if(current!==observed)return result('conflict',{revision:next.revision})
  if(current!==null){
   const prior=decode(canonical,current)
   // A fixed tick may pass with no mesh revision. Only the clock may
   // advance on that revision, including while occupancy defers a return.
   const tickOnly=prior.version===2&&next.version===2&&prior.timeline.leases.length&&
     next.timeline.tick>prior.timeline.tick&&text===JSON.stringify({...prior,timeline:{...prior.timeline,tick:next.timeline.tick}})
   if(next.revision<prior.revision||next.revision===prior.revision&&!tickOnly&&text!==JSON.stringify(prior))return result('conflict',{revision:next.revision})
  }
  // A different tab may still race between get/set. Web Storage offers no
  // transaction/CAS; this avoids blindly overwriting known divergent data.
  try{access.port.setItem(key,text)}catch(error){return result(reason(error),{revision:next.revision})}
  try{
   if(access.port.getItem(key)!==text){baseline=false;lastRead='unverified';return result('unverified',{revision:next.revision})}
  }catch(error){baseline=false;lastRead='unverified';return result('unverified',{reason:reason(error),revision:next.revision})}
  observed=text;return result('saved',{revision:next.revision,scope:'local-storage'})
 }
 function reset(){
  if(!baseline)return result('blocked')
  try{
   const p=storage()
   if(p.getItem(key)!==observed)return result('conflict')
   p.removeItem(key)
   if(p.getItem(key)!==null){baseline=false;return result('unverified')}
   observed=null
   return result('empty')
  }catch(error){return result(reason(error))}
 }
 return Object.freeze({read,write,reset,export:snapshot=>exportVoxelSnapshot(canonical,snapshot),import:text=>importVoxelSnapshot(canonical,text)})
}
