// The same native contextual resolver drives ordinary push and authored
// operations. The host owns physical movement, checkpoint switch state and
// the actual supported player pose, not a presentation event.
import { angle,interactionGeometry,worldInteractions,authoredOperations } from '@travessia/engine'
import {studioOperationActions,operationConfig,validateStudioOperations} from './operations-authoring.js'
import {operationPresentation} from './operation-presentation.js'

const sourceId = 'player'
const actions=Object.freeze({push:studioOperationActions.push})

export function studioInteractions(sim, { actor, clearSegment, document, canReach, onOperationPresentation, saved, contact }) {
  let sequence = 0, focus = null, committed = 0, cancelled = 0, lastTarget = null
  const authoring=document?.operations?validateStudioOperations(document):null
  // Optional authored recipe is an explicit capability, not a replacement
  // for ordinary E/push in every existing document.
  const hostSession=authoring?sim.openOperationSession():null
  if(saved){
    if(!authoring||!Array.isArray(saved.switches))throw Error('Operações incompatíveis.')
    for(const id of saved.switches){
      if(!authoring.targets.some(t=>t.entityId===id&&t.actionId!=='push')||!hostSession.activate(id))throw Error('Objeto da partida indisponível.')
    }
  }
  const descriptors=authoring?new Map(authoring.targets.map(t=>[t.id,t])):null
  const audioOperation=authoring&&document.audio?.emitters.some(e=>e.trigger==='operation')
  const presentation=authoring&&(audioOperation||onOperationPresentation)?operationPresentation(authoring,{sourceId}):null
  const authored=authoring?authoredOperations(authoring,{...operationConfig(document),saved:saved?.progress,visit:'studio-preview',sourceId,
    host:{
      actor,
      position:(id,kind)=>sim.interactionSocket(id,kind==='checkpoint-switch'?actor(sourceId):undefined),
      authorize:(_,t)=>t.actionId==='push'?sim.canPush(t.entityId):hostSession.canActivate(t.entityId),
      visible:(_,from,t,to)=>clearSegment(from,to,t.entityId),
      commit:(e,t)=>t.actionId==='push'?sim.contextualPush(t.entityId,actor(sourceId)):hostSession.activate(t.entityId),
      canReach
    }
  }):null
  const interactions=authored??worldInteractions({ actions, actor, actorCapacity: 1, targetCapacity: 120,
    candidates: id => sim.interactionTargets(actor(id), actions.push.range),
    authorize: (_, target) => sim.canPush(target.id),
    visible: (_, from, target) => clearSegment(from, target.position, target.id),
    commit: ({ targetId }) => sim.contextualPush(targetId, actor(sourceId))
  })
  // Backing into the current switch can put it behind the camera. Only
  // offer to turn at physical contact, never steal another visible prompt.
  function touch(){
    if(!contact||!authored||!canReach())return null
    const state=authored.status()
    if(state.interaction)return null
    const current=authoring.objectives.find(o=>o.id===state.objective.current)
    const t=descriptors.get(current?.targetId)
    if(t?.actionId!=='checkpoint-switch'||!hostSession.canActivate(t.entityId))return null
    const at=actor(sourceId),point=sim.interactionSocket(t.entityId,at)
    if(!at||!point)return null
    const yaw=angle(at,point),test=interactionGeometry({...at,yaw},point,studioOperationActions[t.actionId])
    if(!test||test.distance>contact.radius+.06||!clearSegment(at,point,t.entityId))return null
    return {targetId:t.id,actionId:t.actionId,position:point,yaw,turn:true}
  }
  const accepted=[]
  const entity=id=>descriptors?.get(id)?.entityId??id
  function collect() {
    for (const event of interactions.drainEvents()) {
      if (event.phase === 'committed') {
        committed++; lastTarget = entity(event.targetId)
        if(event.actionId==='push')sim.acceptedPushAudio?.(lastTarget)
        // Anchor committed presentation and audio at the owner, while
        // preserving the actual contact point used to authorize the action.
        const anchor=event.actionId==='checkpoint-switch'&&sim.interactionSocket(lastTarget)
        const fact=anchor?Object.freeze({...event,contact:event.position,position:Object.freeze(anchor)}):event
        const cue=presentation?.accept(fact)
        if(cue){
          if(audioOperation)sim.acceptedOperationAudio?.(cue)
          onOperationPresentation?.(cue)
        }
        if(authoring){accepted.push(fact);if(accepted.length>20)accepted.shift()}
      } else if (event.phase === 'cancelled') cancelled++
    }
  }
  return {
    checkpoint:()=>authored?{progress:authored.checkpoint(),switches:hostSession.snapshot()}:undefined,
    step(intent = false) {
      // Use the last shown prompt. If state changed, the engine rejects
      // the same target, rather than silently interacting with another object.
      if (intent) {
        if(focus?.turn){
          const now=touch()
          if(now?.targetId===focus.targetId)contact.face(now.yaw)
          else focus=null
        }
        if(authored)authored.request(++sequence,focus)
        else interactions.request(sourceId, ++sequence, focus)
      }
      interactions.step(interactions.tick + 1)
      collect()
      focus = authored?(authored.resolve()??touch()):interactions.resolve(sourceId)
    },
    cancel() {
      if(authored)authored.cancel('input-lost')
      else interactions.cancel(sourceId, 'input-lost')
      collect()
      focus = null
    },
    get status() {
      const state=authored?.status()
      const active = authored?state.interaction:interactions.action(sourceId)
      const target = focus?.targetId==null?undefined:entity(focus.targetId)
      const position = lastTarget == null ? null : sim.interactionPosition(lastTarget)
      return { target, active:active&&authoring?{...active,entityId:entity(active.targetId)}:active, committed, cancelled, lastTarget, position,
        ...(authoring?{turn:!!focus?.turn,targetAction:focus?.actionId,targetLabel:descriptors.get(focus?.targetId)?.label,
          operations:{authoring,state,accepted:[...accepted],switches:hostSession.snapshot()}}:{}) }
    },
    dispose() { interactions.dispose();hostSession?.dispose() }
  }
}
