import {createHash} from 'node:crypto'
import * as T from 'three'
import {createVoxelScene} from '@travessia/engine/voxel-world'
import {characterWorld} from '@travessia/engine/character-controller'
import {rigidWorld,createTerrainPortGroup} from '@travessia/engine/rigid-bodies'
import {createVoxelEditAdmission} from '@travessia/engine/voxel-edit-admission'
import {prototypePhysicalMaterials} from '@travessia/engine/physical-materials'

export const recipe={version:1,seed:234890,chunks:[3,1,3],cellSize:.5,ground:4,relief:0,cave:null,
  materials:Object.keys(prototypePhysicalMaterials),mechanics:{version:1,profiles:prototypePhysicalMaterials},
  brush:{version:1,mode:'signed-sphere'}}
export const packet=(id='a',patch={})=>({version:1,sourceId:'body',eventId:id,tick:1,mode:'impact',
  radiusM:.39,shape:'sphere',positionM:[-2,2,-2],direction:[0,-1,0],massKg:25,speedMps:40,durationTicks:0,...patch})
export function terrainHash(world){
  const {positions,indices}=world.navigationInput()
  return createHash('sha256').update(positions).update(indices).digest('hex')
}
// Independent signed volume of the closed Float32 mesh consumed by Rapier.
export function volume(world){
  const {positions:p,indices:t}=world.navigationInput()
  let sum=0
  for(let i=0;i<t.length;i+=3){
    const a=3*t[i],b=3*t[i+1],c=3*t[i+2]
    sum+=(p[a]*(p[b+1]*p[c+2]-p[b+2]*p[c+1])+p[a+1]*(p[b+2]*p[c]-p[b]*p[c+2])+p[a+2]*(p[b]*p[c+1]-p[b+1]*p[c]))/6
  }
  return sum
}
export function fixture(snapshot=null,input=recipe,materialMoistureAt=null){
  const field={height:()=>0,step:1,resolution:12},options={streamedTerrain:true,terrainOcclusion:true}
  const character=characterWorld(field,options),rigid=rigidWorld(field,options),scene=new T.Scene()
  const group=createTerrainPortGroup([character,rigid]),actors=[]
  let add=-1,remove=-1
  const physics={
    addTerrain(...args){if(--add===0)throw Error('stage refused');group.addTerrain(...args)},
    removeTerrain(id){if(--remove===0)return false;return group.removeTerrain(id)},
    get failed(){return group.failed}
  }
  const world=createVoxelScene({recipe:input,snapshot,scene,physics,materialMoistureAt,admitEdit:createVoxelEditAdmission({actors:()=>actors,rigidWorld:rigid})})
  function height(x=-2,z=-2){
    character.sync([])
    return character.surfaces.sampleFootprint({x,y:2,z},2,2)?.point.y
  }
  return {world,scene,character,rigid,actors,height,inject(a=-1,b=-1){add=a;remove=b},
    hit(stimulus,extra={}){return world.impact({revision:world.revision,stimulus,...extra})},
    dispose(){world.dispose();group.dispose();character.dispose();rigid.dispose()}}
}
