// Uses the existing original Selva vegetation, torch geometry, flame and
// scene-light system; only the bounded source placements are transformed.
import * as T from '@travessia/engine/three'
import {group} from './arte.js'
import {pointLightVolumes,registerOpticalObject,staticScenery} from '@travessia/engine/graphics'
import {flora} from './flora.js'
import {mountAuthoredTorch} from './cenarios.js'
import {selvaTorchMaterial} from './torch-material.js'
import {braziers} from './luminares.js'
import {residentPropVisuals,mountTorchLeases} from './selva-voxel-art-leases.js'
import {selvaVoxelPlacement} from './selva-voxel-native.js'
export function mountSelvaVoxelArt({scene,art:a,game,quality,proof,props,sunRig,streamed=false,visualAnchors=null}){
 const env=group(scene),fires=[],volumes=pointLightVolumes(scene),flame='#ff6f1c'
 const dark=new T.MeshPhongMaterial({color:0x504b49,map:a.tex.tiles[1]})
 const torchBrass=selvaTorchMaterial(scene,0,quality,true)??'@#ba8951'
 if(torchBrass?.isMaterial)sunRig.bindMaterial(torchBrass)
 const resident=streamed?residentPropVisuals(proof):null
 const map=resident?{place:resident.position}:selvaVoxelPlacement(proof,game.character,props)
 // Retain all original scenery when consuming original RNG/leaf sequence,
 // then transform/filter only at the explicit placement boundary.
 const sourceGame={field:proof.original.field,i:0,seed:proof.original.seed,scenery:proof.original.scenery,p:game.p,climate:game.climate}
 const vegetation=flora(scene,a.tex.plants,sourceGame,quality===2,volumes,{placement:map.place,sampleTerrain:map.sampleTerrain,...(resident?{resident}:{})})
 if(resident){
  const torch=mountTorchLeases({scene,art:a,proof,mountAuthoredTorch,braziers,registerOpticalObject,dark,brass:torchBrass}),empty=[]
  let active=empty,last=null
  function sync(){const rows=active===null?empty:visualAnchors?.()??active;if(rows===last)return;resident.sync(rows);torch.sync(rows);last=rows}
  const draw=(t,camera)=>{sync();torch.update(t);vegetation(camera,volumes.update())};draw.sync=next=>{active=next;sync()};sync();return draw
 }
 for(const o of props.filter(o=>o.kind==='torch')){
  const p=group(env,o.x,o.y,o.z);p.rotation.y=o.spin
  mountAuthoredTorch({scene,a,p,o,dark,torchBrass,flame,fires})
  registerOpticalObject(scene,p,{id:o,object:o,batched:true})
 }
 const flicker=braziers(scene,fires,flame)
 a.instance(env);staticScenery(scene,env)
 const lights=fires.map(f=>{const l=new T.PointLight(flame,13,8,1.7);l.position.set(f.x,f.y,f.z);scene.add(l);return l})
 return (t,camera)=>{
  flicker(t)
  for(const [j,f] of fires.entries()){
   const strength=.67+Math.sin(t*9+f.x)*.115+Math.sin(t*21+f.z)*.082
   f.halo.material.opacity=.64+.28*strength;lights[j].intensity=11+strength*5
  }
  const changed=volumes.update();vegetation(camera,changed)
 }
}
