// High-level edits are one history transaction. All persistence and graph
// invariants still pass through the chapter and operation editors.
import {authorChapter} from './chapters.js'
import {campaignData,sceneDoc,entrance} from '../campaign.js'
import {editStudioOperations,entityOperationActions,operationSteps} from '../operations-authoring.js'
import {characterPreset} from '../encounter-panel.js'
import {locationsList} from './locations.js'
import {applySurfaceSelection,removeImportedSurfaceSelection,materialAsset,materialDraftKey} from '../material-library.js'
import {checkImportedSurfaceSlot,checkModels,compileLibrary} from './library.js'
import {resolvePlayerSpawn} from '../player-spawn.js'
import {actorSpec,studioSpec,physicalTerrainExtent} from '../world.js'
import {characterController} from '@travessia/engine/character-controller'
import {interactionGeometry,interactionSurface,angle} from '@travessia/engine'
import {studioOperationActions} from '../operations-authoring.js'

export function sceneInfo(doc){
 const data=campaignData(doc),source=data&&sceneDoc(data.document,data.active),spawn=entrance(doc)
 const m=doc.mission,steps=operationSteps(doc).map(o=>(o.target??o.marker).label)
 return {title:data?.title??'',name:source?.title??'',locations:locationsList.filter(l=>l.key!=='bridge'),
   mission:m??{title:'Encontre a passagem',when:'reach',x:spawn.x,z:Math.max(-25,spawn.z-5),radius:1.5,reward:''},
   ready:!!m,goals:steps.length,steps,
   terminal:!data||!data.collection.outgoing(data.active).length}
}

export function sceneAction(doc,action,selected,assets,modelFor){
 const {type}=action
 if(type==='start'||type==='open')return authorChapter(doc,action)
 const entity=doc.entities.find(e=>e.id===selected)
 if((type==='material'||type==='restore-imported-material')&&(entity?.kind==='glb'||type==='restore-imported-material'||['target','asset','slot'].some(k=>Object.hasOwn(action,k)))){
   // Explicit slot authority belongs to the selected current actor and asset.
   // The workspace additionally owns revision/session admission.
   if(entity?.kind!=='glb'||action.target!==selected||action.asset!==entity.asset)
     throw Error('A superfície importada não pertence à seleção atual.')
   checkImportedSurfaceSlot(entity,action.slot,modelFor)
   const next={...doc,studioRecipes:structuredClone(doc.studioRecipes)}
   if(type==='material'){
     const material=materialAsset(action.key)
     if(!material)throw Error('Escolha uma superfície da biblioteca.')
     const key=materialDraftKey(doc,material)
     const already=doc.studioRecipes?.links.some(l=>l.target===selected&&l.anchor===action.slot&&l.key===key)
     if(already){compileLibrary(doc,actorSpec.actions);checkModels(doc,modelFor);return false}
     applySurfaceSelection(next,key,material.recipe,selected,{slot:action.slot,modelFor})
   }else if(!removeImportedSurfaceSelection(next,selected,action.slot))return false
   compileLibrary(next,actorSpec.actions);checkModels(next,modelFor)
   doc.studioRecipes=next.studioRecipes
   return true
 }
 if(type==='material'){
   const material=materialAsset(action.key)
   if(!material)throw Error('Escolha uma superfície da biblioteca.')
   applySurfaceSelection(doc,materialDraftKey(doc,material),material.recipe,selected)
   return
 }
 if(type==='marker'||type==='interact'){
   const label=action.label
   const step=type==='marker'?{kind:'reach',label,x:action.x,z:action.z,radius:1.5}:
    {kind:'interaction',entityId:selected,actionId:entityOperationActions(doc,entity,assets)[0],label}
   doc.operations=editStudioOperations(doc,{type:'add',step},assets).recipe
   return
 }
 if(!doc.campaign&&type==='dialogue'&&action.start)
   authorChapter(doc,{type:'start',title:action.start.title,chapter:action.start.chapter,id:action.start.id})
 if(!doc.campaign)throw Error('Inicie a campanha para ligar cenas.')
 const info=sceneInfo(doc)
 if(type==='dialogue'){
   if(entity?.kind!=='actor')throw Error('Selecione o personagem para iniciar a conversa.')
   if(info.ready&&!['reach','talk'].includes(info.mission.when))throw Error('Edite a condição existente antes de trocar a missão por conversa.')
   characterPreset(doc,doc.entities.find(e=>e.id===selected),action.role,action.options)
   const mission={...info.mission,title:action.objective,when:'talk',actor:selected}
   if(action.reply)Object.assign(mission,{reply:action.reply,reward:action.reward})
   return authorChapter(doc,{type:'mission',title:info.title,chapter:info.name,mission})
 }
 if(!['mission','append'].includes(type))throw Error('Ação de cena inválida.')
 const mission={...info.mission,title:action.objective,z:action.z}
 if(action.when!==mission.when){
   if(mission.routes||!['reach','operation'].includes(action.when))throw Error('Mude a condição no mapa da campanha.')
   for(const key of ['actor','opponent','reply','echo'])delete mission[key]
   mission.when=action.when
 }
 if(type==='mission'&&info.terminal){
   if(action.ending)mission.ending=action.ending
   else delete mission.ending
 }
 if(!info.ready||JSON.stringify(info.mission)!==JSON.stringify(mission))
   authorChapter(doc,{type:'mission',title:info.title,chapter:info.name,mission})
 if(type==='append'){
   if(!info.terminal||!action.chapter?.trim())throw Error('Dê nome à próxima cena e ligue a partir de uma saída livre.')
   if(action.location&&!info.locations.some(l=>l.key===action.location))throw Error('Lugar indisponível.')
   authorChapter(doc,{type:'append',chapter:action.chapter.trim(),location:action.location})
 }
}

