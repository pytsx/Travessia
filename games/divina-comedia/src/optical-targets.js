// Host adapter: current resident enemies are the hostile relation; the
// engine knows neither enemy kinds nor attack/collision policy.
export function opticalTargets(game,cast){
  const targets=[]
  for(const actor of game.mobs){
    if(actor.hp<=0)continue
    const slot=cast.pool.get(actor)
    if(!slot?.group.parent)continue
    targets.push({id:actor.id,relation:'hostile',alive:true,root:slot.group,
      center:[actor.x,game.field.height(actor.x,actor.z)+actor.y+(actor.boss?2:1),actor.z],
      radius:actor.boss?5:2.25})
  }
  return targets
}
