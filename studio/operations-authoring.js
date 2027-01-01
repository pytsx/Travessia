import {terrainDocumentBounds} from './terrain-profile.js'
const profileOperationBounds=doc=>{const p=terrainDocumentBounds(doc).playable;return {minX:-p,maxX:p,minZ:-p,maxZ:p}}
// Studio owns the allowed harmless actions and authoring policy. V1 operations
// use the current bounded authored world and actual host authority.
import {defineInteractionActions,validateAuthoredOperations} from '@travessia/engine'
import {declaredOperationActions,resolvedOperationActions,requireOperationModelBindings} from './operation-model-capabilities.js'

export const studioOperationActions=defineInteractionActions([
  {id:'push',range:2.25,height:1.15,halfAngle:Math.PI/3,durationTicks:18,commitTick:9},
  {id:'checkpoint-switch',range:2.25,height:1.15,halfAngle:Math.PI/3,durationTicks:8,commitTick:4}
])
export const operationActionLabels=Object.freeze({push:'Empurrar','checkpoint-switch':'Ativar checkpoint'})
export const operationBounds=Object.freeze({minX:-32,maxX:32,minZ:-32,maxZ:32})
export const supportsOperations=doc=>doc?.worldSize===undefined||[64,256].includes(doc.worldSize)
export function entityOperationActions(doc,entity,resolveAsset){
  return supportsOperations(doc)?resolvedOperationActions(entity,resolveAsset):[]
}
export const operationConfig=doc=>({actions:studioOperationActions,entities:doc.entities.filter(e=>doc.terrainProfile===undefined||Math.abs(e.x)<=terrainDocumentBounds(doc).playable&&Math.abs(e.z)<=terrainDocumentBounds(doc).playable).map(e=>e.id),bounds:doc.terrainProfile===undefined?(doc.worldSize===256?{minX:-128,maxX:128,minZ:-128,maxZ:128}:operationBounds):profileOperationBounds(doc)})
export function validateStudioOperations(doc,recipe=doc.operations){
  if(recipe===undefined)return undefined
  if(!supportsOperations(doc))throw Error('Dimensão de mundo inválida para operações autoradas.')
  const validated=validateAuthoredOperations(recipe,operationConfig(doc))
  for(const target of validated.targets){
    const entity=doc.entities.find(e=>e.id===target.entityId)
    if(!declaredOperationActions(entity).includes(target.actionId))
      throw Error('A entidade #'+target.entityId+' não suporta '+(operationActionLabels[target.actionId]??target.actionId)+'.')
  }
  // The native Studio operation session consumes a static checkpoint once
  // per visit. Reusing its target in another interaction objective could
  // never complete, including after reopening the saved activated set.
  // Keep the generic graph and repeatable physical pushes unchanged.
  const singleUse=new Set(validated.targets.filter(t=>t.actionId==='checkpoint-switch').map(t=>t.id))
  const used=new Set()
  for(const goal of validated.objectives)if(goal.kind==='interaction'&&singleUse.has(goal.targetId)){
    if(used.has(goal.targetId))throw Error('Checkpoint '+goal.targetId+' só pode ser ativado uma vez por visita.')
    used.add(goal.targetId)
  }
  return validated
}
function ordered(recipe){
  if(!recipe)return []
  const index=new Map(recipe.objectives.map(o=>[o.id,o])),result=[]
  for(let node=recipe.initial;node!==null;node=index.get(node).next)result.push(index.get(node))
  return result
}
export function operationSteps(doc){
  const r=validateStudioOperations(doc)
  if(!r)return []
  const targets=new Map(r.targets.map(t=>[t.id,t])),markers=new Map(r.markers.map(m=>[m.id,m]))
  return ordered(r).map(o=>Object.freeze({id:o.id,kind:o.kind,
    ...(o.kind==='interaction'?{target:targets.get(o.targetId)}:{marker:markers.get(o.markerId),...(o.kind==='hold'?{durationTicks:o.durationTicks}:{})})}))
}
const nextId=(prefix,rows)=>{
  const existing=new Set(rows.map(r=>r.id))
  // At most 128 descriptors; imported large numeric suffixes cannot overflow
  // a serial. Surviving IDs stay stable across every edit/reorder.
  for(let serial=1;serial<=129;serial++)if(!existing.has(prefix+'-'+serial))return prefix+'-'+serial
  throw Error('Limite de identidades.')
}
const blank=()=>({version:1,id:'studio-operations',targets:[],markers:[],objectives:[],initial:null})
const interactionFields=d=>({entityId:d.entityId,actionId:d.actionId,label:d.label})
const markerFields=d=>({x:d.x,z:d.z,radius:d.radius,label:d.label})

