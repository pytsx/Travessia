import {checkpointStorage,checkpointJSON,checkpointChecksum} from '@travessia/engine'
import {validStudioSpatialWeatherCheckpoint} from './environment.js'

// A standalone export has no campaign slot. Keep the world revision and
// concurrent writer check from the native checkpoint store, including file://.
export function livingSession(doc,storage=()=>globalThis.localStorage){
 const revision=checkpointChecksum(checkpointJSON(doc))
 const port=checkpointStorage({storage,app:'travessia-studio',schema:'ecosystem-v1',revision,type:'world',
  validate:v=>v?.ecology?.version===1&&validStudioSpatialWeatherCheckpoint(doc,v.elapsed,v.sky)})
 const entry=port.read()
 let serial=entry.serial??0,predecessor=entry.raw??null,status=entry.status
 let ecologyIdentity=entry.value?.ecology?.identity
 return {
  initial:entry.value,get status(){return status},
  reject(){status='incompatible'},
  save(env,climate){
   if(!['ok','missing'].includes(status))return false
   // The native ecology identity binds terrain, habitat and its durable
   // resources. A different, otherwise valid world cannot replace this
   // admitted predecessor. A missing slot acquires its first successful
   // writer's identity; document-to-native binding belongs to the host.
   const ecology=env.checkpoint()
   if(typeof ecology?.identity!=='string'||!ecology.identity||
      (ecologyIdentity!==undefined&&ecology.identity!==ecologyIdentity))return false
   // A cleared and recreated standalone slot can reuse a serial. Preserve
   // the exact predecessor admitted by this owner, even after the other
   // owner reuses the same serial. This is not a cross-tab lock.
   const r=port.write({ecology,sky:climate.checkpoint(),elapsed:climate.elapsed},{expectedSerial:serial,expectedRaw:predecessor})
   status=r.status
   if(status!=='ok')return false
   serial=r.serial;predecessor=r.raw;ecologyIdentity=ecology.identity
   return true
  }
 }
}
