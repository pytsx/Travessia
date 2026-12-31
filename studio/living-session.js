import {checkpointStorage,checkpointJSON,checkpointChecksum} from '@travessia/engine'

// A standalone export has no campaign slot. Keep the world revision and
// concurrent writer check from the native checkpoint store, including file://.
export function livingSession(doc,storage=()=>globalThis.localStorage){
 const revision=checkpointChecksum(checkpointJSON(doc))
 const port=checkpointStorage({storage,app:'travessia-studio',schema:'ecosystem-v1',revision,type:'world',
  validate:v=>v?.ecology?.version===1&&v.sky?.version===1&&Number.isFinite(v.elapsed)&&v.elapsed>=0})
 const entry=port.read()
 let serial=entry.serial??0,status=entry.status
 return {
  initial:entry.value,get status(){return status},
  reject(){status='incompatible'},
  save(env,climate){
   if(!['ok','missing'].includes(status))return false
   const r=port.write({ecology:env.checkpoint(),sky:climate.checkpoint(),elapsed:climate.elapsed},{expectedSerial:serial})
   status=r.status
   if(status!=='ok')return false
   serial=r.serial
   return true
  }
 }
}
