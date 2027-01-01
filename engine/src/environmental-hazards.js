// Host-clock environmental event scheduler. No renderer, health fields,
// force integrator, weather state mutation, wall clock or target selection AI.
const empty=Object.freeze([])
const MAX_TICK=0x7fffffff
const identifier=s=>typeof s==='string'&&/^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/.test(s)&&!Object.hasOwn(Object.prototype,s)
const number=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max
const integer=(n,min,max)=>Number.isSafeInteger(n)&&number(n,min,max)
const fail=(ok,path)=>{if(!ok)throw new TypeError('Invalid environmental hazard: '+path)}
const plain=o=>o&&Object.getPrototypeOf(o)===Object.prototype
const keys=(o,expected)=>plain(o)&&Reflect.ownKeys(o).length===expected.length&&expected.every(k=>{
  const d=Object.getOwnPropertyDescriptor(o,k);return d?.enumerable&&Object.hasOwn(d,'value')
})
const point=p=>keys(p,['x','y','z'])&&[p.x,p.y,p.z].every(n=>number(n,-1e6,1e6))
const snapshotPoint=p=>Object.freeze({x:p.x,y:p.y,z:p.z})
const compareId=(a,b)=>a<b?-1:a>b?1:0
// Stateless keyed sampling: no ambient randomness or dependence on actor order.
const sample=(seed,serial,lane)=>{
  let x=(seed^Math.imul(serial,0x9e3779b9)^Math.imul(lane,0x85ebca6b))>>>0
  x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b)
  return ((x^(x>>>16))>>>0)/4294967296
}
export function defineEnvironmentalHazard(input){
  fail(keys(input,['version','id','effect','threshold','interval','warningTicks','radius','maxTargets','bounds']),'recipe fields')
  const {version,id,effect,threshold,interval,warningTicks,radius,maxTargets,bounds}=input
  fail(version===1&&identifier(id)&&identifier(effect),'version/id/effect')
  fail(number(threshold,0,1),'threshold')
  fail(Array.isArray(interval)&&interval.length===2&&Reflect.ownKeys(interval).length===3&&[0,1].every(i=>{const d=Object.getOwnPropertyDescriptor(interval,String(i));return d&&Object.hasOwn(d,'value')&&integer(d.value,60,36000)})&&interval[0]<=interval[1],'interval')
  fail(integer(warningTicks,1,interval[0]-1)&&number(radius,.1,10)&&integer(maxTargets,1,16),'bounds')
  fail(keys(bounds,['minX','maxX','minZ','maxZ'])&&Object.values(bounds).every(n=>number(n,-1e6,1e6))&&bounds.minX<bounds.maxX&&bounds.minZ<bounds.maxZ,'region')
  return Object.freeze({version,id,effect,threshold,interval:Object.freeze([...interval]),warningTicks,radius,maxTargets,
    bounds:Object.freeze({minX:bounds.minX,maxX:bounds.maxX,minZ:bounds.minZ,maxZ:bounds.maxZ})})
}
export function environmentalHazards(recipe,{session,seed,impactAt,contacts,apply,checkpoint}){
  const plan=defineEnvironmentalHazard(recipe)
  fail(identifier(session)&&integer(seed,0,0xffffffff)&&[impactAt,contacts,apply].every(f=>typeof f==='function'),'host ports')
  const fingerprint=JSON.stringify(plan)
  // Per-slot jitter yields bounded gaps while letting a checkpoint verify the
  // next schedule in constant time, without replaying old strikes.
  const period=Math.floor((plan.interval[0]+plan.interval[1])/2),jitter=period-plan.interval[0]
  const schedule=serial=>plan.interval[0]+(serial-1)*period+Math.floor(sample(seed,serial,1)*(jitter+1))
  const location=serial=>({x:plan.bounds.minX+sample(seed,serial,2)*(plan.bounds.maxX-plan.bounds.minX),
    z:plan.bounds.minZ+sample(seed,serial,3)*(plan.bounds.maxZ-plan.bounds.minZ)})
  let tick=0,serial=0,next=schedule(1),pending=null,closed=false,busy=false
  function sameLocation(p,expected){return p.x===expected.x&&p.z===expected.z}
  if(checkpoint!==undefined){
    fail(keys(checkpoint,['version','session','seed','fingerprint','tick','serial','next','pending'])&&
      checkpoint.version===1&&checkpoint.session===session&&checkpoint.seed===seed&&checkpoint.fingerprint===fingerprint&&
      integer(checkpoint.tick,0,MAX_TICK)&&integer(checkpoint.serial,0,MAX_TICK)&&
      integer(checkpoint.next,checkpoint.tick+1,MAX_TICK)&&checkpoint.next===schedule(checkpoint.serial+1)&&
      (!checkpoint.serial||checkpoint.tick>=schedule(checkpoint.serial)),'checkpoint identity')
    tick=checkpoint.tick;serial=checkpoint.serial;next=checkpoint.next
    if(checkpoint.pending!==null){
      const p=checkpoint.pending
      fail(keys(p,['serial','warnedAt','impactTick','point'])&&p.serial===serial&&serial>0&&p.warnedAt===schedule(serial)&&integer(p.warnedAt,0,tick)&&
        p.impactTick===p.warnedAt+plan.warningTicks&&integer(p.impactTick,tick+1,next-1)&&point(p.point)&&
        sameLocation(p.point,location(serial)),'checkpoint pending')
      pending=Object.freeze({...p,point:snapshotPoint(p.point)})
    }
  }
  const event=(phase,s,where,detail={})=>Object.freeze({session,hazard:plan.id,effect:plan.effect,event:s.serial,
    phase,tick,point:where,radius:plan.radius,impactTick:s.impactTick,...detail})
  function probe(serial){
    const where=Object.freeze(location(serial)),p=impactAt(where)
    if(p===null)return null
    fail(point(p)&&sameLocation(p,where),'impact point must retain authored x/z')
    return snapshotPoint(p)
  }
  // A spatial host may read the intensity at the actual scheduled x/z,
  // never at the observer. Scalar hosts retain exactly their old schedule.
  function intensityAt(input,serial){
    const value=typeof input==='function'?input(Object.freeze(location(serial))):input
    fail(number(value,0,1),'local intensity')
    return value
  }
  function advance(nextTick,intensity){
    fail(!closed&&!busy&&integer(nextTick,tick+1,tick+1)&&nextTick<=MAX_TICK-plan.interval[1]&&
      (number(intensity,0,1)||typeof intensity==='function'),'fixed host step')
    busy=true;tick=nextTick
    try{
      if(pending&&tick===pending.impactTick){
        // Consume before any host callback. If a callback throws after a side
        // effect, replay is still impossible; the error remains visible.
        const s=pending;pending=null
        if(intensityAt(intensity,s.serial)<plan.threshold)return Object.freeze([event('cancelled',s,s.point,{reason:'intensity'})])
        const where=probe(s.serial)
        if(!where)return Object.freeze([event('cancelled',s,s.point,{reason:'unavailable'})])
        const strike=event('impact',s,where),list=contacts(strike)
        fail(Array.isArray(list)&&list.length<=128,'contact budget')
        const admitted=new Map()
        // Hosts must resolve actual contact/distance/cover and provide only
        // stable identities; presentation never owns authority or actor refs.
        for(const c of list){
          fail(keys(c,['id','distance','exposed'])&&identifier(c.id)&&number(c.distance,0,1e6)&&typeof c.exposed==='boolean','contact')
          if(!c.exposed||c.distance>plan.radius)continue
          const prior=admitted.get(c.id)
          if(!prior||c.distance<prior.distance)admitted.set(c.id,c)
        }
        const ordered=[...admitted.values()].sort((a,b)=>a.distance-b.distance||compareId(a.id,b.id)).slice(0,plan.maxTargets)
        const outcomes=ordered.map(c=>{
          const request=Object.freeze({session,hazard:plan.id,effect:plan.effect,event:s.serial,tick,target:c.id,point:where})
          return Object.freeze({id:c.id,accepted:apply(request)===true})
        })
        return Object.freeze([event('impact',s,where,{targets:Object.freeze(outcomes)})])
      }
      if(tick!==next)return empty
      serial++
      next=schedule(serial+1)
      if(intensityAt(intensity,serial)<plan.threshold)return empty
      const where=probe(serial)
      if(!where)return empty
      pending=Object.freeze({serial,warnedAt:tick,impactTick:tick+plan.warningTicks,point:where})
      return Object.freeze([event('warning',pending,where)])
    }finally{busy=false}
  }
  return Object.freeze({
    advance,
    checkpoint(){
      // Read-only snapshot is safe during an effect callback: the pending
      // strike was already consumed before admission. A host may save on death.
      fail(!closed,'checkpoint state')
      return {version:1,session,seed,fingerprint,tick,serial,next,
        pending:pending?{...pending,point:{...pending.point}}:null}
    },
    cancelPending(){
      fail(!closed&&!busy,'cancel state')
      if(!pending)return empty
      const s=pending;pending=null
      return Object.freeze([event('cancelled',s,s.point,{reason:'visit-suspended'})])
    },
    get tick(){return tick},
    dispose(){fail(!busy,'dispose state');closed=true;pending=null}
  })
}
