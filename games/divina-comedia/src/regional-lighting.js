import {gameSpec} from '../game.js'

import {colors,production} from './adventure-content.js'
export {colors}
export function authoredRegionSky(i){return Object.freeze({fog:colors[i][0],top:colors[i][4]})}
export const selvaNightLighting=Object.freeze({version:1,direct:.25,ambient:.12,fill:.08,sky:.45,fog:.30,water:.20,solarElevationExponent:.65,diffuseElevation:.35})
export const selvaFogRadiance=Object.freeze({version:1,lowSunAttenuation:.70,recoveryElevation:.65,matchSkyEnvelope:true})
export const selvaShadowShade=Object.freeze({version:1,directResidual:.05,hemisphereFloor:.25})
export const divinePrecipitationLighting=Object.freeze({version:1,
  rain:Object.freeze({direct:.72,ambient:.46,fill:.60,sky:.64,fog:.62,water:.75,fogDensity:1.18}),
  storm:Object.freeze({direct:.45,ambient:.31,fill:.36,sky:.45,fog:.42,water:.62,fogDensity:1.28}),
})
export const divineNightPrecipitationLighting=Object.freeze({...divinePrecipitationLighting,night:Object.freeze({
  rain:Object.freeze({direct:.20,ambient:.30,fill:.30,sky:.45,fog:.40,water:.40}),
  storm:Object.freeze({direct:.05,ambient:.10,fill:.10,sky:.20,fog:.18,water:.20}),
})})
export function authoredRegionLighting(i,{campaign=false,canopy=false,precipitation=campaign,nightPrecipitation=true,fogRadiance=campaign}={}){
  const lights=production?.regions[i].lighting
  const [fog, light, sun, earth]=colors[i],bright=i>=4
  return {
    ...gameSpec.visuals,
    fog: { color: fog, density: lights?.fog??[0.024, 0.021, 0.022, 0.019, 0.016, 0.019, 0.016, 0.014][i],layer:gameSpec.visuals.atmosphereWeather,hdrFogComposition:gameSpec.visuals.atmosphereHDRComposition },
    sunlight: { color: sun, intensity: lights?.sun??(bright ? 3.85 : 3.12), fill: light, ground: earth,
      ambient: lights?.ambient??(bright ? 1.18 : 1.12), strength: bright ? 0.235 : 0.145 },
    rim: { color: 0xffca9d, intensity: lights?.rim??(bright ? 0.36 : 0.55), position: [5, 4, 16] },
    nightPalette: [0, 3, 6].includes(i),
    ...(campaign&&i===0?{nightLighting:selvaNightLighting}:{}),
    ...(fogRadiance&&i===0?{fogRadiance:selvaFogRadiance}:{}),
    ...(canopy&&i===0?{shadowShade:selvaShadowShade}:{}),
    ...(precipitation?{precipitationLighting:nightPrecipitation?divineNightPrecipitationLighting:divinePrecipitationLighting}:{}),
  }
}
