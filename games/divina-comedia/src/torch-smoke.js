// Ordinary authored torch presentation. Uses the existing generic factory
// for continuous organic smoke; never changes fire geometry/light/heat.
import {compileVfx,createVfx} from '@travessia/engine/vfx'
import {Group,Vector3} from '@travessia/engine/three'
// Explicit OFF is test-only, for same-world comparison. Ordinary builds always use smoke.
export const torchSmokeRequested=(search,test=typeof __TEST__!=='undefined'&&__TEST__)=>!test||new URLSearchParams(search??globalThis.location?.search).get('torchSmoke')!=='0'
const smokeRecipe={
 version:2,id:'torch-billowing-smoke',seed:35021,components:[{
   id:'billows',type:'billow',socket:'fuel',normal:'lift',
   // The visible fuel edge is 0.20 m around the authored grate.
   // Preserve the existing upper plume, but do not hide early smoke in the bright center.
   duration:30,rate:9,limit:30,burst:0,life:2.65,shape:'ring',radius:.20,
   blend:'alpha',color:'#696864',size:.65,sizeCurve:[.23,.35,.59,.94,1.17],opacity:.34,
   opacityCurve:[.48,.65,.82,.70,.30,0],spread:.30,speed:1.18,
   wind:[.13,.08,.035],turbulence:.105,
 }]
}
export const torchSmokeRecipe=compileVfx(smokeRecipe)
// Spatial wind sets the birth lift direction; no conflicting fixed horizontal
// acceleration can bend it against that direction. Vertical buoyancy persists.
export const spatialTorchSmokeRecipe=compileVfx({...smokeRecipe,id:'torch-billowing-smoke-regional',components:smokeRecipe.components.map(c=>({...c,wind:[0,.08,0]}))})
// Same emitter, life, trajectory, pool and cap. Only newly born billow
// rate reads the bounded sourceGain from the actual exposed flame.
export const exposedTorchSmokeRecipe=compileVfx({...smokeRecipe,id:'torch-billowing-smoke-exposed',
 channels:{sourceGain:{min:.8,max:1,default:1}},components:smokeRecipe.components.map(c=>({...c,wind:[0,.08,0],bind:[{field:'rate',input:'sourceGain',curve:[.8,1]}]}))})
const duration=30
const slot=()=>({source:null,position:new Vector3(),lift:new Vector3(0,1,0),id:0,previous:0,serial:0,values:{sourceGain:1}})
export function torchSmokePresenter(scene,fires,quality){
 const capacity=quality===0?0:quality===1?3:4
 if(!capacity||!fires.length)return null
 const root=new Group();root.name='VFX · Fumaça de tochas'
 // The mirror owner excludes direct scene children. Keep the entire batch
 // out of that capture, and compose smoke before existing additive fire.
 root.userData.excludeReflection=true;root.renderOrder=-1;scene.add(root)
 const world=createVfx(root,{particles:capacity*30,segments:capacity*30,effects:capacity*2,spheres:1,instances:1,near:12,far:28,coverage:.95})
 world.prepare([torchSmokeRecipe,spatialTorchSmokeRecipe,...(fires.some(f=>f.weatherExposure?.exposed)?[exposedTorchSmokeRecipe]:[])])
 const slots=Array.from({length:capacity},slot),p=new Vector3(),eye=new Vector3()
 let active=false,closed=false
 function release(s){if(s.id)world.stop(s.id);if(s.previous)world.stop(s.previous);s.source=null;s.id=s.previous=0;s.serial=0}
 function visible(source,camera){
   if(!source?.halo?.visible||!source.halo.parent||!Number.isFinite(source.combustionY))return false
   p.set(source.x,source.combustionY,source.z);eye.copy(p).applyMatrix4(camera.matrixWorldInverse)
   const d=-eye.z,fx=Math.abs(camera.projectionMatrix.elements[0]),fy=Math.abs(camera.projectionMatrix.elements[5])
   return d>camera.near&&d<28&&Math.abs(eye.x)*fx<d+2&&Math.abs(eye.y)*fy<d+3
 }
 function place(s,wind){
   s.position.set(s.source.x,s.source.combustionY,s.source.z)
   // Weather exposes a magnitude, not a world direction. The authored
   // x/z drift is stable; its initial lean responds to actual wind.
   const local=typeof wind==='function'?wind(s.source):null
   s.spatial=!!(local&&Number.isFinite(local.windX)&&Number.isFinite(local.windZ))
   s.values.sourceGain=s.source.weatherExposure?.exposed?s.source.weatherGain??1:1
   if(s.spatial){
     s.lift.set(.12*local.windX,1,.12*local.windZ).normalize();return
   }
   const w=Number.isFinite(wind)?Math.max(.25,Math.min(3,wind)):1
   s.lift.set(.10*w,1,.045*w).normalize()
 }
 function emit(s){
   const f=s.source,seed=(Math.imul(Math.round(f.x*1000),73856093)^Math.imul(Math.round(f.z*1000),19349663)^Math.imul(++s.serial,83492791))>>>0
   const exposed=s.spatial&&f.weatherExposure?.exposed
   return world.play(exposed?exposedTorchSmokeRecipe:s.spatial?spatialTorchSmokeRecipe:torchSmokeRecipe,{sockets:{fuel:s.position,lift:s.lift},seed,...(exposed?{values:s.values}:{})})
 }
 function reset(){world.reset();for(const s of slots){s.source=null;s.id=s.previous=0;s.serial=0}active=false}
 function update(dt,camera,wind,enabled=true){
   if(closed)return
   if(!enabled){if(active)reset();return}
   active=true
   camera.updateMatrixWorld()
   for(const s of slots)if(s.source&&!visible(s.source,camera))release(s)
   for(const s of slots)if(!s.source){
     const f=fires.find(f=>!slots.some(a=>a.source===f)&&visible(f,camera))
     if(!f)break
     s.source=f;place(s,wind);s.id=emit(s)
   }
   for(const s of slots)if(s.source){
     place(s,wind)
     if(s.previous&&!world.inspect(s.previous))s.previous=0
     const state=world.inspect(s.id)
     if(!state){s.id=emit(s)}
     else if(state.time>=duration&&!s.previous){s.previous=s.id;s.id=emit(s)}
   }
   world.update(Math.max(0,Math.min(1,dt)),camera.position)
 }
 return {root,update,reset,get exposure(){return slots.filter(s=>s.source?.weatherExposure?.exposed).map(s=>({x:s.source.x,z:s.source.z,gain:s.values.sourceGain,spatial:s.spatial}))},get stats(){return {...world.stats,sources:slots.filter(s=>s.source).length,allocations:world.allocations}},dispose(){if(closed)return;closed=true;world.dispose();root.removeFromParent()}}
}