// A sampled approach is a witness, not a global pathfinding guarantee.
// The KCC, visibility and action definition are exactly the play contracts.
export function approachWarnings(doc,sim,field){
 if(!doc.operations?.targets.some(t=>t.actionId==='checkpoint-switch'))return []
 const physics=characterController(studioSpec,field,{extent:physicalTerrainExtent(doc),splitSupport:false})
 try{return inspectApproaches(doc,sim,field,physics)}finally{physics.dispose()}
}
export function inspectApproaches(doc,sim,field,physics){
 const targets=doc.operations?.targets.filter(t=>t.actionId==='checkpoint-switch')??[]
 const warnings=[]
 if(!targets.length)return warnings
 const bodies=sim.colliders(),radius=studioSpec.character.radius
 physics.sync(bodies)
 for(const t of targets){
   const c=bodies.find(o=>o.id===t.entityId)
   if(!c)continue
   let valid=false
   const def=studioOperationActions[t.actionId]
   for(let i=0;!valid&&i<24;i++){
     const theta=i*Math.PI/12,dx=Math.cos(theta),dz=Math.sin(theta)
     const edge=interactionSurface({x:c.x+100*dx,y:c.top,z:c.z+100*dz},c)
     for(const gap of [radius+.05,.9,1.55,def.range-.02]){
       const x=edge.x+dx*gap,z=edge.z+dz*gap
       let ground
       try{({ground}=resolvePlayerSpawn({version:1,x,z,yaw:0},{field,obstacles:bodies,radius}))}catch{continue}
       const at={x,z,y:ground+.9},to=sim.interactionSocket(t.entityId,at)
       if(!to||!interactionGeometry({...at,yaw:angle(at,to)},to,def))continue
       if(!physics.clearSegment(at,to,t.entityId))continue
       if(physics.toolOcclusion({x,y:ground+radius+.05,z},{x,y:ground+studioSpec.character.height-radius,z},radius-.01))continue
       valid=true;break
     }
   }
   if(!valid)warnings.push({id:t.entityId,label:t.label})
 }
 return warnings
}
