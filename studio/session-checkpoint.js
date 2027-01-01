import {studioSegmentPlan} from './scene-transition.js'
import {sceneTransitionProgress} from '@travessia/engine/scene-transition'
import {checkpointJSON,checkpointChecksum,checkpointStorage} from '@travessia/engine'
import {validate} from './world.js'

// Campaign preview starts its authored visit afresh. The published game alone
// resumes its complete campaign checkpoint (objectives, inventory, runtime).
// The sandbox stores POSITION ONLY; it cannot be used during a campaign,
// including a temporary world reached through a discrete chapter transition.
export function studioPreviewCheckpoint(doc,assets,{campaign=false,requested=false}={},storage){
  if(!requested||campaign||doc.campaign)return null
  return studioSessionCheckpoint(doc,assets,storage)
}

// Session only, explicitly selected. World revision includes authored data
// and referenced GLB bytes, but not runtime actors, undo history or viewport.
export function studioSessionCheckpoint(doc,assets,storage=()=>globalThis.sessionStorage){
  const {axis,profile}=studioSegmentPlan(doc.sceneSegments),route=sceneTransitionProgress(profile)
  const valid=value=>!!value&&typeof value==='object'&&Number.isFinite(value.z)&&Math.abs(value.z)<=31.5&&
    Number.isFinite(value.x)&&Math.abs(value.x)<=31.5&&Number.isFinite(value.yaw)&&Number.isFinite(value.pitch)&&Math.abs(value.pitch)<=1.5&&
    route.zoneAt(value[axis])?.id===value.zone
  const models=[...new Set(doc.entities.filter(e=>e.kind==='glb').map(e=>e.asset))].sort().map(id=>{
    const bytes=assets.get(id)?.bytes
    if(!(bytes instanceof Uint8Array))throw Error('Modelo do checkpoint indisponível.')
    return [id,bytes.length,checkpointChecksum(bytes)]
  })
  const revision=checkpointChecksum(checkpointJSON({world:validate(doc),models}))
  const port=checkpointStorage({storage,app:'travessia-studio',schema:'continuous-preview',revision,type:'session',validate:valid})
  const entry=port.read()
  let serial=entry.serial??0,predecessor=entry.raw??null,status=entry.status,denied=false
  return Object.freeze({
    entry,revision,
    get status(){return status},
    denyRestore(){denied=true;status='blocked'},
    write(zone,body){
      if(denied||!['missing','ok'].includes(status))return
      const value={zone,x:body.x,z:body.z,yaw:body.yaw,pitch:body.pitch}
      const next=port.write(value,{expectedSerial:serial,expectedRaw:predecessor})
      status=next.status
      if(status==='ok'){serial=next.serial;predecessor=next.raw}
    }
  })
}
