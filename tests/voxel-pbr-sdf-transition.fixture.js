// Material transition optical A/B on the exact delivered SDF Game, real scene lighting and
// pooled maps, one frozen close camera. No product flag or UI change.
import * as T from '@travessia/engine/three'
import {Display,volume} from '@travessia/engine/graphics'
import {createVoxelMaterialTransitionStudy} from '../engine/src/pbr-material-transition.js'
import {gameSpec} from '../games/divina-comedia/game.js'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {prepareVoxelGame,makeVoxelPreview} from '../games/divina-comedia/src/voxel-preview.js'
const hash=async a=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',a))).map(n=>n.toString(16).padStart(2,'0')).join('')
const median=a=>[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)]
export async function probe(){
 const canvas=document.createElement('canvas');document.body.style.margin='0';document.body.append(canvas)
 // Exactly one Display; direct PBR diagnostic (no HDR/DOF/blur to confound
 // transition). Same regional daylight, sky, atmosphere and actual maps.
 const display=Display.forGame(canvas,gameSpec,{quality:0,postprocessing:false,fov:55,far:100});display.adapt=()=>1
 const gl=display.gl.getContext(),scene=new T.Scene(),game=new Game(fresh('Optical diagnostic',true)),sky=volume()
 prepareVoxelGame(game,'selva-natural');await game.prepareMotion()
 const animate=makeVoxelPreview(scene,{tex:{sky}},game,0)
 for(let i=0;i<70;i++)game.tick(1/60,{})
 if(!game.p.grounded)throw Error('SDF Game spawn unsupported')
 game.view.look(game.p,Math.PI,-.45);game.voxelPreview.selectTool();game.action('primary');game.tick(1/60,{})
 const edit=game.voxelPreview.lastResult,world=game.voxelPreview.voxel,group=scene.getObjectByName('VoxelWorld')
 if(edit?.status!=='committed'||world.revision!==1||!game.selvaVoxelSource.recipe.brush)throw Error('SDF Game action failed')
 const at=world.position(...edit.center);display.cam.position.set(at[0]+2.45,at[1]+2.45,at[2]+3.1);display.cam.lookAt(at[0],at[1]+.25,at[2]);display.cam.updateMatrixWorld(true);animate(0,0,display.cam)
 const meshData=()=>group.children.map(m=>({vertices:m.geometry.attributes.position.array,normals:m.geometry.attributes.normal.array,uv:m.geometry.attributes.uv.array,indices:m.geometry.index.array,groups:m.geometry.groups}))
 const receipt=async()=>Promise.all(meshData().map(async o=>[await hash(o.vertices),await hash(o.normals),await hash(o.uv),await hash(o.indices),o.groups]))
 const geometry=JSON.stringify(await receipt()),saved=JSON.stringify(world.snapshot()),props=JSON.stringify(game.voxelPreview.selvaProps()),initialPose=JSON.stringify(game.p),pool=JSON.stringify(world.stats.materials),sources=group.children.map(m=>m.material)
 const walk=()=>{const p={x:0,y:3.6,z:0,r:.36,vx:0,vy:0,vz:0,grounded:false};for(let i=0;i<70;i++)game.character.step(p,1/60,{dx:0,dz:-.025});return p}
 const route=JSON.stringify(walk());if(!JSON.parse(route).grounded)throw Error('SDF native route not grounded')
 const lease=createVoxelMaterialTransitionStudy([...group.children]),frames={},times={baseline:[],blended:[]},draws={};
 function render(){display.present(scene);gl.finish();const e=gl.getError();if(e!==gl.NO_ERROR)throw Error('Native GL '+e)}
 async function physicalOracle(){if(JSON.stringify(await receipt())!==geometry||JSON.stringify(world.snapshot())!==saved||JSON.stringify(game.voxelPreview.selvaProps())!==props||JSON.stringify(game.p)!==initialPose||JSON.stringify(world.stats.materials)!==pool||JSON.stringify(walk())!==route||game.character.terrainCount!==9)throw Error('PBR-only condition altered native state')}
 async function frame(id){render();const pixels=new Uint8Array(canvas.width*canvas.height*4);gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);if(gl.getError()!==gl.NO_ERROR)throw Error('Native PBR readback error');const png=canvas.toDataURL('image/png');frames[id]={sha256:await hash(pixels),png,size:[canvas.width,canvas.height]};await physicalOracle()}
 try{
  // Warm both native programs once, without recording shader startup as steady-state cost.
  await frame('baseline');lease.setEnabled(true);await frame('blended');lease.setEnabled(false);await frame('rollback');if(frames.baseline.sha256!==frames.rollback.sha256)throw Error('PBR restore pixels not exact')
  // ABBA synchronized wall receipt only (CPU + driver wait + native work,
  // not physical GPU FPS). Same view/light/geometry and actual GL finish.
  for(const mode of ['baseline','blended','blended','baseline']){
   lease.setEnabled(mode==='blended');render()
   for(let i=0;i<3;i++){const at=performance.now();render();times[mode].push(performance.now()-at)}
   draws[mode]={calls:display.gl.info.render.calls,triangles:display.gl.info.render.triangles,programs:display.gl.info.programs.length}
  }
  lease.setEnabled(false);await frame('final-rollback');if(frames.baseline.sha256!==frames['final-rollback'].sha256)throw Error('PBR final rollback not exact')
  if(!group.children.every((m,i)=>m.material===sources[i]))throw Error('Pooled original identity not restored')
  return {frames,edit,at,route:JSON.parse(route),geometry:JSON.parse(geometry),pool:JSON.parse(pool),draws,times,medianMs:{baseline:median(times.baseline),blended:median(times.blended)},timingBasis:'software native synchronized wall, not GPU FPS',transition:lease.stats,postprocessing:display.postprocessing}
 }finally{lease.dispose();game.disposeMotion();scene.traverse(o=>{o.geometry?.dispose();o.material?.dispose?.()});sky.dispose();display.dispose()}
}
