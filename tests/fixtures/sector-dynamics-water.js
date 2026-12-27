// Native contract fixture only: same shared Display, outdoor materials,
// shallow water and terrain residency. Direct native rigid world here is a
// test of the future port seam, not a new Studio/game runtime.
import * as T from '@travessia/engine/three'
import R from '@dimforge/rapier3d-compat'
import {terrainGrid,shallowBasin,createWorld,fixedStep,spawnCharacter} from '@travessia/engine'
import {Display,createTerrainResidency,followCamera,waveTexture,shallowWaterSurface} from '@travessia/engine/graphics'
import {characterWorld,prepareCharacters} from '@travessia/engine/character-controller'
import {actors,humanCharacter,fittedOutfit} from '@travessia/engine/humans'
import {loadTerrainTexturePack} from '@travessia/engine/terrain-textures'
import {studioSpec,blank,movementProfile} from '../../studio/world.js'
import {studioMotion} from '../../studio/player-motion.js'
import {createOutdoorEnvironment,studioClimate,environmentDefaults} from '../../studio/environment.js'
import {captureNativeRigidBody,restoreNativeRigidBody,createRigidResidence,createTerrainPortGroup,rigidSupportFootprint} from '../../engine/src/rigid-residency.js'
await prepareCharacters()
const spec={...studioSpec,visuals:{...studioSpec.visuals,quality:0,postprocessing:false}},field=terrainGrid(128,512,()=>0)
const basin=shallowBasin(field,{x:64,z:10,width:8,depth:.32,current:[.15,0],components:[[.38,.21,1.8,.015],[.54,-.3,1.34,.009]],sharpness:.12});basin.seal();field.shallowWater=basin
const canvas=document.querySelector('canvas'),status=document.querySelector('output'),display=Display.forGame(canvas,spec),scene=new T.Scene()
scene.background=new T.Color(0xa1bdce)
const doc={...blank(),environment:{...environmentDefaults,mode:'outdoor',weather:'clear',hour:8.5,ground:0xc2caab,hdr:false,surface:'forest',surfaceScale:4,surfaceBump:.16}}
const textures=await loadTerrainTexturePack(),outdoor=createOutdoorEnvironment(scene,spec,doc,textures),climate=studioClimate(doc,spec)
const ripples=waveTexture(),water=shallowWaterSurface(scene,basin,{sky:outdoor.sky,ripples})
const capsule=characterWorld(field,{streamedTerrain:true,extent:128,resolution:512,bounds:{x:128,z:128},splitSupport:false})
const rigid=new R.World({x:0,y:-9.81,z:0});rigid.timestep=fixedStep
const terrains=new Map(),rigidPort={addTerrain(id,v,i){terrains.set(id,rigid.createCollider(R.ColliderDesc.trimesh(v,i)))},removeTerrain(id){const c=terrains.get(id);if(!c)return false;rigid.removeCollider(c,false);terrains.delete(id);return true}}
const ports=createTerrainPortGroup([capsule,rigidPort]),resident=createTerrainResidency({field,scene,material:outdoor.material,physics:ports,radius:1,budget:2,frameBudget:3,uvScale:4})
const marker=new T.Mesh(new T.BoxGeometry(.6,1.2,.6),new T.MeshStandardMaterial({color:0x995f3b,roughness:.8}));marker.position.set(65,.6,7);marker.castShadow=true;scene.add(marker)
const ballMesh=new T.Mesh(new T.SphereGeometry(.5,24,16),new T.MeshStandardMaterial({color:0xe7ab49,roughness:.4}));ballMesh.castShadow=true;scene.add(ballMesh)
const createBall=at=>{const b=rigid.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(at.x,at.y,at.z).setCcdEnabled(true));rigid.createCollider(R.ColliderDesc.ball(.5).setMass(1),b);return b}
let sphere=createBall({x:62.8,y:1,z:8.5});sphere.setLinvel({x:2,y:0,z:0},true)
const initial=captureNativeRigidBody(sphere);rigid.removeRigidBody(sphere);sphere=null
const ledger=createRigidResidence({capacity:1,capture:()=>captureNativeRigidBody(sphere),remove(){rigid.removeRigidBody(sphere);sphere=null;return true},restore(_id,state){sphere=createBall(state.translation);restoreNativeRigidBody(sphere,state);return true}});ledger.register(1,initial)
const body=spawnCharacter(spec,{x:62.3,z:10}),motion=studioMotion(movementProfile('explore')),library=await actors(),root=new T.Group();scene.add(root)
const rig=humanCharacter(root,library,spec),outfit=spec.assets[spec.character.outfit]
const clothes=fittedOutfit(rig,rig.source,{coat:new T.Color(outfit.coat),trousers:new T.Color(outfit.trousers),skin:new T.Color(outfit.skin),shoes:new T.Color(outfit.shoes)})
const faceOwned=[];rig.face({owned:faceOwned});const animation=rig.motion({floor:field.height}),camera=followCamera(display.cam,spec.camera)
let targetTicks=40,ticks=0,time=0,frames=0,lastFrame,frame,previousTime=0,closed=false,glError=0,waiting=0,suspended,restored=false,mirrorFrames=0,pulseFrames=0,maxDepth=0,maxStep=0,everRigidCross=false,maxSupportError=0
const intervals=[],contacts=[]
const world=createWorld([{step(dt){
 if(ticks>=195)return false
 const to={x:body.x+.1,z:body.z}
 if(!resident.ready(body,to,body.r)){waiting++;return false}
 if(!ledger.isActive(1)&&ticks!==100){
   if(ticks>=100&&ticks<120){/* explicitly suspended, no native body */}
   else if(!ledger.activate(1,state=>{const f=rigidSupportFootprint(state,.6);return resident.ready(f.from,f.to,f.radius)})){waiting++;return false}
 }
 if(ticks===100&&ledger.isActive(1)){ledger.suspend(1);suspended=ledger.state(1)}
 if(ticks===120){if(!ledger.isActive(1)||!suspended)throw Error('Native resume unavailable');restored=true}
 if(ticks>=101&&ticks<120&&JSON.stringify(ledger.state(1))!==JSON.stringify(suspended))throw Error('Suspended state advanced')
 if(sphere){const f=rigidSupportFootprint(ledger.state(1),.6);if(!resident.ready(f.from,f.to,f.radius)){waiting++;return false}}
 const before=body.x;time+=dt;climate.advance(time)
 motion.step(body,dt,ticks<30?{}:{x:1},field,capsule,()=>{},{time,swell:climate.state.swell})
 maxStep=Math.max(maxStep,Math.abs(body.x-before));maxDepth=Math.max(maxDepth,basin.submerged(body,time,climate.state.swell));rigid.step();ticks++
 if(sphere){const p=sphere.translation();if(p.x>64)everRigidCross=true;if(p.y<.7)maxSupportError=Math.max(maxSupportError,Math.abs(p.y-.5-field.height(p.x,p.z)))}
}}])
function sampleGL(){const e=display.gl.getContext().getError();if(e)glError=e}
function snapshot(){sampleGL();const s=ledger.state(1),u=water.mesh.material.uniforms,sorted=[...intervals].sort((a,b)=>a-b);return {ticks,frames,waiting,actor:[body.x,body.y,body.z],grounded:body.grounded,body:s,active:ledger.isActive(1),suspended:!!suspended,restored,everRigidCross,maxDepth,maxStep,maxSupportError,mirrorFrames,pulseFrames,mirrorSize:[u.mirrorMap.value.image.width,u.mirrorMap.value.image.height],resident:resident.stats,rigidTerrain:terrains.size,capsuleTerrain:capsule.terrainCount,framesMs:{p95:sorted[Math.ceil(sorted.length*.95)-1]??0,max:sorted.at(-1)??0},gl:glError}}
function draw(now){
 if(closed)return
 if(lastFrame!=null)intervals.push(now-lastFrame);lastFrame=now
 resident.update(body);if(resident.failed)throw resident.failed.error
 for(let i=0;i<4&&ticks<targetTicks;i++)if(!world.step(fixedStep))break
 const delta=time-previousTime;previousTime=time
 root.position.set(body.x,field.height(body.x,body.z)+body.y,body.z);body.facing=body.yaw;root.rotation.y=Math.PI-body.yaw;animation.pose(delta,time,body)
 camera.update(delta,{body,eye:root.position.y+rig.source.eyes[0][1],third:true,distance:5,pitch:-.3,obstacles:[],height:field.height})
 const pose=ledger.state(1);ballMesh.visible=ledger.isActive(1);ballMesh.position.copy(pose.translation);ballMesh.quaternion.copy(pose.rotation)
 outdoor.update(time,climate.state);display.cam.updateMatrixWorld()
 contacts.length=0;if(basin.submerged(body,time,climate.state.swell)>.01&&body.moving>.02)contacts.push({x:body.x,z:body.z,strength:.7})
 water.cull(display.cam);water.update(time,null,contacts);display.present(scene);sampleGL();frames++
 if(water.mesh.material.uniforms.mirrorActive.value>0)mirrorFrames++;if(water.mesh.material.uniforms.count.value>0)pulseFrames++
 status.textContent=`Native 256m · ${ticks} passos · água ${maxDepth.toFixed(2)}m · ${resident.stats.render} setores · ${ledger.isActive(1)?'esfera ativa':'esfera suspensa'}`
 frame=requestAnimationFrame(draw)
}
window.__sectorDynamicProof={snapshot,advanceTo(target){if(!Number.isSafeInteger(target)||target<=targetTicks||target>195)throw Error('Invalid proof stage');targetTicks=target},dispose(){closed=true;cancelAnimationFrame(frame);world.dispose();ledger.dispose();resident.dispose();ports.dispose();capsule.dispose();rigid.free();water.dispose();ripples.dispose();outdoor.dispose();for(const t of Object.values(textures))t.dispose();for(const m of [marker,ballMesh]){m.removeFromParent();m.geometry.dispose();m.material.dispose()};root.removeFromParent();clothes.geometry.dispose();clothes.material.dispose();rig.skeleton.dispose();for(const r of faceOwned)r.dispose?.();display.dispose();return {resident:resident.stats,rigidTerrain:terrains.size,ledger:ledger.stats}}}
frame=requestAnimationFrame(draw)
