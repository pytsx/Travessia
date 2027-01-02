import {chapterRun} from './story-beats.js'
import {checkpointStorage,checkpointJSON,checkpointChecksum} from '@travessia/engine'
import {validateAttributeCheckpoint} from '@travessia/engine/attributes'
import {validateRigidResidenceState} from '@travessia/engine/rigid-bodies'
import {terrainDocumentBounds} from './terrain-profile.js'
import {campaignOrder,isGraph,graphCheckpoint} from './campaign-graph.js'
import {validStudioWeatherCheckpoint,validStudioSpatialWeatherCheckpoint} from './environment.js'

const same=(a,b)=>checkpointJSON(a)===checkpointJSON(b)
const indexMatches=(map,ids)=>map&&typeof map==='object'&&!Array.isArray(map)&&
  same(Object.keys(map).sort(),ids.map(String).sort())
const natural=n=>Number.isSafeInteger(n)&&n>=0
const finite=(...values)=>values.every(Number.isFinite)
const attributes=(value,ids)=>value?.version===1&&Array.isArray(value.entities)&&
  same(value.entities.map(row=>row.id).sort(),ids.sort())&&!value.paused
function compatible(scene,state){
  if(!!scene.ecology!==!!state.ecology||scene.ecology&&(state.ecology?.version!==1||!validStudioSpatialWeatherCheckpoint(scene,state.elapsed,state.sky)))return false
  if(!scene.ecology&&state.sky!==undefined&&!validStudioWeatherCheckpoint(scene,state.time,state.sky))return false
  const {player:p,combat,patrol,observers,objects,actions}=state
  const limit=terrainDocumentBounds(scene).playable
  const inside=({x,z})=>Math.max(Math.abs(x),Math.abs(z))<=limit-.36
  if(!finite(state.time,p.x,p.z,p.pitch,p.yaw,p.y)||state.time<0||Math.abs(p.y)>.3||Math.abs(p.pitch)>1.6||!inside(p))return false
  const actors=scene.entities.filter(e=>e.character).map(e=>'actor-'+e.id)
  if(actors.length?!(natural(combat?.serial)&&Array.isArray(combat.cooldowns)&&
    combat.cooldowns.every(([id,t])=>actors.includes('actor-'+id)&&natural(t))&&
    attributes(combat.authority,['player',...actors])):combat!=null)return false
  const profile=scene.studioRecipes?.performance
  if(profile?!(natural(actions?.edge)&&natural(actions.availableAt)&&
    attributes(actions.service,profile.version===2?['player','entity-'+profile.tool]:['player'])&&
    validateAttributeCheckpoint(profile.attributes,'studio',actions.service)):actions!=null)return false
  const stationary=scene.studioRecipes?.links.filter(link=>scene.studioRecipes.items.some(i=>i.key===link.key&&i.kind==='behavior')).map(l=>l.target)??[]
  if(!indexMatches(observers,stationary)||!stationary.every(id=>observers[id].actor==='actor-'+id))return false
  const moving=scene.npcPatrols?.actors.map(a=>a.actorId)??[]
  if(!indexMatches(patrol,moving)||!moving.every(id=>{
    const {body:b,behavior}=patrol[id]
    return behavior.actor==='actor-'+id&&finite(b.x,b.z,b.y,b.yaw,b.vy,b.moving)&&inside(b)&&typeof b.grounded==='boolean'
  }))return false
  const dynamic=scene.entities.filter(e=>e.kind==='ball'||e.dynamic===true).map(e=>e.id)
  if(!!scene.operations!==!!state.operations)return false
  if(!indexMatches(objects,dynamic))return false
  // A durable checkpoint must be admissible by the native rigid host.
  // Use the solver's own state validator and the same playable bounds.
  return dynamic.every(id=>{
    const state=validateRigidResidenceState(objects[id])
    return Math.abs(state.translation.x)<=limit&&Math.abs(state.translation.z)<=limit
  })
}

// Native checkpoint envelope supplies canonical JSON, version and write
// conflicts. Only stable ids and accepted state cross the save boundary.
export function runStore(data,storage,worldAt,models=[]){
  const graph=isGraph(data),order=campaignOrder(data)
  const revision=checkpointChecksum(checkpointJSON({document:data.document,models}))
  const validate=v=>{
    const alt=v?.alternates??[]
    if(!Array.isArray(alt)||new Set(alt).size!==alt.length||!Array.isArray(v?.completed)||
      !alt.every(id=>order.includes(id)&&worldAt(id).mission.reply&&
        (v.completed.includes(id)||id===v.scene&&v.objective?.current!=='event')))return false
    if(v?.project!==data.id||v.revision!==revision||!order.includes(v.scene))return false
    if(graph){
      const expected=graphCheckpoint(data,worldAt,v)
      if(!expected||!same(v.completed,expected.completed)||!same(alt,expected.alternates)||!same(v.inventory,expected.inventory))return false
    }else if(!same(v.completed,order.slice(0,order.indexOf(v.scene)))||
      !same(v.inventory,v.completed.map(id=>{const m=worldAt(id).mission;return alt.includes(id)?m.reply.reward:m.reward}).filter(Boolean)))return false
    const world=worldAt(v.scene),c=world.bridgeCourse
    if(![v.scene,c?.from].filter(Boolean).includes(v.region)||typeof v.deck!=='boolean'||
      v.objective?.visit!==v.scene||!v.objective.current)return false
    // Even a mission without authored beats has a native objective run.
    // Admission must use the same path validator as campaignVisit.
    try{chapterRun(world.mission,v.scene,alt.includes(v.scene),v.objective)}catch{return false}
    if(v.runtime===null)return v.objective.completed.length===0&&v.region===v.scene&&!v.deck
    return compatible(world,v.runtime)
  }
  const provider=()=>({
    getItem:key=>storage.getItem(key)??null,
    setItem:(key,value)=>storage.setItem(key,value),
  })
  const port=checkpointStorage({storage:provider,app:'travessia-studio',schema:'campaign-'+data.id,
    revision,type:'visit',version:graph?3:2,validate})
  const entry=port.read()
  let serial=entry.serial??0,predecessor=entry.raw??null
  return {
    entry,
    write(value){
      // Finishing a campaign deletes the checkpoint and a new visit restarts
      // its serial. A stale handle must not mistake a different run with the
      // same serial for its predecessor. This is not a cross-tab lock.
      let raw
      try{raw=storage.getItem(port.key)??null}catch{return 'unavailable'}
      if(raw!==predecessor){
        const last=port.read()
        return ['missing','ok'].includes(last.status)?'conflict':last.status
      }
      const result=port.write({...value,project:data.id,revision},{expectedSerial:serial})
      if(result.status==='ok'){serial=result.serial;predecessor=result.raw}
      return result.status
    },
    clear(){
      const last=port.read()
      if(last.status==='ok'&&last.serial===serial&&last.raw===predecessor)storage.removeItem(port.key)
    }
  }
}
