// Optional authored material comparison. Same existing native rigidWorld,
// voxelScene, characterWorld, scene and tick owner. No custom contact forces.
import * as T from '@travessia/engine/three'
import {rigidWorld,createTerrainPortGroup} from '@travessia/engine/rigid-bodies'
import {createVoxelScene,voxelRecipe} from '@travessia/engine/voxel-world'
import {prototypePhysicalMaterials} from '@travessia/engine/physical-materials'
export const materialPlaygroundRecipe=voxelRecipe({
 version:1,seed:14527,chunks:[3,1,3],cellSize:1,ground:5.5,relief:0,cave:null,
 materials:['river-sand','dry-loam','fractured-scree'],mechanics:{version:1,profiles:prototypePhysicalMaterials},
 materialZones:[{min:[0,0],max:[8,8],material:'river-sand'},{min:[16,0],max:[24,8],material:'dry-loam'},{min:[0,16],max:[8,24],material:'fractured-scree'}]
})
const lanes=Object.freeze([
 Object.freeze({id:1,key:'0,0,0',material:'river-sand',name:'Areia',x:-8,z:-8}),
 Object.freeze({id:2,key:'2,0,0',material:'dry-loam',name:'Terra',x:8,z:-8}),
 Object.freeze({id:3,key:'0,0,2',material:'fractured-scree',name:'Pedra',x:-8,z:8})
])
const boxHalf=.25,ground=5.5,impulse=4,settleTicks=120,trialTicks=120
const datum={height:()=>0,step:1,resolution:24}
export function mountMaterialPlayground({scene,character,quality=0}){
 if(!scene?.isScene||typeof character?.sync!=='function')throw TypeError('Material playground host')
 const rigid=rigidWorld(datum,{extent:12,streamedTerrain:true,terrainOcclusion:true})
 const ports=createTerrainPortGroup([character,rigid]),records=new Map(),rails=[],boxes=[]
 const group=new T.Group();group.name='MaterialPlayground';const signs=[]
 const boxGeometry=new T.BoxGeometry(.5,.5,.5),boxMaterial=new T.MeshStandardMaterial({color:0xd6af70,roughness:.58,metalness:.05})
 const railMaterial=new T.MeshStandardMaterial({color:0xabc6cb,transparent:true,opacity:.23,roughness:.15,depthWrite:false})
 const edgeMaterial=new T.LineBasicMaterial({color:0x8cbec6,transparent:true,opacity:.8})
 let voxel=null,closed=false,pending=false,phase='settling',elapsed=0,accepted=0,origins=[],finalDistances=null,velocities=[]
 const physics={addTerrain(id,v,i,p){ports.addTerrain(id,v,i,p);records.set(id.split(':')[1],id)},
  removeTerrain(id){const ok=ports.removeTerrain(id);if(ok)records.delete(id.split(':')[1]);return ok}}
 function rail(id,x,z,halfX,halfZ){
  const height=2.8,bottom=ground
  const mesh=new T.Mesh(new T.BoxGeometry(2*halfX,height,2*halfZ),railMaterial)
  mesh.position.set(x,bottom+height/2,z)
  const edges=new T.LineSegments(new T.EdgesGeometry(mesh.geometry),edgeMaterial);mesh.add(edges);group.add(mesh)
  rails.push({id,x,z,halfX,halfZ,bottom,top:bottom+height,mesh})
  rigid.add({id,shape:'box',x,y:bottom,z,halfX,halfZ,height,solid:true})
 }
 function syncMotion(){
  if(closed)return
  character.sync([...rails.map(({mesh,...r})=>r),...boxes.map(({row})=>{
   const at=rigid.pose(row.id);return {id:row.id,x:at.x,z:at.z,bottom:at.y,top:at.y+.5,halfX:boxHalf,halfZ:boxHalf}
  })])
 }
 function label(row){
  if(typeof document==='undefined')return
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=96
  const ctx=canvas.getContext('2d');if(!ctx)return
  ctx.fillStyle='rgba(19,29,36,.87)';ctx.fillRect(2,2,252,92)
  ctx.strokeStyle='#b9d4d7';ctx.lineWidth=3;ctx.strokeRect(3,3,250,90)
  ctx.textAlign='center';ctx.fillStyle='#f1eee5';ctx.font='bold 32px sans-serif';ctx.fillText(row.name,128,38)
  ctx.font='23px sans-serif';ctx.fillText('μ '+prototypePhysicalMaterials[row.material].friction.toFixed(2),128,73)
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace
  const material=new T.SpriteMaterial({map:texture,depthTest:true,transparent:true})
  const sprite=new T.Sprite(material);sprite.position.set(row.x+1,ground+3.25,row.z);sprite.scale.set(2.2,.825,1)
  group.add(sprite);signs.push({texture,material})
 }
 function syncVisual(){for(const {row,mesh} of boxes){const at=rigid.pose(row.id);mesh.position.set(at.x,at.y+boxHalf,at.z)}}
 try{
  voxel=createVoxelScene({recipe:materialPlaygroundRecipe,scene,physics,quality:Math.min(1,quality),homogeneousTerrainMaterials:true,admitEdit:()=>false})
  for(const [i,row] of lanes.entries()){
   const material=rigid.terrainMaterial(records.get(row.key))
   if(material?.mode!=='mechanical'||material.profile.friction!==prototypePhysicalMaterials[row.material].friction)throw Error('Authored homogeneous lane unavailable')
   // Equal body geometry, mass and native body coefficients in all lanes.
   rigid.add({id:row.id,shape:'box',x:row.x,y:8,z:row.z,halfX:boxHalf,halfZ:boxHalf,height:.5,mass:1,friction:.3,restitution:0,dynamic:true})
   const mesh=new T.Mesh(boxGeometry,boxMaterial);mesh.name='Caixa '+row.name;mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);boxes.push({row,mesh});label(row)
   // Explicit transparent safety panels: actual static solid native colliders
   // and matching KCC proxies. The player may inspect, but not enter the
   // protected lanes or interact physically with moving test bodies.
   const mid=row.x+1,halfX=2.3,halfZ=1.15,t=.04,n=100+i*4
   rail(n,mid,row.z-halfZ,halfX,t);rail(n+1,mid,row.z+halfZ,halfX,t)
   rail(n+2,mid-halfX,row.z,t,halfZ);rail(n+3,mid+halfX,row.z,t,halfZ)
  }
  scene.add(group);syncVisual();syncMotion()
 }catch(error){try{voxel?.dispose()}finally{ports.dispose();rigid.dispose();for(const item of rails){item.mesh.geometry.dispose();item.mesh.children[0].geometry.dispose()}boxGeometry.dispose();boxMaterial.dispose();railMaterial.dispose();edgeMaterial.dispose();for(const sign of signs){sign.material.dispose();sign.texture.dispose()}group.removeFromParent()}throw error}
 function inspect(){
  return Object.freeze({phase,accepted,elapsed,impulse,rows:Object.freeze(boxes.map(({row})=>{
   const at=rigid.pose(row.id),start=origins.find(o=>o.id===row.id)
   const profile=rigid.terrainMaterial(records.get(row.key))
   return Object.freeze({id:row.id,name:row.name,material:row.material,x:at.x,y:at.y,z:at.z,
    supported:rigid.supported(row.id),friction:profile.friction,restitution:profile.restitution,excavationJPerM3:profile.profile.excavationJPerM3,mode:profile.mode,
    displacement:finalDistances?.get(row.id)??(start?at.x-start.x:0),initialVelocityX:velocities.find(v=>v.id===row.id)?.x??null})
  }))})
 }
 function step(){
  if(closed)return
  if(pending){pending=false;if(phase==='ready'){
   if(!boxes.every(({row})=>rigid.supported(row.id)&&rigid.predictImpulseState(row.id,impulse,0)))throw Error('Native comparison not ready')
   origins=boxes.map(({row})=>({id:row.id,...rigid.pose(row.id)}))
   for(const {row} of boxes)if(!rigid.impulse(row.id,impulse,0))throw Error('Native comparison impulse refused')
   velocities=boxes.map(({row})=>({id:row.id,x:rigid.capture(row.id).linear.x}));phase='running';elapsed=0;accepted++
  }}
  rigid.step()
  if(phase==='settling'&&++elapsed>=settleTicks&&boxes.every(({row})=>rigid.supported(row.id))){phase='ready';elapsed=0}
  else if(phase==='running'&&++elapsed>=trialTicks){finalDistances=new Map(boxes.map(({row})=>[row.id,rigid.pose(row.id).x-origins.find(o=>o.id===row.id).x]));phase='finished';elapsed=trialTicks}
  syncVisual();syncMotion()
 }
 return {voxel,step,syncMotion,inspect,queue(){if(closed||phase!=='ready'||pending)return false;pending=true;return true},clear(){pending=false},
  dispose(){if(closed)return;closed=true;pending=false;try{voxel.dispose()}finally{
   ports.dispose();rigid.dispose();character.sync([]);group.removeFromParent()
   for(const r of rails){r.mesh.geometry.dispose();r.mesh.children[0].geometry.dispose()}
   boxGeometry.dispose();boxMaterial.dispose();railMaterial.dispose();edgeMaterial.dispose();for(const sign of signs){sign.material.dispose();sign.texture.dispose()}
  }}}
}
