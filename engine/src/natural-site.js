/*! USGS OFR 1962-41 table 4, OFR 2007-1088 eq. 7–8, USDA ARS ROSETTA.
 * Travessia: subsets, SI conversion, summary statistics and response tables.
 * See science/{lithology,hydraulic,climate} for attribution and scope. */
import rock from './lithology-profiles.json' with {type:'json'}
import soils from './hydraulic-profiles.json' with {type:'json'}
import climate from './climate-profiles.json' with {type:'json'}
import {oakProfiles} from './natural-oaks.js'

for(const [domain,pack] of Object.entries({lithology:rock,hydraulic:soils,climate})){
  if(pack.domain!==domain||pack.version!==1)throw RangeError('Invalid natural profile domain')
  for(const row of Object.values(pack.profiles)){
    for(const value of Object.values(row))if(Array.isArray(value))Object.freeze(value)
    Object.freeze(row)
  }
}
const valid=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max
const textureIndex=['Sand','Loam','Clay']
function lookup(pack,key){
  if(key===undefined)return null
  if(typeof key!=='string'||!Object.hasOwn(pack.profiles,key))throw RangeError('Unknown '+pack.domain)
  return pack.profiles[key]
}

export function monthlyDemand({meanC,days,daylightHours,rainMm}){
  if(!valid(meanC,0,40)||!Number.isInteger(days)||!valid(days,28,31)||
      !valid(daylightHours,0,24)||!valid(rainMm,0,10000))throw RangeError('Outside monthly climate table')
  const table=climate.profiles.Hamon.petMmDay,i=Math.min(39,Math.floor(meanC))
  const rate=table[i]+(table[i+1]-table[i])*(meanC-i)
  const potentialMm=days*(daylightHours/12)**2*rate
  return {potentialMm,balanceMm:rainMm-potentialMm}
}

// An optional read of the existing region. Only explicit physical normals
// are compared to USDA descriptors. No material, water volume, tree count,
// weather or checkpoint is inferred from a normalized channel.
export function naturalSite(history,x,z,conditions={}){
  const {lithology,texture,month,annualRainMm,minC,pH}=conditions
  if(![x,z].every(Number.isFinite)||Object.keys(conditions).some(k=>
    !['lithology','texture','month','annualRainMm','minC','pH'].includes(k))||
    annualRainMm!==undefined&&!valid(annualRainMm,0,20000)||
    minC!==undefined&&!valid(minC,-100,70)||pH!==undefined&&!valid(pH,0,14))
    throw RangeError('Invalid site conditions')
  const substrate=lookup(rock,lithology),soil=lookup(soils,texture)
  const demand=month===undefined?null:monthlyDemand(month)
  const region=history.sampleAt(x,z,{},['reserve','rain','temperature','moisture','soil','exposure','windLoad','canopy'])
  const compatible=region.reserve>=.5?[]:Object.keys(oakProfiles).filter(id=>{
    const p=oakProfiles[id]
    return (!soil||p.soil[textureIndex.indexOf(texture)]===1)&&
      (annualRainMm===undefined||valid(annualRainMm,...p.rainMm))&&
      (minC===undefined||minC>=p.coldC)&&(pH===undefined||valid(pH,...p.pH))
  })
  return {version:1,region,substrate,soil,demand,compatible}
}
