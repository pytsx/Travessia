// Divina's host adapter: only the ordinary guards and heralds opt in.
// Existing creature/boss state machines remain their authoritative owners.
import {createAgentBrain,agentIntent} from '@travessia/engine'
export const npcBrain = kind => ['guarda','arauto'].includes(kind)
  ? createAgentBrain({range:12,halfAngle:1.68,memory:4}) : null
export const npcKey = actor => String(actor.id)

// Reinforcement encounter provides an explicit observed position once;
// the actor does not magically follow that mutable object through walls.
export function signalNpc(actor,time,position) {
  actor.awake=true
  actor.brain?.record(time,{kind:'alert',sourceId:'encounter',position,confidence:.8})
}
export function recordNpcDamage(game,actor,source) {
  if(!actor.brain)return
  // Directly observable source or the impact position itself. A delayed
  // projectile never reveals its hidden owner's current location.
  const observed=source&&Math.hypot(source.x-actor.x,source.z-actor.z)<=actor.brain.range&&game.canSee(actor,source)
  const sourceId=observed?(source===game.p?'player':source?.kind==='friend'?'guide':'source'):'impact'
  actor.brain.record(game.time,{kind:'damage',sourceId,position:observed?source:actor,confidence:1})
  actor.brainDamageNotified=true
}
export function senseNpc(game,actor,target,allowed,noise){
  const brain=actor.brain
  if(actor.alerted&&!actor.brainDamageNotified)brain.record(game.time,{kind:'damage',sourceId:'impact',position:actor})
  actor.brainDamageNotified=false
  // Compatibility with an external awake flag that has no explicit
  // encounter stimulus: wake/investigate the only known local impact/site.
  if(actor.awake&&actor.senses.until===-Infinity&&!brain.snapshot(game.time).length)
    brain.record(game.time,{kind:'alert',sourceId:'local',position:actor,confidence:.65})
  const observation=allowed?brain.observe(game.time,actor,target,{sourceId:'player',clear:game.canSee,noise}):brain.read(game.time)
  // Existing debug/read-only inspection uses these fields; one source
  // of truth, no second observe() call or mutable target reference.
  actor.senses.mode=observation.mode
  if(observation.point)Object.assign(actor.senses.point,observation.point)
  if(observation.stimulus)actor.senses.until=observation.stimulus.expires
  actor.senses.next=brain.next
  return observation
}
export const npcIntent=(observation,options)=>agentIntent(observation,options).action
