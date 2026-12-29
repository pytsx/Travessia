// Synchronous orchestration only. The host owns phase, state, controls,
// audio, persistence, focus and every side effect. Never expose to authored JS.
const plain=value=>value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype
const exact=(value,keys)=>plain(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key))
const phases=new Set(['idle','active','paused','ended','unavailable'])
const rules=Object.freeze({
  start:{from:['idle'],to:'active'},
  pause:{from:['active'],to:'paused'},
  resume:{from:['paused'],to:'active'},
  restart:{from:['paused','ended'],to:'active'},
  exit:{from:['active','paused','ended'],to:'idle'}
})
// Semantic slots rather than a fixed callback order: existing hosts retain
// their order, including reset/prepare and release/activation boundaries.
const slots=new Set(['prepare','neutral','release','commit','activate','audio','present','focus','finish'])
const receipt=(accepted,reason,from=null,to=null)=>Object.freeze({accepted,reason,from,to})
const sync=value=>{
  if(value!==null&&(typeof value==='object'||typeof value==='function')&&typeof value.then==='function')
    throw TypeError('Host session callbacks must be synchronous')
  return value
}
export function createHostSessionLifecycle({readPhase,capabilities,transitions}={}){
  if(typeof readPhase!=='function'||!plain(capabilities)||!plain(transitions)||!Object.keys(transitions).length)
    throw TypeError('Invalid host session lifecycle')
  const callbacks=new Map(Object.entries(capabilities))
  for(const [id,fn] of callbacks)if(!slots.has(id)||typeof fn!=='function')
    throw TypeError('Invalid host session capability: '+id)
  const plans=new Map()
  for(const [action,spec] of Object.entries(transitions)){
    if(!Object.hasOwn(rules,action)||!exact(spec,['steps','allow'])||typeof spec.allow!=='function'
      ||!Array.isArray(spec.steps)||!spec.steps.length||spec.steps.length>slots.size)
      throw TypeError('Invalid host session transition: '+action)
    const steps=Array.from(spec.steps)
    if(new Set(steps).size!==steps.length||!steps.includes('commit'))throw TypeError('Invalid host session steps: '+action)
    for(const step of steps)if(!callbacks.has(step))throw TypeError('Unavailable host session capability: '+step)
    plans.set(action,Object.freeze({steps:Object.freeze(steps),allow:spec.allow}))
  }
  let busy=false
  return Object.freeze({
    dispatch(action,context){
      if(busy)return receipt(false,'busy')
      const plan=plans.get(action)
      if(!plan)return receipt(false,'unsupported')
      busy=true
      try{
        const from=sync(readPhase())
        if(!phases.has(from))throw TypeError('Invalid host session phase')
        const rule=rules[action]
        if(!rule.from.includes(from))return receipt(false,'phase',from)
        const transition=Object.freeze({action,from,to:rule.to,context})
        const allowed=sync(plan.allow(transition))
        if(typeof allowed!=='boolean')throw TypeError('Host session guard must return boolean')
        if(!allowed)return receipt(false,'denied',from)
        // The host's guard must be read-only. Re-read in case external code
        // changed phase. No effect is dispatched if authority has moved.
        if(sync(readPhase())!==from)return receipt(false,'changed',from)
        for(const step of plan.steps)sync(callbacks.get(step)(transition))
        if(sync(readPhase())!==rule.to)throw Error('Host session did not commit requested phase')
        return receipt(true,null,from,rule.to)
      }finally{busy=false}
    }
  })
}
