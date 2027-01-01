import {surfaceColonizationAtlas,solarExposureProfile,createSurfaceColonizationView,habitualSubstrateMoisture} from '@travessia/engine/surface-colonization'
import {woodMicroRelief} from '@travessia/engine/surface-ultra-detail'
import {campaignSolarDirection} from './campaign-solar.js'
// Normal campaign authored trees, actual visible foliage choice. Only
// descriptor positions and canopy radius author habitat; the optional
// evolution field is a borrowed read-only presentation buffer.
export function campaignTreeHabitat(game,treeSets){
 const field=game.field,climate=(game.habitatClimate??game.climate)?.field
 const baseline=climate?.climatology??climate?.baseline
 const habitat=typeof baseline?.sampleAt==='function'?(x,z)=>baseline.sampleAt(x,z).humidity:typeof climate?.habitatHumidity==='function'?(x,z)=>climate.habitatHumidity(x,z):null
 if(!habitat||typeof field?.bank!=='function'||!treeSets.size)return null
 const canopies=[]
 for(const {model,leaf} of treeSets.values()){
  const vertices=[model.leaf[0],...(model.sectors??[])];let radial=0,height=0
  for(const [data] of vertices)for(let j=0;j<data.length;j+=5){radial=Math.max(radial,Math.hypot(data[j],data[j+2]));height=Math.max(height,data[j+1])}
  for(const d of leaf){const m=d.m.elements,radius=Math.min(30,radial*Math.hypot(m[0],m[2])*.78),h=height*Math.abs(m[5]);if(radius>0&&h>0)canopies.push({x:m[12],z:m[14],radius,height:h})}
 }
 const solar=solarExposureProfile(campaignSolarDirection(game.region.sky)),atlas=surfaceColonizationAtlas({bounds:[-72,-72,72,72],size:48,humidity:habitat,moisture:(x,z,h)=>habitualSubstrateMoisture(h,baseline?.sampleAt?.(x,z)?.precipitation??h,Math.max(0,1-Math.max(0,field.bank(x,z))/12)),canopies,solar,formation:field.genesis})
 return createSurfaceColonizationView(atlas,solar,woodMicroRelief().bytes,(game.forestVisit?.mossEvolution??game.mossHabitat)?.field)
}
