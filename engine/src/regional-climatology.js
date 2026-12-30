// Long-term regional habitat, independent of the live weather clock. All
// quantities are normalized authored indices, not measured mm/year or °C.
import {clamp,noise} from './physics.js'
const channels=['humidity','precipitation','temperature','exposure']
const allowed=new Set(['version','seed','scaleM','originX','originZ',...channels])
const finite=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b
function position(x,z){if(!finite(x,-1e9,1e9)||!finite(z,-1e9,1e9))throw new RangeError('Invalid climatology position')}
export function regionalClimatologyRecipe(raw){
  if(!raw||raw.version!==1||Object.keys(raw).some(k=>!allowed.has(k))||!Number.isInteger(raw.seed)||!finite(raw.seed,0,0xffffffff)||!finite(raw.scaleM,64,1e6))throw new RangeError('Invalid climatology recipe')
  const originX=raw.originX??0,originZ=raw.originZ??0;position(originX,originZ)
  const profile={version:1,seed:raw.seed,scaleM:raw.scaleM,originX,originZ}
  for(const k of channels){const pair=raw[k]
    if(!Array.isArray(pair)||pair.length!==2||!finite(pair[0],0,1)||!finite(pair[1],0,Math.min(pair[0],1-pair[0])))throw new RangeError('Invalid climatology '+k)
    profile[k]=Object.freeze(pair.slice())
  }
  return Object.freeze(profile)
}
export function createRegionalClimatology(raw){
  const recipe=regionalClimatologyRecipe(raw),s=recipe.seed,n=noise(s^0x417c1312),h=noise(s^0x77127a01),r=noise(s^0x422173f3),t=noise(s^0x50bb7491),e=noise(s^0x1540ac21)
  const value=(key,v)=>clamp(recipe[key][0]+recipe[key][1]*v,0,1)
  function sampleAt(x,z,out={}){
    position(x,z);const u=x/recipe.scaleM,v=z/recipe.scaleM,shared=n(u,v)
    out.humidity=value('humidity',.75*shared+.25*h(u,v))
    out.precipitation=value('precipitation',.75*shared+.25*r(u,v))
    out.temperature=value('temperature',t(u,v))
    out.exposure=value('exposure',e(u,v))
    return out
  }
  // Identical global coordinates are identical regardless of region origin.
  // Local sampling is a coordinate adapter only; no new field or clock.
  const local=Object.freeze({recipe,sampleAt:(x,z,out)=>sampleAt(x+recipe.originX,z+recipe.originZ,out),sampleWorldAt:sampleAt})
  return Object.freeze({recipe,sampleAt,local})
}
export function climatologyHabitat(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||!Object.keys(raw).length||Object.keys(raw).some(k=>!channels.includes(k)))throw new RangeError('Invalid climatology habitat')
  const limits={}
  for(const [k,range] of Object.entries(raw)){
    if(!Array.isArray(range)||range.length!==2||!finite(range[0],0,1)||!finite(range[1],range[0],1))throw new RangeError('Invalid habitat '+k)
    limits[k]=Object.freeze(range.slice())
  }
  return Object.freeze(limits)
}
export function matchesClimatologyHabitat(profile,limits){
  return Object.keys(limits).every(k=>finite(profile[k],limits[k][0],limits[k][1]))
}
