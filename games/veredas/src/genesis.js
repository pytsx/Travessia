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
  const {land,data}=world,owners=new Map()
  const period=600,window=6
  let revision=-1,epoch=-1,receipt
  const scheduler=createEnvironmentalScheduler({seed:data.seed,budget:2,intervalTicks:30,
    residentLimit:25,catchUpTicks:Number.MAX_SAFE_INTEGER-1,readTick:q=>q.tick,
    advance(q,{toTick}){
      const end=Math.floor(toTick/period)*period
      if(end<=q.tick)return
      const g=q.base,state={...g},samples=new Map()
      let moisture=g.moisture
      for(let t=Math.max(period,end-(window-1)*period);t<=end;t+=period){
        const value=q.samples?.get(t)??moistureAt(q.x,q.z,t)
        samples.set(t,value)
        moisture=.63*moisture+.37*value
        succession(state,state.pioneer,g.canopy,state.moss,state.litter,moisture,g.temperature,
          g.exposure,g.soil,0,.46)
      }
      q.growth=Math.max(.38,Math.min(1.6,1+1.4*(state.pioneer-g.pioneer)))
      q.moisture=moisture;q.moss=state.moss;q.tick=end;q.samples=samples
    }})
  function step(){
    if(revision!==world.changed){
      for(const key of owners.keys())if(world.active.get(key)?.lod!==0){scheduler.removeChunk(key);owners.delete(key)}
      for(const [key,p] of world.active)if(!p.lod&&!owners.has(key)){
        const x=(p.x+.5)*size,z=(p.z+.5)*size,base=land.history.sampleAt(x,z)
        const q={x,z,base,moisture:base.moisture,moss:base.moss,growth:1,tick:0}
        scheduler.replaceChunk(key,[{id:'cover/'+key,value:q}]);owners.set(key,q)
      }
      revision=world.changed
    }
    const now=Math.floor(data.tick/30)
    if(now===epoch)return
    epoch=now
    receipt=scheduler.step(data.tick)
    return receipt
  }
  return {step,at:key=>owners.get(key),get receipt(){return receipt}}
}
