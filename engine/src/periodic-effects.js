// Simulation clock only: no real timers, no extra attack actions. Each target
// has at most one instance of a named effect. Reapplication refreshes rather
// than stacks, and requires acceptedDamage explicitly.
export function periodicEffects(definitions,{apply,isAlive=target=>target.hp>0}={}) {
  if(typeof apply!=='function'||typeof isAlive!=='function')throw new TypeError('Periodic effect ports required')
  const specs=new Map(Object.entries(definitions).map(([id,d])=>{
    if(!/^[a-z][a-z0-9-]*$/.test(id)||!d||![d.interval,d.duration,d.amount].every(n=>Number.isFinite(n)&&n>0)||d.duration<d.interval||d.duration/d.interval>64)
      throw new TypeError('Invalid periodic effect '+id)
    return [id,Object.freeze({...d})]
  })), active=new Map()
  function start(id,target,source,now,{acceptedDamage=false}={}) {
    const spec=specs.get(id)
    if(!spec||!target||!Number.isFinite(now))throw new TypeError('Invalid effect request')
    if(acceptedDamage!==true||!isAlive(target))return false
    let list=active.get(target);if(!list)active.set(target,list=new Map())
    list.set(id,{spec,source,started:now,next:now+spec.interval,end:now+spec.duration})
    return true
  }
  function tick(now) {
    if(!Number.isFinite(now))throw new TypeError('Invalid clock')
    for(const [target,list] of active) {
      if(!isAlive(target)){active.delete(target);continue}
      for(const [id,entry] of list) {
        // Process bounded missed simulation steps in timestamp order; pauses
        // stop the host clock. Never apply a tick after the effect expires.
        let guard=0
        while(entry.next<=now+1e-9&&entry.next<=entry.end+1e-9&&isAlive(target)&&guard++<64) {
          apply({id,target,source:entry.source,amount:entry.spec.amount,time:entry.next})
          entry.next+=entry.spec.interval
        }
        if(now>=entry.end||!isAlive(target))list.delete(id)
      }
      if(!list.size)active.delete(target)
    }
  }
  return {start,tick,active(target,id){return active.get(target)?.has(id)??false},clear(target){if(target)active.delete(target);else active.clear()}}
}
