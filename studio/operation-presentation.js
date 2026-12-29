// Pure Studio adapter to the already authoritative authored-operation event
// stream. No playback, rendering, clock, game rule or objective mutation.
// Only the private runtime host passes drained events here.
export const operationPresentationId=v=>typeof v==='string'&&/^[a-z][a-z0-9-]{0,47}$/.test(v)
const id=operationPresentationId
const tick=v=>Number.isSafeInteger(v)&&v>=0
const position=v=>v&&['x','y','z'].every(k=>Number.isFinite(v[k])&&Math.abs(v[k])<=100000)

// Supply a validated authored operation recipe. Stable operation target IDs
// deliberately differ from entity IDs; changing an asset key cannot
// accidentally relink this cue. No event-bearing targets in legacy scenes.
export function operationPresentationTargets(authoring){
  if(authoring===undefined)return Object.freeze([])
  if(!Array.isArray(authoring.targets))throw TypeError('Autoria de operações inválida.')
  return Object.freeze(authoring.targets.map(t=>{
    if(!id(t.id)||!id(t.actionId)||typeof t.label!=='string')
      throw TypeError('Alvo de operação inválido.')
    return Object.freeze({id:t.id,label:t.label+' · '+t.actionId,triggers:Object.freeze(['operation'])})
  }))
}

// One projector per native player's operation visit. Single authoritative
// actor has one increasing token stream; old/replayed/out-of-order commits
// cannot emit again. No unbounded seen set, no fabricated event from HUD,
// no preview/started/cancelled/ended phase. The caller must consume the
// *actual* drained event queue, never expose this as a public script port.
// The existing world host assigns an audio fact ID and its absolute fixed
// simulation time when queuing this projected immutable receipt; token and
// tick remain visit-local diagnostic identity, not a second clock.
export function operationPresentation(authoring,{sourceId='player'}={}){
  const targets=new Map()
  for(const t of authoring?.targets??[]){
    if(!id(t.id)||!id(t.actionId)||targets.has(t.id))throw TypeError('Alvo de operação inválido.')
    targets.set(t.id,t.actionId)
  }
  if(!id(sourceId))throw TypeError('Fonte de operação inválida.')
  let lastToken=0,lastTick=-1
  return Object.freeze({
    accept(event){
      if(event?.phase!=='committed'||event.sourceId!==sourceId||!id(event.targetId)||
        targets.get(event.targetId)!==event.actionId||!id(event.actionId)||
        !tick(event.token)||event.token<=lastToken||!tick(event.tick)||event.tick<lastTick||
        !position(event.position))return null
      lastToken=event.token;lastTick=event.tick
      return Object.freeze({trigger:'operation',target:event.targetId,token:event.token,tick:event.tick,
        position:Object.freeze({x:event.position.x,y:event.position.y,z:event.position.z})})
    }
  })
}
