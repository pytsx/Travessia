// Declarative world-operation authoring. Host-owned native actions and
// authoritative facts; no scripts, gameplay effects, renderer or clock here.
import {createObjectiveRun} from './game.js'
import {Channel} from './abilities.js'
import {defineInteractionActions,worldInteractions} from './world-interaction.js'

const finite=Number.isFinite
const identifier=v=>typeof v==='string'&&v.length<=48&&/^[a-z][a-z0-9-]*$/.test(v)
const entityId=v=>identifier(v)||(Number.isSafeInteger(v)&&v>=1)
const label=v=>typeof v==='string'&&v.trim().length>0&&v.length<=80
const assert=(ok,detail)=>{if(!ok)throw new TypeError('Invalid authored operations: '+detail)}
const exact=(v,keys)=>v&&Object.getPrototypeOf(v)===Object.prototype&&
  Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))
const frozenList=rows=>Object.freeze(rows.map(r=>Object.freeze({...r})))
const index=rows=>new Map(rows.map(r=>[r.id,r]))

export function validateAuthoredOperations(recipe,{actions,entities,bounds}){
  assert(actions&&Array.isArray(entities)&&entities.every(entityId)&&new Set(entities).size===entities.length&&entities.length<=256,'host entity IDs')
  const hostActions=defineInteractionActions(Object.values(actions))
  assert(exact(bounds,['minX','maxX','minZ','maxZ'])&&Object.values(bounds).every(finite)&&bounds.minX<bounds.maxX&&bounds.minZ<bounds.maxZ,'world bounds')
  assert(exact(recipe,['version','id','targets','markers','objectives','initial'])&&[1,2].includes(recipe.version)&&identifier(recipe.id),'version/id/fields')
  const {targets,markers,objectives,initial}=recipe
  assert(Array.isArray(targets)&&targets.length<=128&&Array.isArray(markers)&&markers.length<=128&&Array.isArray(objectives)&&objectives.length>0&&objectives.length<=128,'capacities')
  const ids=new Set(entities),usedEntities=new Set(),usedIds=new Set()
  for(const t of targets){
    assert(exact(t,['id','entityId','actionId','label'])&&identifier(t.id)&&!usedIds.has(t.id)&&ids.has(t.entityId)&&!usedEntities.has(t.entityId)&&identifier(t.actionId)&&Object.hasOwn(hostActions,t.actionId)&&label(t.label),'target/action/entity')
    usedIds.add(t.id);usedEntities.add(t.entityId)
  }
  const markerIds=new Set()
  for(const m of markers){
    assert(exact(m,['id','x','z','radius','label'])&&identifier(m.id)&&!markerIds.has(m.id)&&!usedIds.has(m.id)&&label(m.label)&&[m.x,m.z,m.radius].every(finite)&&
      m.radius>=.25&&m.radius<=16&&m.x-m.radius>=bounds.minX&&m.x+m.radius<=bounds.maxX&&m.z-m.radius>=bounds.minZ&&m.z+m.radius<=bounds.maxZ,'marker/bounds')
    markerIds.add(m.id);usedIds.add(m.id)
  }
  const targetIds=new Set(targets.map(t=>t.id)),objectiveIds=new Set()
  for(const o of objectives){
    const interaction=o?.kind==='interaction',hold=o?.kind==='hold'
    assert(exact(o,['id','kind',interaction?'targetId':'markerId','next',...(hold?['durationTicks']:[])])&&identifier(o.id)&&!objectiveIds.has(o.id)&&
      (interaction?targetIds.has(o.targetId):(o.kind==='reach'||hold)&&markerIds.has(o.markerId))&&(o.next===null||identifier(o.next)),'objective/reference')
    if(hold)assert(recipe.version===2&&Number.isSafeInteger(o.durationTicks)&&o.durationTicks>=1&&o.durationTicks<=36000,'hold duration/version')
    objectiveIds.add(o.id)
  }
  assert(recipe.version===1||objectives.some(o=>o.kind==='hold'),'v2 requires hold objective')
  assert(objectiveIds.has(initial)&&objectives.every(o=>o.next===null||objectiveIds.has(o.next)),'initial/successor')
  const graph=index(objectives),visited=new Set()
  for(let node=initial;node!==null;node=graph.get(node).next){assert(!visited.has(node),'cycle');visited.add(node)}
  assert(visited.size===objectives.length,'unreachable objective')
  // Copy only the verified plain-data fields; callers cannot change a live
  // runtime through references to the authored JSON.
  return Object.freeze({version:recipe.version,id:recipe.id,targets:frozenList(targets),markers:frozenList(markers),
    objectives:frozenList(objectives),initial})
}

