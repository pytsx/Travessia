import {createRegionalClimatology,regionalClimatologyRecipe} from '@travessia/engine'

// Immutable world recipe, not runtime weather. The two constant profiles
// are only diagnostic controls; the shipped opt-in is the regional field.
const presets=Object.freeze({
 'regional-v1':[[.54,.38],[.52,.42],[.55,.35],[.50,.35]],
 // Node test runner has no __TEST__ define; production bundles substitute
 // false and omit these control recipes rather than exposing more choices.
 ...((typeof __TEST__==='undefined'||__TEST__)?{
  'dry-v1':[[.10,0],[.10,0],[.80,0],[.65,0]],
  'wet-v1':[[.90,0],[.90,0],[.30,0],[.35,0]],
 }:{}),
})
export const regionalClimatologyKey='regional-v1'
export function veredasClimatology(seed,key){
 if(!Object.hasOwn(presets,key))throw RangeError('Climatologia desconhecida')
 const [humidity,precipitation,temperature,exposure]=presets[key]
 return regionalClimatologyRecipe({version:1,seed,scaleM:360,originX:0,originZ:0,humidity,precipitation,temperature,exposure})
}
export function landClimatology(seed,key){
 return key==null?null:createRegionalClimatology(veredasClimatology(seed,key)).local
}
export function climateGeneratorKey(key){
 // Voxel page identity is explicit, not inferred from captured functions.
 // Only fixed versioned presets are allowed here; world seed is already in
 // the page recipeKey and full profile is also bound to the gameplay save.
 return key==null?'veredas-river-v1':`veredas-river-climate-${key}`
}
export function treeHabitatDensity(profile){
 // Keep a small viable wood supply even in a dry area. This is authored
 // ecology; density does not sample today's rain or current soil wetness.
 return .12+.83*(.45*profile.humidity+.55*profile.precipitation)
}
