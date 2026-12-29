import { generateWorld, generateWorldSteps, validateWorld } from '@travessia/engine'
import {voxelDocumentBounds} from './voxel-terrain.js'

// Neutral authored profile: the engine remains the only terrain producer.
// Playable bounds and the sampled/render/collision domain are not aliases.
const keys=['version','size','margin','resolution','seed','biome','weather','hour','relief','valley','water','paths']
const object=(v,allowed)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).every(k=>allowed.includes(k))
const number=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max
const integer=(v,min,max)=>Number.isInteger(v)&&number(v,min,max)
const vector=(v,n,min,max)=>Array.isArray(v)&&v.length===n&&Array.from(v).every(x=>number(x,min,max))
function check(ok,field){if(!ok)throw RangeError('Invalid terrain profile '+field)}

/** Optional v1 document field. No arbitrary sampling function, renderer,
 * height grid or gameplay rules in JSON. Limits are the authoring quota,
 * independent of the engine's larger general-purpose allocation limits. */
export function validateTerrainProfile(profile){
 if(profile===undefined)return undefined
 check(object(profile,keys)&&profile.version===1,'version/fields')
 const {size,margin,resolution,seed,biome,weather,hour,relief,valley,water,paths}=profile
 // The existing engine terrainGrid samples a square; don't advertise a
 // rectangular physical grid merely because generateWorld accepts size XY.
 check(vector(size,2,16,256)&&size.every(Number.isInteger)&&size[0]===size[1],'square playable size')
 check(integer(margin,0,32)&&integer(resolution,16,512)&&integer(seed,0,0xffffffff),'margin/resolution/seed')
 const physical=size[0]+2*margin,step=physical/resolution,half=size[0]/2
 check(physical<=320&&number(step,.25,4),'sample budget')
 check(typeof biome==='string'&&/^[a-z][a-z0-9-]{0,63}$/.test(biome)&&['auto','clear','rain','fog','storm'].includes(weather)&&Number.isFinite(hour)&&hour>=0&&hour<24,'environment metadata')
 // Flat = no layers; hills = bounded native layers. A valley owns sampling
 // and deliberately ignores generic layers in the native generator.
 if(relief!==undefined){
  check(valley===undefined&&Array.isArray(relief)&&relief.length<=8,'relief vs valley')
  for(const r of relief)check(object(r,['amplitude','frequency','x','z'])&&number(r.amplitude,-64,64)&&number(r.frequency,.0001,4)&&number(r.x===undefined?0:r.x,-10000,10000)&&number(r.z===undefined?0:r.z,-10000,10000),'relief layer')
 }
 if(paths!==undefined){
  check(Array.isArray(paths)&&paths.length<=64,'paths')
  for(const p of paths)check(object(p,['from','to','width'])&&vector(p.from,2,-half,half)&&vector(p.to,2,-half,half)&&number(p.width,.25,Math.min(32,half))&&Math.hypot(p.to[0]-p.from[0],p.to[1]-p.from[1])>=.25,'path')
 }
 if(valley!==undefined){
  check(object(valley,['variant','amplitude','radius','frozen','grade','ridges','ridgeRoundness','rockRelief','earthRelief','reliefPatchSize','crossingOffset','pathEnd','start','end']),'valley fields')
  const {variant=0,amplitude,radius,frozen=false,grade=0,ridges='none',ridgeRoundness=0,crossingOffset=17,pathEnd=43,start=42,end=-43}=valley
  check(integer(variant,0,255)&&number(amplitude,0,32)&&number(radius,.5,12)&&typeof frozen==='boolean'&&number(grade,0,.3)&&number(ridgeRoundness,0,.25)&&['none','rings','waves','radial'].includes(ridges),'valley shape')
  // Crossing centre is offset + bounded native noise, with an eight metre
  // semi-span. Its entry/exit and path taper must lie within playable area.
  check(number(crossingOffset,-half,half)&&Math.abs(crossingOffset)+13<=half&&number(pathEnd,1,half)&&number(start,-half,half)&&number(end,-half,half)&&start>end&&start>=crossingOffset+13&&end<=crossingOffset-13,'valley playable crossing')
  check(object(water,['components','sharpness','current']),'valley water')
  check(Array.isArray(water.components)&&water.components.length<=4&&Array.from(water.components).every(c=>Array.isArray(c)&&c.length===4&&number(c[0],-8,8)&&number(c[1],-8,8)&&number(c[2],0,20)&&number(c[3],0,.5))&&water.components.reduce((sum,c)=>sum+c[3],0)<=.5&&number(water.sharpness,0,.45)&&vector(water.current,2,-2,2)&&Math.hypot(...water.current)<=2,'valley wave/current')
 }else check(water===undefined,'water requires valley; shallow basin is separate')
 const safe=structuredClone(profile),{version,...spec}=safe
 validateWorld({generator:'terrain',...spec})
 return safe
}

export function terrainProfileSpec(profile){
 const safe=validateTerrainProfile(profile);check(safe!==undefined,'required')
 const {version,...spec}=safe
 return {generator:'terrain',...spec}
}
export function terrainProfileBounds(profile){
 const spec=terrainProfileSpec(profile),playable=spec.size[0]/2,extent=playable+spec.margin
 return Object.freeze({playable,extent,width:extent*2,resolution:spec.resolution,step:extent*2/spec.resolution,vertices:(spec.resolution+1)**2})
}
// These functions return the native field as-is. In a valley `heights`/bed
// are the terrain under the crossing; height/deck/bridge model walk support.
// A host must not pretend that a renderer/surface or its collider exists.
export function terrainProfileField(profile){return generateWorld(terrainProfileSpec(profile))}
export function* terrainProfileSteps(profile){return yield* generateWorldSteps(terrainProfileSpec(profile))}

// One authority for host domains. Legacy authoring controls remain fallback
// values only when an optional profile is present.
export function terrainDocumentBounds(doc){
 if(doc?.voxelTerrain!==undefined)return voxelDocumentBounds(doc.voxelTerrain)
 const profile=doc?.terrainProfile
 if(profile!==undefined)return terrainProfileBounds(profile)
 const playable=doc?.worldSize===256?128:32
 return {playable,extent:playable,width:playable*2,resolution:playable*4,step:.5,vertices:(playable*4+1)**2}
}
export function terrainEntityLimit(doc,entity){
 const {playable,extent}=terrainDocumentBounds(doc)
 if(doc.voxelTerrain!==undefined)return playable
 if(doc.terrainProfile===undefined)return playable-4
 return !entity?.solid&&entity?.kind!=='ball'&&!entity?.dynamic&&entity?.kind!=='platform'?extent:playable
}