export function authoredOperations(recipe,{actions,entities,bounds,visit,sourceId,host,eventCapacity=128,saved}){
  const authoring=validateAuthoredOperations(recipe,{actions,entities,bounds})
  assert(entityId(sourceId)&&host&&['actor','position','authorize','visible','commit','canReach'].every(k=>typeof host[k]==='function'),'host/source')
  const targets=index(authoring.targets),markers=index(authoring.markers),objectives=index(authoring.objectives)
  const capacity=new Map(),facts=new Map()
  for(const o of authoring.objectives)if(o.kind==='interaction')capacity.set(o.targetId,(capacity.get(o.targetId)??0)+1)
  const channel=new Channel() // Same continuous-target accumulator used by game trials.
  const handlers=Object.fromEntries(authoring.objectives.map(o=>[o.id,()=>{
    if(o.kind==='interaction')return (facts.get(o.targetId)??0)>0
    const actor=host.actor(sourceId),m=markers.get(o.markerId)
    const eligible=!!actor&&finite(actor.x)&&finite(actor.z)&&Math.hypot(actor.x-m.x,actor.z-m.z)<=m.radius&&host.canReach(sourceId,actor,m)===true
    // step() already enforces one native fixed tick; integral units avoid
    // rounding at an authored tick boundary. Loss of eligibility resets.
    return o.kind==='hold'?channel.update(eligible?o.id:null,1,o.durationTicks)>=1:eligible
  }]))
  const objective=createObjectiveRun({id:authoring.id,quests:authoring.objectives},handlers,{visit,initial:authoring.initial,saved:saved?.objective})
  if(saved!==undefined){
    assert(saved?.objective&&Array.isArray(saved.facts)&&saved.facts.length<=capacity.size,'saved operations')
    for(const [id,count] of saved.facts){
      assert(!facts.has(id)&&capacity.has(id)&&Number.isSafeInteger(count)&&count>0&&count<=capacity.get(id),'saved interaction')
      facts.set(id,count)
    }
    if(saved.hold){
      const goal=objectives.get(objective.current)
      assert(goal?.kind==='hold'&&Number.isSafeInteger(saved.hold)&&saved.hold>0&&saved.hold<goal.durationTicks,'saved hold')
      channel.update(goal.id,saved.hold,goal.durationTicks)
    }
  }
  // Existing interaction authority provides focus/LOS/claims/revalidation and
  // marker-timed single commits. Stable authored IDs map to host entity IDs;
  // event colors/audio/animation never advance an objective.
  const interactions=worldInteractions({actions,actor:id=>host.actor(id),actorCapacity:1,targetCapacity:128,eventCapacity,
    candidates:id=>{
      if(id!==sourceId)return []
      const result=[]
      for(const t of authoring.targets){
        const position=host.position(t.entityId,t.actionId)
        if(position)result.push({id:t.id,actionId:t.actionId,position})
      }
      return result
    },
    authorize:(source,target,def)=>host.authorize(source,targets.get(target.id),def)===true,
    visible:(source,from,target)=>host.visible(source,from,targets.get(target.id),target.position)===true,
    commit:event=>{
      const descriptor=targets.get(event.targetId)
      const accepted=host.commit(event,descriptor)===true
      // Record after the authoritative host commit. Do not inspect/drop an
      // event queue to drive progress; a presentation overflow is harmless.
      if(accepted&&capacity.has(event.targetId)){
        const count=facts.get(event.targetId)??0
        facts.set(event.targetId,Math.min(count+1,capacity.get(event.targetId)))
      }
      return accepted
    }
  })
  let disposed=false,busy=false
  const available=()=>{if(disposed)throw Error('Authored operations disposed');if(busy)throw Error('Recursive authored operations mutation')}
  return Object.freeze({
    authoring,
    get tick(){return interactions.tick},
    resolve(){available();return interactions.resolve(sourceId)},
    request(sequence,choice){available();return interactions.request(sourceId,sequence,choice)},
    cancel(reason){available();return interactions.cancel(sourceId,reason)},
    step(nextTick){
      available();busy=true
      try{
        interactions.step(nextTick)
        const changed=objective.step()
        if(changed){
          const o=objectives.get(changed.from)
          if(o.kind==='interaction'){
            const count=facts.get(o.targetId)-1
            if(count)facts.set(o.targetId,count);else facts.delete(o.targetId)
          }
        }
        return changed
      }finally{busy=false}
    },
    checkpoint(){
      available()
      assert(!interactions.action(sourceId),'interaction in progress')
      return {objective:objective.snapshot(),facts:[...facts],hold:channel.target===objective.current?channel.elapsed:0}
    },
    status(){
      available()
      const current=objective.current,goal=current===null?null:objectives.get(current)
      return Object.freeze({objective:objective.snapshot(),goal,
        marker:goal?.kind==='reach'||goal?.kind==='hold'?markers.get(goal.markerId):null,
        interaction:interactions.action(sourceId),
        ...(goal?.kind==='hold'?{hold:Object.freeze({elapsedTicks:channel.target===goal.id?channel.elapsed:0,
          durationTicks:goal.durationTicks,fraction:channel.target===goal.id?Math.min(1,channel.elapsed/goal.durationTicks):0})}:{})})
    },
    drainEvents(){available();return interactions.drainEvents()},
    dispose(){if(disposed)return;available();interactions.dispose();facts.clear();disposed=true}
  })
}
