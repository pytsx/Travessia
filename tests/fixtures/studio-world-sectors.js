// Native visual/physical proof, not the editor nor a new game/runtime.
// The test advances the existing fixed world in batches between actual
// rendered frames to avoid imposing a 54s real-time wait in software GL.
import * as T from '@travessia/engine/three'
import {generateWorld,createWorld,fixedStep,spawnCharacter} from '@travessia/engine'
import {Display,createTerrainResidency,followCamera} from '@travessia/engine/graphics'
import {characterWorld,prepareCharacters} from '@travessia/engine/character-controller'
import {createTiledNavigationMesh,navigationTileGeometry,advanceAgent} from '@travessia/engine/navigation'
import {actors,humanCharacter,fittedOutfit} from '@travessia/engine/humans'
import {loadTerrainTexturePack} from '@travessia/engine/terrain-textures'
import {studioSpec,blank} from '../../studio/world.js'
import {createOutdoorEnvironment,studioClimate} from '../../studio/environment.js'

await prepareCharacters()
const spec={...studioSpec,visuals:{...studioSpec.visuals,quality:0,postprocessing:false}}
const field=generateWorld({...studioSpec.world,size:[256,256],resolution:512,relief:[{amplitude:.6,frequency:.025}]})
const canvas=document.querySelector('canvas'),status=document.querySelector('output')
const display=Display.forGame(canvas,spec),scene=new T.Scene();scene.background=new T.Color(0xa1bdce)
const doc={...blank(),environment:{mode:'outdoor',weather:'clear',hour:8.5,ground:0xc2caab,hdr:false,surface:'forest',surfaceScale:4,surfaceBump:.16}}
const textures=await loadTerrainTexturePack(),outdoor=createOutdoorEnvironment(scene,spec,doc,textures),climate=studioClimate(doc,spec)
const motion=characterWorld(field,{streamedTerrain:true,extent:128,resolution:512,bounds:{x:128,z:128},splitSupport:false})
const solids=[{id:1,x:-64,z:-32,halfX:2,halfZ:6,r:6.5,bottom:field.height(-64,-32),top:field.height(-64,-32)+3,yaw:0},
  {id:2,x:32,z:0,halfX:8,halfZ:2,r:8.3,bottom:field.height(32,0),top:field.height(32,0)+3,yaw:0}]
