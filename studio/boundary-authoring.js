// Studio owns neutral authoring/preview and native support ports; paired
// topology authority remains the public Travessia engine implementation.
import {boundaryTopologyProfile,createBoundaryTopology} from '@travessia/engine/boundary-topology'
const tangent=axis=>axis==='x'?'z':'x'
export const defaultBoundaryTopology=Object.freeze({version:1,pairs:Object.freeze([Object.freeze({
 id:'loop',a:Object.freeze({id:'a',axis:'x',side:1,center:0,halfWidth:3}),b:Object.freeze({id:'b',axis:'x',side:-1,center:0,halfWidth:3}),
 transform:'preserve',inset:.28,rearmDistance:1.15,arrivalInset:.16,mistDistance:5.5
})])})
export function validateStudioBoundaryTopology(value,{extent,sector=false,outdoor=true,radius=.38}={}){
 if(value===undefined)return undefined
 if(sector||!outdoor)throw Error('Portais pareados requerem mundo exterior residente; setores 256 m ainda não suportam destino descarregado.')
 if(!Number.isFinite(extent)||extent<8||extent>56)throw Error('Domínio residente inválido.')
 const recipe=boundaryTopologyProfile(value)
 // First authoring slice owns one pair. The engine supports multiple;
 // reject rather than silently discard an imported or conflicting pair.
 if(recipe.pairs.length!==1)throw Error('Este editor suporta um par de limites por mundo nesta etapa.')
 for(const pair of recipe.pairs)for(const gate of [pair.a,pair.b]){
  if(Math.abs(gate.center)+gate.halfWidth>extent||gate.halfWidth<=pair.inset+radius)throw Error('Abertura fora do terreno ou estreita para o jogador.')
 }
 return recipe
}
export function studioBoundaryMarkers(recipe,extent){
 if(!recipe)return []
 return recipe.pairs.flatMap(pair=>[pair.a,pair.b].flatMap((gate,index)=>{
  // Actual authored span: three grounded visual markers show both edge
  // points and centre. No collision, route or automatic terrain extension.
  return [-1,0,1].map(offset=>({
   id:gate.id+':'+offset,x:gate.axis==='x'?gate.side*(extent-.5):gate.center+offset*gate.halfWidth,
   z:gate.axis==='z'?gate.side*(extent-.5):gate.center+offset*gate.halfWidth,
   radius:offset ? .35 : .65,color:index?0xffb764:0x5edee5,segments:24,rings:2,clearance:.12
  }))
 }))
}
export function createStudioBoundaryTopology(recipe,field){
 if(!recipe)return null
 return createBoundaryTopology(field,recipe)
}
export function resolveStudioBoundaryStep(topology,body,{previous,delta,eligible,physics,height}){
 if(!topology)return null
 const event=topology.resolve(body,{previous,delta,eligible,validate:target=>{
  const r=body.r,hit=physics.surfaces.sampleFootprint(target,.65,.65)
  if(!hit||hit.normal.y<.7||Math.abs(hit.point.y-target.y)>.16)return null
  const y=hit.point.y
  if(physics.toolOcclusion({x:target.x,y:y+r+.055,z:target.z},{x:target.x,y:y+height-r,z:target.z},Math.max(.1,r-.03)))return null
  return {offset:hit.point.y-target.y,normal:hit.normal}
 }})
 // Studio's existing non-split KCC stores the relative support in y;
 // no second physics step or collision world is created at transfer.
 if(event)body.y=body.support
 return event
}
