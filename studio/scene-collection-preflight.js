import {resolveStudioSceneCollectionLink} from './scene-collection-authoring.js'
import {makeWorld,simulate,studioSpec,physicalTerrainExtent,isSectorWorld} from './world.js'
import {resolvePlayerSpawn} from './player-spawn.js'
import {characterController,prepareCharacters} from '@travessia/engine/character-controller'
import {spawnCharacter} from '@travessia/engine'

// Offline author audit using the actual existing Studio native world/KCC.
// Each endpoint is built, queried and disposed SEQUENTIALLY. This is not a
// gameplay preparation/activation, never touches a live actor/scene, and
// cannot establish cross-map render continuity or authorize passage.
async function inspect(endpoint){
 const {world,anchor}=endpoint
 if(isSectorWorld(world)||world.terrainProfile!==undefined)return {scene:endpoint.scene,anchor:anchor.id,status:'unsupported',reason:'Apoio de setores/perfil nativo requer preflight real do host.'}
 let sim,physics
 try{
  await prepareCharacters()
  const terrain=makeWorld(world),field=terrain.field;sim=simulate(world,terrain)
  const obstacles=sim.colliders(true),{radius,height,maxStep}=studioSpec.character
  const spawn=resolvePlayerSpawn(anchor.spawn,{field,obstacles,radius,maxStep})
  physics=characterController(studioSpec,field,{extent:physicalTerrainExtent(world),splitSupport:false});physics.sync(sim.colliders())
  const point={x:spawn.position.x,y:spawn.ground,z:spawn.position.z},hit=physics.surfaces.sampleFootprint(point,.65,.65)
  if(!hit||hit.normal.y<.7||Math.abs(hit.point.y-point.y)>.16)return {scene:endpoint.scene,anchor:anchor.id,status:'denied',reason:'Sem apoio nativo estável.'}
  const y=hit.point.y
  if(physics.toolOcclusion({x:point.x,y:y+radius+.055,z:point.z},{x:point.x,y:y+height-radius,z:point.z},Math.max(.1,radius-.03)))return {scene:endpoint.scene,anchor:anchor.id,status:'denied',reason:'Volume nativo ocupado.'}
  const body=spawnCharacter(studioSpec,spawn.position);physics.step(body,1/60,{dx:0,dz:0})
  if(!body.grounded||Math.abs(body.y)>.16||Math.hypot(body.x-point.x,body.z-point.z)>.001)return {scene:endpoint.scene,anchor:anchor.id,status:'denied',reason:'Cápsula nativa sem apoio após passo imóvel.'}
  return {scene:endpoint.scene,anchor:anchor.id,status:'supported',point:{x:point.x,y:hit.point.y,z:point.z},normal:{x:hit.normal.x,y:hit.normal.y,z:hit.normal.z},grounded:body.grounded,colliders:obstacles.length,streamedTerrainColliders:physics.terrainCount}
 }catch(error){return {scene:endpoint.scene,anchor:anchor.id,status:'denied',reason:error.message}}
 finally{try{physics?.dispose()}finally{sim?.dispose()}}
}
export async function preflightStudioCollectionLink(document,id){
 const reference=resolveStudioSceneCollectionLink(document,id),source=await inspect(reference.source),destination=await inspect(reference.destination)
 return Object.freeze({link:reference.link.id,mode:reference.link.mode,source:Object.freeze(source),destination:Object.freeze(destination),
  status:source.status==='supported'&&destination.status==='supported'?'anchors-supported':'denied',
  traversable:false,remaining:Object.freeze(['co-resident-scene-resources','live-actor-lease-handoff','render-origin-continuity','host-authority'])})
}