motion.sync(solids)
const obstacleMaterial=new T.MeshStandardMaterial({color:0x657474,roughness:1}),obstacles=[]
for(const o of solids){
 const mesh=new T.Mesh(new T.BoxGeometry(o.halfX*2,o.top-o.bottom,o.halfZ*2),obstacleMaterial)
 mesh.position.set(o.x,(o.bottom+o.top)/2,o.z);mesh.castShadow=mesh.receiveShadow=true;scene.add(mesh);obstacles.push(mesh)
}
const resident=createTerrainResidency({field,scene,material:outdoor.material,physics:motion,radius:1,budget:2,frameBudget:3,uvScale:doc.environment.surfaceScale})
const navCfg={originX:-128,originZ:-128,minY:-2,maxY:4,columns:4,rows:4,tileSize:64}
const nav=await createTiledNavigationMesh(navCfg)
for(let z=0;z<4;z++)for(let x=0;x<4;x++)nav.add(x,z,navigationTileGeometry(field,solids,{...navCfg,tileX:x,tileZ:z,spacing:.5,border:2}))
const point=(x,z)=>({x,y:field.height(x,z),z}),start=point(-112,-96),goal=point(100,100)
const path=nav.path(start,goal)
if(!path)throw Error('Native global route unavailable')
const body=spawnCharacter(spec,{x:start.x,z:start.z});body.grounded=true
const library=await actors(),root=new T.Group();scene.add(root)
const rig=humanCharacter(root,library,spec),outfit=spec.assets[spec.character.outfit]
const clothes=fittedOutfit(rig,rig.source,{coat:new T.Color(outfit.coat),trousers:new T.Color(outfit.trousers),skin:new T.Color(outfit.skin),shoes:new T.Color(outfit.shoes)})
const faceOwned=[];rig.face({owned:faceOwned})
const animation=rig.motion({floor:field.height}),camera=followCamera(display.cam,spec.camera)
let index=1,time=0,ticks=0,waiting=0,largest=0,worstY=0,closed=false,frame,lastFrame,renderFrames=0,previousTime=0
const seen=new Set(),intervals=[]
let glError=0
function sampleGL(){const error=display.gl.getContext().getError();if(error)glError=error;return glError}
const world=createWorld([{step(dt){
 if(index>=path.length)return false
 const target=path[index],distance=Math.hypot(target.x-body.x,target.z-body.z)
 if(distance<.09){index++;return index<path.length}
 const amount=Math.min(distance,5.4*dt),to={x:body.x+(target.x-body.x)/distance*amount,z:body.z+(target.z-body.z)/distance*amount}
 if(!resident.ready(body,to,body.r)){waiting++;return false}
 const before={x:body.x,z:body.z}
 advanceAgent(motion,body,target,dt,{speed:5.4,range:0,index:0,urgent:true})
 largest=Math.max(largest,Math.hypot(body.x-before.x,body.z-before.z));worstY=Math.max(worstY,Math.abs(body.y))
 if(!Number.isFinite(body.y)||Math.abs(body.y)>.13)throw Error('Native terrain seam support lost')
 for(const o of solids)if(Math.abs(body.x-o.x)<o.halfX-.01&&Math.abs(body.z-o.z)<o.halfZ-.01)throw Error('Native collision breached')
 seen.add(Math.floor(body.x/64)+','+Math.floor(body.z/64));ticks++;time+=dt;climate.advance(time)
}}])
function snapshot(){
 const sorted=[...intervals].sort((a,b)=>a-b)
 return {ticks,waiting,renderFrames,visited:seen.size,largest,worstY,finished:index===path.length,
   path:path.length,navTiles:nav.nativeCount,body:[body.x,body.y,body.z],resident:resident.stats,
   frames:{p95:sorted[Math.ceil(sorted.length*.95)-1]??0,max:sorted.at(-1)??0},gl:sampleGL()}
}
function draw(now){
 if(closed)return
 if(lastFrame!=null)intervals.push(now-lastFrame);lastFrame=now
 resident.update(body)
 if(resident.failed)throw resident.failed.error
 // Controlled accelerated fixture: 16 genuine steps, no larger dt and no
 // coordinate writes except the native KCC. Not a gameplay FPS benchmark.
 for(let i=0;i<16&&index<path.length;i++){if(!world.step(fixedStep))break}
 const delta=time-previousTime;previousTime=time
 root.position.set(body.x,field.height(body.x,body.z)+body.y,body.z);body.facing=body.yaw;root.rotation.y=Math.PI-body.yaw
 animation.pose(delta,time,body)
 camera.update(delta,{body,eye:root.position.y+rig.source.eyes[0][1],third:true,distance:7,pitch:-.2,obstacles:solids,height:field.height})
 outdoor.update(time,climate.state)
 display.present(scene);sampleGL();renderFrames++
 const s=resident.stats
 status.textContent='Campo 256m · '+s.render+' malhas / '+s.physics+' colisores · '+ticks+' passos · '+seen.size+' setores · '+(index===path.length?'destino alcançado':'prova nativa')
 frame=requestAnimationFrame(draw)
}
window.__sectorProof={snapshot,dispose(){
 if(closed)return
 closed=true;cancelAnimationFrame(frame);world.dispose();resident.dispose();motion.dispose();nav.dispose()
 outdoor.dispose();for(const t of Object.values(textures))t.dispose()
 for(const mesh of obstacles){mesh.removeFromParent();mesh.geometry.dispose()}obstacleMaterial.dispose()
 root.removeFromParent();clothes.geometry.dispose();clothes.material.dispose();rig.skeleton.dispose();for(const r of faceOwned)r.dispose?.()
 display.dispose()
 return resident.stats
}}
frame=requestAnimationFrame(draw)
