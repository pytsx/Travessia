// Host supplies actual registered scene objects and living actor roots;
// no optical classification, targeting authority or physics in the game.
import { registeredOpticalObjects } from '@travessia/engine/graphics'
export function opticalTargets(game,cast,scene,camera,prompt){
  const targets=registeredOpticalObjects(scene,camera.position)
  for(const actor of [...game.mobs,...game.friends]){
    if(actor.hp<=0||(actor.x-camera.position.x)**2+(actor.z-camera.position.z)**2>2500)continue
    const slot=cast.pool.get(actor)
    if(!slot?.group.parent)continue
    targets.push({id:actor,relation:game.friends.includes(actor)?'neutral':'hostile',alive:true,root:slot.group,
      prompt:prompt===actor,
      center:[actor.x,game.field.height(actor.x,actor.z)+actor.y+(actor.boss?2:1),actor.z],
      radius:actor.boss?5:2.25})
  }
  for(const target of targets)if(target.object===prompt)target.prompt=true
  return targets
}
