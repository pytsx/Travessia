import {pbrEmbedding} from '../../tools/pbr-embedding.mjs'
import { readFileSync } from 'node:fs'
import { humanCredits } from '@travessia/engine/credits'
export const output='veredas.html'
// Release must not retain the in-world test source or its research solver.
export function assertResearchReleaseFence(metafile,source=''){
  const retained=new Set(Object.values(metafile.outputs).flatMap(output=>Object.entries(output.inputs)
    .filter(([,value])=>value.bytesInOutput>0).map(([path])=>path)))
  const forbidden=[...retained].filter(path=>/^games\/veredas\/src\/conserved-basin-[^/]+\.js$/.test(path)||/^engine\/src\/surface-basin(?:-view)?\.js$/.test(path))
  if(forbidden.length)throw Error('Pesquisa de água empacotada no Veredas normal: '+forbidden.join(', '))
  const markers=['research:water-network:v1:','research:water-cultivation:v1:','water-vessel-balance','research:water-vessel:v1:','water-vessel-panel','veredas-native-river-inflow-v1','research:water-basin:v1:','veredas-native-pilot-explicit-40L-v1','Bacia de pesquisa:','ResearchConservedWater','surfaceBasinPilot','Surface basin:']
  if(markers.some(marker=>source.includes(marker)))throw Error('Identidade de pesquisa de água empacotada no Veredas normal')
  return retained
}
export function assertWaterPreviewFence(metafile,source='',{cultivation=false,network=false}={}){
  const retained=new Set(Object.values(metafile.outputs).flatMap(output=>Object.entries(output.inputs)
    .filter(([,value])=>value.bytesInOutput>0).map(([path])=>path)))
  if(retained.has('games/veredas/src/conserved-basin-pilot.js')||['veredas-native-pilot-explicit-40L-v1','research:water-basin:v1:','chargeBasin','controlledSource'].some(s=>source.includes(s)))
    throw Error('Fonte de teste empacotada na prévia de água jogável')
  for(const path of ['engine/src/surface-basin.js','engine/src/surface-basin-view.js','games/veredas/src/conserved-basin-runtime.js','games/veredas/src/conserved-basin-vessel.js','games/veredas/src/conserved-basin-vessel-ui.js'])
    if(!retained.has(path))throw Error('Prévia de água sem runtime: '+path)
  if(cultivation&&(!retained.has('games/veredas/src/conserved-basin-soil.js')||!source.includes('research:water-cultivation:v1:')))throw Error('Prévia de cultivo sem contrato de solo/slot')
  if(network&&(!retained.has('games/veredas/src/conserved-basin-network.js')||!retained.has('games/veredas/src/conserved-basin-domain.js')||!retained.has('games/veredas/src/conserved-basin-soil.js')||!source.includes('research:water-network:v1:')))throw Error('Prévia da rede sem contrato de domínio/solo/slot')
  if(!network&&(retained.has('games/veredas/src/conserved-basin-network.js')||source.includes('research:water-network:v1:')))throw Error('Rede de água emitida na prévia anterior')
  if(!cultivation&&source.includes('research:water-cultivation:v1:'))throw Error('Slot de cultivo emitido na prévia anterior')
  return retained
}
export async function configure({bundle}) {
  const licenses=['engine/licenses/Rapier.txt','engine/licenses/Vegetation-PolyHaven.txt',
    'node_modules/three/LICENSE','node_modules/@fontsource/inter/LICENSE']
  return {plugins:[await pbrEmbedding(bundle)],loader:{'.gz':'binary','.webp':'dataurl'},
    notes:[humanCredits,...licenses.map(path=>readFileSync(path,'utf8'))].join('\n\n')}
}
