import {mossFormationOpportunity} from '@travessia/engine/spatial-material'
// Game-authored surface recipes; generator, masks, geometry, climate and
// renderer remain shared. The approved Selva input is unchanged.
const soil=(color,accent,roughness,relief,detail={})=>({preset:'soil',color,accent,roughness,relief,detail:{gravel:0,deposits:0,...detail}})
const stone=(color,accent,roughness,relief,detail={})=>({preset:'stone',color,accent,roughness,relief,detail:{gravel:0,deposits:0,chips:0,...detail}})
const profile=(id,tint,bumpScale,frequencies,layers)=>({id,tint,bumpScale,frequencies,layers})
const orbitalInlay={pattern:'orbit',color:'#bc9448',strength:.91,width:.014,roughness:.67,depth:.024}
const roseInlay={pattern:'rosette',color:'#c69a46',strength:.88,width:.013,roughness:.64,depth:.021}
const profiles=[
  profile('dark-forest',0xe6c2a8,.19,undefined,undefined),
  // Iron-rich clays and rounded alluvial gravel. Keep the orange/red sky
  // tint authored by Aqueronte, rather than coloring the sky or water.
  profile('river',0xfba887,.16,[2.1,3.2,2.5],{
    soil:soil('#382c29','#75634c',.88,.42,{macro:1.55,meso:1.25,micro:1.15,gravel:.14,contrast:1.3,stains:.13}),
    trail:soil('#5a3324','#a78161',.81,.48,{macro:1.4,meso:1.15,micro:1.1,gravel:.52,contrast:1.25}),
    rock:stone('#413933','#968672',.79,.58,{macro:1.25,meso:1.7,micro:1.05,gravel:.53,chips:.26}),
  }),
  // Eroded slate, mineral dust and coarse rubble distinct from river silt.
  profile('ravine',0xe5a49a,.22,[2.25,2.5,1.35],{
    soil:stone('#453937','#94766b',.89,.64,{macro:1.6,meso:1.45,micro:1.3,gravel:.51,chips:.36,contrast:1.3}),
    trail:soil('#61504b','#b0967b',.93,.58,{macro:1.3,meso:1.5,micro:1.4,gravel:.73,contrast:1.25}),
    rock:stone('#3a373b','#928f91',.86,.67,{macro:1.5,meso:1.6,micro:1.35,gravel:.28,chips:.53}),
  }),
  // Frosted mineral banks and snow-like compacted silt. Actual frozen
  // lake remains the existing reflective waterSurface(frozen) subsystem.
  profile('ice',0x9ccaea,.055,[1.6,2.1,1.25],{
    soil:stone('#617789','#c1d7df',.38,.26,{macro:1.3,meso:.62,micro:.8,contrast:.88,chips:.03}),
    trail:soil('#879ca7','#d9e6e8',.48,.24,{macro:1.25,meso:.65,micro:.85,contrast:.78,gravel:.04}),
    rock:stone('#3b5269','#9cb8c6',.34,.34,{macro:1.25,meso:1.18,micro:.9,contrast:1.02,chips:.12}),
  }),
  // Bleached ochre limestone and a historically worn ascending path.
  profile('ascent',0xffe0bf,.17,[2.7,2.4,1.65],{
    soil:soil('#76613d','#bfa579',.94,.48,{macro:1.5,meso:1.25,micro:1.2,gravel:.22,contrast:1.25}),
    trail:stone('#81745b','#cfc0a1',.78,.43,{macro:1.4,meso:1.25,micro:.85,gravel:.2,chips:.18}),
    rock:stone('#74654e','#b6aa88',.84,.6,{macro:1.25,meso:1.45,micro:1.25,gravel:.25,chips:.25}),
  }),
  // Fertile olive-green earth, softer lighter path, and pale sandstone.
  // Existing flowers, foliage and water stay exactly in their own systems.
  profile('garden',0xfffacc,.16,[2.9,3.1,1.8],{
    soil:soil('#34432b','#72824d',.94,.40,{macro:1.6,meso:1.2,micro:1.1,contrast:1.28,gravel:.08}),
    trail:soil('#63533d','#b3a484',.91,.42,{macro:1.25,meso:1.2,micro:1.05,gravel:.50}),
    rock:stone('#7b7e58','#c2c6a2',.79,.47,{macro:1.2,meso:1.3,micro:.9,gravel:.12,chips:.08}),
  }),
  // Pale blue ceremonial stone and original geometric orbital language.
  // One tile scale across all three layers keeps inlays aligned at banks
  // and path blends; the native rings and water are unchanged.
  profile('spheres',0x8f9ad8,.085,[1,1,1],{
    soil:stone('#8894b4','#d7dce8',.72,.25,{macro:1.35,meso:.45,micro:.65,contrast:.83,gravel:0,inlay:orbitalInlay}),
    trail:stone('#a8b1c4','#e2e4e8',.64,.20,{macro:1.1,meso:.35,micro:.55,contrast:.75,inlay:orbitalInlay}),
    rock:stone('#637393','#b6c5dc',.75,.33,{macro:1.2,meso:.7,micro:.8,contrast:1.02,chips:.07,inlay:orbitalInlay}),
  }),
  // Ivory calcitic surface with generated rosettes. No metal or secondary
  // reflection shader; the actual geometric rose remains unchanged.
  profile('summit',0xfff4e7,.07,[1,1,1],{
    soil:stone('#b4a999','#eee9da',.73,.24,{macro:1.5,meso:.45,micro:.6,contrast:.8,chips:.02,inlay:roseInlay}),
    trail:stone('#c6b9a4','#f4eddd',.65,.18,{macro:1.15,meso:.32,micro:.42,contrast:.72,inlay:roseInlay}),
    rock:stone('#a29a85','#d5cbbb',.79,.31,{macro:1.3,meso:.6,micro:.65,contrast:.92,chips:.05,inlay:roseInlay}),
  }),
]
export function regionalTerrainProfile(chapter,seed){
  const p=profiles[chapter]
  if(!Number.isInteger(chapter)||!p||!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw new RangeError('Invalid regional terrain profile')
  // A fresh plain input keeps authored content immutable; Selva has the
  // same seed-only recipe and values as the already approved build.
  return {id:p.id,color:p.tint,bumpScale:p.bumpScale,recipe:{seed,
    ...(p.frequencies?{frequencies:[...p.frequencies],layers:structuredClone(p.layers)}:{})}}
}

// Material trial only. The immutable habitat may come from the regional
// normals or the campaign's legacy humidity oracle. Never sample live rain.
export function forestMaterialProfile(game,{spatial=false}={}){
  const field=game.climate?.fieldFor?.(0)??game.climate?.field
  const normals=field?.climatology??field?.baseline??game.field?.climatology
  let habitat
  if(!spatial){
    const site=normals?.sampleAt?.(0,0),humidity=site?.humidity??field?.habitatHumidity?.(0,0)??.5
    habitat={humidity,precipitation:site?.precipitation??humidity,exposure:site?.exposure??.4,shade:.73}
  }
  const soil=(widthMm,compaction,coarse,coverage)=>({version:2,substrate:'soil',widthMm,compaction,coarse,
    depthMm:18,coat:{kind:'moss',coverage,thicknessMm:8,...(habitat?{habitat}:{})}})
  // One metre per repeat, matching the terrain's native five-metre chart.
  return {frequencies:[5,5,5],layers:{
    soil:{morphology:soil(34,.23,.39,.74),relief:.84},
    trail:{morphology:soil(47,.61,.68,.24),relief:.86},
    rock:{morphology:{version:2,substrate:'stone',widthMm:175,depthMm:28,
      coat:{kind:'moss',coverage:.62,thicknessMm:10,...(habitat?{habitat}:{})}},relief:.75}
  }}
}

// Capture the scene owner's original climate facade, just like its soil
// projection. Never consult the mutable player/bridge climate after mount.
export function forestMaterialFormation(region){
  const field=region?.climate?.field
  if(!field||![field.originX,field.originZ].every(Number.isFinite))return null
  const baseline=field.climatology??field.baseline
  const local=typeof baseline?.sampleWorldAt==='function'?(x,z)=>baseline.sampleWorldAt(x,z):
    typeof baseline?.sampleAt==='function'?(x,z)=>baseline.sampleAt(x-field.originX,z-field.originZ):
    typeof field.habitatHumidity==='function'?(x,z)=>{
      const lx=x-field.originX,lz=z-field.originZ
      if(lx<field.min||lx>field.max||lz<field.min||lz>field.max)return null
      const humidity=field.habitatHumidity(lx,lz)
      // Same authored legacy fallback as the baked material. It is the
      // pre-existing deterministic habitat approximation, not live rain.
      return {humidity,precipitation:humidity,exposure:.4}
    }:null
  if(!local)return null
  return (x,z)=>{
    const h=local(x,z)
    if(!h)return 0
    return mossFormationOpportunity({humidity:h.humidity,precipitation:h.precipitation??h.humidity,exposure:h.exposure??.4,shade:.73})
  }
}