// Edit the ordered objective path without changing IDs of existing steps.
// Validate the entire proposed recipe before returning; the caller can only
// enter it in the existing document history after this succeeds.
export function editStudioOperations(doc,command,resolveAsset){
  const r=structuredClone(validateStudioOperations(doc)??blank())
  const path=ordered(r)
  const at=path.findIndex(o=>o.id===command.id)
  let selection=command.id??null
  if(command.type==='add'){
    const id=nextId('objective',path),draft=command.step
    if(draft.kind==='interaction'){
      const targetId=nextId('target',r.targets)
      r.targets.push({id:targetId,...interactionFields(draft)})
      path.push({id,kind:'interaction',targetId,next:null})
    }else if(draft.kind==='reach'||draft.kind==='hold'){
      const markerId=nextId('marker',r.markers)
      r.markers.push({id:markerId,...markerFields(draft)})
      path.push({id,kind:draft.kind,markerId,next:null,...(draft.kind==='hold'?{durationTicks:draft.durationTicks}:{})})
    }else throw Error('Tipo de etapa inválido.')
    selection=id
  }else{
    if(at<0)throw Error('Etapa inexistente.')
    const o=path[at]
    if(command.type==='update'){
      const d=command.step
      if(d.kind!==o.kind)throw Error('Crie outra etapa para mudar o tipo.')
      if(o.kind==='interaction'){
        const t=r.targets.find(t=>t.id===o.targetId)
        Object.assign(t,interactionFields(d))
      }else{
        Object.assign(r.markers.find(m=>m.id===o.markerId),markerFields(d))
        if(o.kind==='hold')o.durationTicks=d.durationTicks
      }
    }else if(command.type==='move'){
      if(![-1,1].includes(command.direction))throw Error('Direção inválida.')
      const to=at+command.direction
      if(to>=0&&to<path.length)[path[at],path[to]]=[path[to],path[at]]
    }else if(command.type==='remove'){
      path.splice(at,1)
      if(o.kind==='interaction'&&!path.some(n=>n.kind==='interaction'&&n.targetId===o.targetId))r.targets=r.targets.filter(t=>t.id!==o.targetId)
      if(o.kind!=='interaction'&&!path.some(n=>n.kind!=='interaction'&&n.markerId===o.markerId))r.markers=r.markers.filter(m=>m.id!==o.markerId)
      selection=path[Math.min(at,path.length-1)]?.id??null
    }else throw Error('Edição inválida.')
  }
  if(!path.length)return Object.freeze({recipe:undefined,selection:null})
  r.version=path.some(o=>o.kind==='hold')?2:1
  r.initial=path[0].id
  r.objectives=path.map((o,i)=>({...o,next:path[i+1]?.id??null}))
  const recipe=validateStudioOperations(doc,r)
  requireOperationModelBindings({...doc,operations:recipe},resolveAsset)
  return Object.freeze({recipe,selection})
}

// UI trace is a projection of the actual runtime status and commit records
// supplied by the host. It never advances a marker or creates an accepted fact.
export function operationTrace(authoring,state,accepted=[]){
  if(!authoring||!state)return Object.freeze({title:'Nenhum objetivo ativo',progress:'',trace:[]})
  const current=state.objective.current,goal=state.goal
  const descriptor=goal?.kind==='interaction'?authoring.targets.find(t=>t.id===goal.targetId):(goal?.kind==='reach'||goal?.kind==='hold')?state.marker:null
  const title=current===null?'Objetivos concluídos':descriptor?.label??'Objetivo indisponível'
  const trace=[]
  for(const event of accepted.slice(-20)){
    if(event.phase!=='committed'||!Number.isSafeInteger(event.tick)||event.tick<0)continue
    const target=authoring.targets.find(t=>t.id===event.targetId&&t.actionId===event.actionId)
    if(target)trace.push(Object.freeze({tick:event.tick,text:target.label+' · '+operationActionLabels[target.actionId]}))
  }
  return Object.freeze({title,progress:state.objective.completed.length+' / '+authoring.objectives.length,
    trace:Object.freeze(trace),...(state.hold?{hold:state.hold}:{})})
}
