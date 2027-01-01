// Reuses the core's exact single visual/native triangle owner. Studio owns
// the two existing native ports and their disposal order, not a new world.
import * as T from '@travessia/engine/three'
import {spawnCharacter} from '@travessia/engine'
import {createVoxelEditAdmission} from '@travessia/engine/voxel-edit-admission'
import {createVoxelScene} from '@travessia/engine/voxel-world'
import {characterController} from '@travessia/engine/character-controller'
import {createTerrainPortGroup} from '@travessia/engine/rigid-bodies'
import {validateStudioVoxelTerrain,voxelDocumentBounds} from './voxel-terrain.js'
export function mountStudioVoxelPreview({scene,document,spec,field,rigidPort,quality=0}){
 const saved=validateStudioVoxelTerrain(document),bounds=voxelDocumentBounds(saved)
 if(!saved||!scene?.isScene||scene.getObjectByName('VoxelWorld')||!rigidPort)throw TypeError('Invalid native voxel preview host')
 const character=characterController(spec,field,{extent:bounds.extent,streamedTerrain:true,splitSupport:false,terrainOcclusion:true})
 let ports,voxel,disposed=false,playing=false
 try{
  ports=createTerrainPortGroup([character,rigidPort])
  voxel=createVoxelScene({recipe:saved.recipe,snapshot:saved.snapshot??null,scene,physics:ports,quality,admitEdit:createVoxelEditAdmission({actors:()=>[],rigidWorld:rigidPort})})
  character.sync([])
 }catch(error){voxel?.dispose();ports?.dispose();character.dispose();throw error}
 const root=scene.getObjectByName('VoxelWorld')
 const bounds3=new T.Box3(),ray=new T.Raycaster(),down=new T.Vector3(0,-1,0)
 function sampleAt(x,z){
  scene.updateMatrixWorld(true);bounds3.setFromObject(root)
  ray.set(new T.Vector3(x,bounds3.max.y+1,z),down)
  const visual=ray.intersectObject(root,true)[0]
  if(!visual)return null
  const hit=character.surfaces.sample({x,y:visual.point.y+.3,z},1,.3)
  return hit&&Math.abs(hit.point.y-visual.point.y)<.002?hit:null
 }
 function resolveSpawn(authored){
  const r=spec.character.radius,h=spec.character.height,maxStep=spec.character.maxStep
  const m=bounds.playable*.45
  const candidates=authored?[authored]:[{x:0,z:m,yaw:0},{x:0,z:-m,yaw:0},{x:m,z:0,yaw:0},{x:-m,z:0,yaw:0},{x:m,z:m,yaw:0},{x:-m,z:-m,yaw:0},{x:0,z:0,yaw:0}]
  for(const {x,z,yaw} of candidates){
   if(![x,z,yaw].every(Number.isFinite)||Math.abs(x)+r>bounds.playable||Math.abs(z)+r>bounds.playable)continue
   const samples=[sampleAt(x,z)]
   for(let i=0;i<8;i++){const a=i*Math.PI/4;samples.push(sampleAt(x+r*Math.cos(a),z+r*Math.sin(a)))}
   if(samples.some(q=>!q||q.normal.y<Math.SQRT1_2-1e-4))continue
   const y=samples[0].point.y,max=Math.max(...samples.map(q=>q.point.y)),min=Math.min(...samples.map(q=>q.point.y))
   if(max-min>maxStep||max-y>.10)continue
   // Existing thick native shape sweep along the capsule spine; conservative
   // clearance at the exact real exposed surface, not a heightfield test.
   const base=max+.055
   if(character.toolOcclusion({x,y:base+r,z},{x,y:base+h-r,z},r))continue
   const probe=spawnCharacter(spec,{x,y:base,z,yaw});probe.grounded=true
   const accepted=character.probeAdoption(probe,1/60,{dx:0,dz:0,descent:Math.min(maxStep,base-y+.08)})
   if(!accepted||Math.abs(accepted.y-y)>.12)continue
   return Object.freeze({x:accepted.x,y:accepted.y,z:accepted.z,yaw,grounded:true,support:accepted.support})
  }
  throw Error('Ponto inicial volumétrico sem apoio/folga nativos para a cápsula.')
 }
 return Object.freeze({
  physics:character,
  resolveSpawn,
  beginPlay(authored){if(disposed||playing)throw Error('Prévia volumétrica indisponível.');const spawn=resolveSpawn(authored);playing=true;return spawn},
  endPlay(){playing=false},
  sampleFoot(x,z,y){const hit=character.surfaces.sample({x,y,z},.65,.32);return hit&&hit.normal.y>=Math.SQRT1_2-1e-4?hit.point.y:null},
  editAuthor(request){if(disposed||playing)throw Error('Saia do jogo para editar o volume autorado.')
   const result=voxel.edit(request)
   if(result.status==='committed'){character.sync([]);return {...result,snapshot:voxel.snapshot()}}
   return result
  },
  get stats(){return {...voxel.stats,characterColliders:character.terrainCount,rigidColliders:rigidPort.terrainCount}},
  get root(){return root},
  navigationInput:()=>voxel.navigationInput(),
  habitatInput:()=>voxel.habitatInput(),
  sample:(point,reach=3,rise=3)=>character.surfaces.sample(point,reach,rise),
  dispose(){if(disposed)return;disposed=true;try{voxel.dispose()}finally{try{ports.dispose()}finally{character.dispose()}}}
 })
}
