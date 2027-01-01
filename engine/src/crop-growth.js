// Crop growth depends on the host's authoritative weather at a fixed tick.
// It owns only one bed's moisture and growth; recipes, resources, placement,
// scheduling, rollback, harvest and persistence remain with the host.
import {clamp} from './physics.js'
import {createRegionalMaterialState,regionalMaterialCell,regionalMaterialLimits} from './regional-material-state.js'

const unit=n=>Number.isFinite(n)&&n>=0&&n<=1
const profiles=new WeakSet()
const requireProfile=ok=>{if(!ok)throw RangeError('Perfil de cultivo inválido')}
export function defineCropGrowthProfile(recipe){
  const {version,seconds,waterMin,waterIdeal,temperature,soil}=recipe??{}
  requireProfile(version===1&&Number.isFinite(seconds)&&seconds>0&&seconds<=36000&&
    unit(waterMin)&&unit(waterIdeal)&&waterMin<waterIdeal&&unit(temperature)&&
    soil&&Object.getPrototypeOf(soil)===Object.prototype)
  const entries=Object.entries(soil)
  requireProfile(entries.length>0&&entries.length<=256&&entries.every(([id,value])=>
    /^[a-zA-Z0-9_-]{1,64}$/.test(id)&&unit(value))&&entries.some(([,value])=>value>0))
  const profile=Object.freeze({version,seconds,waterMin,waterIdeal,temperature,
    soil:Object.freeze(Object.fromEntries(entries))})
  profiles.add(profile)
  return profile
}
function storage(b){
  const c=regionalMaterialCell(b.x,b.z)
  const checkpoint=b.last?{version:1,tick:b.last,cells:[[c.ix,c.iz,b.moisture,b.last]],active:[c.key]}:undefined
  return {soil:createRegionalMaterialState({initialMoisture:b.moisture,checkpoint,residentLimit:1,retainedLimit:1}),
    bounds:[{minX:c.x-1,maxX:c.x+1,minZ:c.z-1,maxZ:c.z+1}]}
}
export function advanceCropBed(profile,b,tick,{sourceAt,soilHydrationAt=null}){
  requireProfile(profiles.has(profile)&&typeof sourceAt==='function'&&
    (soilHydrationAt===null||typeof soilHydrationAt==='function'))
  // Validate the whole input before even requesting weather. The regional
  // material authority also has a bounded clock and coordinate domain.
  const validTick=n=>Number.isSafeInteger(n)&&n>=0&&n<=regionalMaterialLimits.tick
  if(!validTick(tick)||!b||typeof b!=='object'||Array.isArray(b)||
    !validTick(b.last)||b.last%60!==0||!Number.isFinite(b.x)||!Number.isFinite(b.z)||
    (b.y!==undefined&&!Number.isFinite(b.y))||typeof b.material!=='string'||
    !Object.hasOwn(profile.soil,b.material)||profile.soil[b.material]<=0||
    typeof b.planted!=='boolean'||!unit(b.moisture)||!unit(b.growth)||
    !Number.isSafeInteger(b.age)||b.age<0||b.age>Math.floor(regionalMaterialLimits.tick/60)||
    !Number.isFinite(b.quality)||b.quality<0||b.quality>b.age)
    throw RangeError('Estado de cultivo inválido')
  regionalMaterialCell(b.x,b.z)
  const until=Math.floor(tick/60)*60
  if(until<=b.last)return
  const {soil,bounds}=storage(b)
  // The original fixed-second growth cadence and bounded fallow catch-up
  // preserve the same per-bed, serializable climate memory.
  while(b.last<until){
    const growing=b.planted&&b.growth<1
    const next=growing?b.last+60:Math.max(b.last+60,until-36000)
    const source=sourceAt(b.x,b.z,next)
    soil.step(next,bounds,source)
    b.moisture=soil.moistureAt(b.x,b.z)
    b.last=next
    if(!growing)continue
    const warmth=source.sampleAt(b.x,b.z).temperature
    const thermal=clamp(1-1.55*Math.abs(warmth-profile.temperature),.35,1)
    const extra=soilHydrationAt?.(b,next)??0
    if(!unit(extra))throw RangeError('Umidade física inválida')
    const hydration=clamp((Math.min(1,b.moisture+extra)-profile.waterMin)/(profile.waterIdeal-profile.waterMin),0,1)
    const suitability=thermal*profile.soil[b.material]
    b.growth=Math.min(1,b.growth+suitability*(.09+.91*hydration)/profile.seconds)
    b.quality+=suitability*hydration
    b.age++
  }
}
