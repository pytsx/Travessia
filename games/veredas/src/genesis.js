import {genesisRecipe,regionalGenesis,succession} from '@travessia/engine/world-genesis'
import {createEnvironmentalScheduler} from '@travessia/engine/environment-scheduler'

// Only this immutable recipe is admitted by the v4 slot and the v1 voxel
// identity. Changing any input requires a new generator version.
export const veredasGenesis=genesisRecipe()
export function valleyHistory(seed,climate,heightAt,margin,water){
  return regionalGenesis({seed,climate,heightAt,recipe:veredasGenesis,cells:64,step:1.5,
    protectedAt:(x,z)=>Math.hypot(x-3,z-3)<7,
    waterAt:(x,z)=>margin(x,z)<1&&heightAt(x,z)<water?1:0})
}

// Slow, non-harvestable ground cover has finite weather memory. Reconcile
// from the immutable baseline and the last minute of real weather/soil at
// fixed ticks. This bounds a ten-year absence exactly like a one-minute
// absence. Never regenerate a tree, touch an edit or move a collider here.
export function livingCover(world,moistureAt,size){
  const {land,data}=world
  let owners=new Map()
  const period=600,window=6,interval=30,limit=25
  let revision=-1,epoch=-1,receipt
  const require=(ok)=>{if(!ok)throw RangeError('Apresentação da cobertura incompatível')}
  const canonical=key=>{
    if(typeof key!=='string'||key.length>16)return false
    const [x,z,...extra]=key.split(',').map(Number)
    return !extra.length&&Number.isSafeInteger(x)&&Number.isSafeInteger(z)&&
      Math.abs(x)<8500&&Math.abs(z)<8500&&key===x+','+z
  }
  function derive(q,end){
    const g=q.base,state={...g},samples=new Map()
    let moisture=g.moisture
    for(let t=Math.max(period,end-(window-1)*period);t<=end;t+=period){
      const value=q.samples?.get(t)??moistureAt(q.x,q.z,t)
      require(Number.isFinite(value)&&value>=0&&value<=1)
      samples.set(t,value)
      moisture=.63*moisture+.37*value
      succession(state,state.pioneer,g.canopy,state.moss,state.litter,moisture,g.temperature,
        g.exposure,g.soil,0,.46)
    }
    return {growth:Math.max(.38,Math.min(1.6,1+1.4*(state.pioneer-g.pioneer))),
      moisture,moss:state.moss,tick:end,samples}
  }
  const schedule=checkpoint=>createEnvironmentalScheduler({seed:data.seed,budget:2,intervalTicks:interval,
    residentLimit:limit,catchUpTicks:Number.MAX_SAFE_INTEGER-1,checkpoint,readTick:q=>q.tick,
    advance(q,{toTick}){
      const end=Math.floor(toTick/period)*period
      if(end>q.tick)Object.assign(q,derive(q,end))
    }})
  // Optional presentation metadata is only the bounded resident roster and
  // the existing scheduler. Material, soil, terrain and history stay native.
  let restored=Object.hasOwn(data,'coverPresentation')?data.coverPresentation:null
  if(Object.hasOwn(data,'coverPresentation')){
    require(restored&&Object.getPrototypeOf(restored)===Object.prototype&&
      Object.keys(restored).sort().join(',')==='clock,owners,version'&&restored.version===1&&
      restored.clock&&Array.isArray(restored.owners)&&restored.owners.length<=limit)
  }
  let scheduler=schedule(restored?.clock??null)
  if(restored){
    const clock=scheduler.checkpoint(),maxTick=Math.max(0,clock.epoch*interval)
    require(clock.epoch<=Math.floor(data.tick/interval))
    const keys=new Set()
    let previous
    for(const row of restored.owners){
      require(Array.isArray(row)&&row.length===2&&canonical(row[0])&&
        (previous===undefined||previous<row[0])&&Number.isSafeInteger(row[1])&&
        row[1]>=0&&row[1]%period===0&&row[1]<=maxTick)
      previous=row[0];keys.add('cover/'+row[0])
    }
    require([...clock.pending,...clock.failed].every(id=>keys.has(id)))
  }
  function owner(p){
    const x=(p.x+.5)*size,z=(p.z+.5)*size,base=land.history.sampleAt(x,z)
    return {x,z,base,moisture:base.moisture,moss:base.moss,growth:1,tick:0}
  }
  function restore(){
    if(!restored)return true
    if(world.backlog||!world.active.size)return false
    // Never expose a partially rebuilt presentation or discard the saved
    // roster while terrain is still streaming. Only currently native owners
    // are reconstructed, with the same finite weather window as an advance.
    const prior=new Map(restored.owners),next=new Map()
    for(const [key,p] of world.active)if(!p.lod){
      const q=owner(p),end=prior.get(key)??0
      if(end>0)Object.assign(q,derive(q,end))
      next.set(key,q)
    }
    const ids=new Set([...next.keys()].map(key=>'cover/'+key)),clock=scheduler.checkpoint()
    const candidate=schedule({...clock,pending:clock.pending.filter(id=>ids.has(id)),
      failed:clock.failed.filter(id=>ids.has(id))})
    for(const [key,q] of next)candidate.replaceChunk(key,[{id:'cover/'+key,value:q}])
    owners=next;scheduler=candidate;epoch=clock.epoch;revision=world.changed;restored=null
    return true
  }
  function step(){
    if(!restore())return
    if(revision!==world.changed){
      for(const key of owners.keys())if(world.active.get(key)?.lod!==0){scheduler.removeChunk(key);owners.delete(key)}
      for(const [key,p] of world.active)if(!p.lod&&!owners.has(key)){
        const q=owner(p)
        scheduler.replaceChunk(key,[{id:'cover/'+key,value:q}]);owners.set(key,q)
      }
      revision=world.changed
    }
    const now=Math.floor(data.tick/interval)
    if(now===epoch)return
    epoch=now
    receipt=scheduler.step(data.tick)
    return receipt
  }
  function checkpoint(){
    if(restored)return structuredClone(restored)
    if(revision===-1)return null
    return {version:1,clock:scheduler.checkpoint(),owners:[...owners.keys()].sort().map(key=>[key,owners.get(key).tick])}
  }
  return {step,restore,checkpoint,at:key=>owners.get(key),get receipt(){return receipt}}
}
