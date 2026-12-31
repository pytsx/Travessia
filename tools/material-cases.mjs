// Generate the JSON case list consumed by the separate material bench.
// Use identical input palettes and geometric scales for the algorithm A/B.
// Catalogue authoring examples are explicitly a separate 1024² series.
import {materialCatalogue} from '../engine/src/material-catalogue.js'
import {proceduralTerrainRecipe} from '../engine/src/terrain-procedural.js'
const terrain=proceduralTerrainRecipe({seed:234890}).layers
const variants={
  bark:{substrate:'bark'},rock:{substrate:'stone'},
  trail:{substrate:'soil',coarse:.74,compaction:.67},soil:{substrate:'soil'}
}
const keys=Object.keys(variants)
const list=process.argv[2]==='catalogue'?
  Object.values(materialCatalogue).filter(m=>m.recipe.morphology).map(({key:id,recipe})=>({id,recipe,quality:3,size:780})):
  keys.map(id=>{
    const base=id==='bark'?materialCatalogue['forest-bark'].recipe:terrain[id]
    const recipe=process.argv[2]==='baseline'?base:{...base,morphology:{version:2,...variants[id]}}
    return {id,recipe}
  })
const displacement=process.argv[2]==='displace'
console.log(JSON.stringify(displacement?list.filter(x=>x.id!=='trail').map(x=>({...x,size:480,samples:24,
  only:['sphere-diffuse-1-full','sphere-diffuse-1-displaced']})):list,null,2))
