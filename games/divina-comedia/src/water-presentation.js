import {defineWaterBedOptics} from '@travessia/engine/graphics'
// Native river depths and actual terrain remain authoritative. Clear forest
// and garden water show their bed; retain Aqueronte's coloured/muddy water
// with more absorption and less direct-light caustic strength. The frozen
// lake and unrelated chapter palettes remain exactly as authored.
const forest=defineWaterBedOptics({version:2,bodyExtinction:2.15,clarity:.93,absorption:1.05,rainTurbidity:2.25,caustics:.29,causticScale:.10})
const acheron=defineWaterBedOptics({version:2,bodyExtinction:2.25,clarity:.58,absorption:1.22,rainTurbidity:2.6,caustics:.14,causticScale:.085})
const garden=defineWaterBedOptics({version:2,bodyExtinction:1.95,clarity:.96,absorption:.88,rainTurbidity:2.1,caustics:.31,causticScale:.105})
export function campaignWaterBedOptics(chapter){return ({0:forest,1:acheron,5:garden})[chapter]}
