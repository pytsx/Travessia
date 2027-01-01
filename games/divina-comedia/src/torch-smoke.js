// Ordinary authored torch presentation. Uses the existing generic factory
// for continuous organic smoke; never changes fire geometry/light/heat.
import {compileVfx,createVfx} from '@travessia/engine/vfx'
import {Group,Vector3} from '@travessia/engine/three'
// Explicit OFF is test-only, for same-world comparison. Ordinary builds always use smoke.
export const torchSmokeRequested=(search,test=typeof __TEST__!=='undefined'&&__TEST__)=>!test||new URLSearchParams(search??globalThis.location?.search).get('torchSmoke')!=='0'
const smokeRecipe={
 version:2,id:'torch-billowing-smoke',seed:35021,channels:{emission:{min:0,max:1,default:1}},components:[{
   id:'billows',type:'billow',socket:'fuel',normal:'lift',
   // The visible fuel edge is 0.20 m around the authored grate.
   // Preserve the existing upper plume, but do not hide early smoke in the bright center.
   duration:30,rate:9,limit:30,burst:0,life:2.65,shape:'ring',radius:.20,
   blend:'alpha',color:'#696864',size:.65,sizeCurve:[.23,.35,.59,.94,1.17],opacity:.34,
   opacityCurve:[.48,.65,.82,.70,.30,0],spread:.30,speed:1.18,
   wind:[.13,.08,.035],turbulence:.105,bind:[{field:'rate',input:'emission',curve:[0,1]}],
 }]
}
export const torchSmokeRecipe=compileVfx(smokeRecipe)
// Spatial wind sets the birth lift direction; no conflicting fixed horizontal
// acceleration can bend it against that direction. Vertical buoyancy persists.
export const spatialTorchSmokeRecipe=compileVfx({...smokeRecipe,id:'torch-billowing-smoke-regional',components:smokeRecipe.components.map(c=>({...c,wind:[0,.08,0]}))})
// Same emitter, life, trajectory, pool and cap. Only newly born billow
// rate reads the bounded sourceGain from the actual exposed flame.
export const exposedTorchSmokeRecipe=compileVfx({...smokeRecipe,id:'torch-billowing-smoke-exposed',
 channels:{...smokeRecipe.channels,sourceGain:{min:.8,max:1,default:1}},components:smokeRecipe.components.map(c=>({...c,wind:[0,.08,0],bind:[{field:'rate',input:'sourceGain',curve:[.8,1]},...c.bind]}))})
const duration=30,life=smokeRecipe.components[0].life
const effect=()=>({id:0,recipe:null,drain:0,values:{sourceGain:1,emission:1}})
const slot=()=>({source:null,position:new Vector3(),lift:new Vector3(0,1,0),current:effect(),previous:effect(),serial:0,gain:1})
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
 function clear(e){if(e.id)world.stop(e.id);e.id=0;e.recipe=null;e.drain=0;e.values.sourceGain=e.values.emission=1}
 function release(s){clear(s.current);clear(s.previous);s.source=null;s.serial=0}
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
   s.gain=s.source.weatherExposure?.exposed?s.source.weatherGain??1:1
   if(s.spatial){
     s.lift.set(.12*local.windX,1,.12*local.windZ).normalize();return
   }
   const w=Number.isFinite(wind)?Math.max(.25,Math.min(3,wind)):1
   s.lift.set(.10*w,1,.045*w).normalize()
 }
 function desired(s){return s.spatial?(s.source.weatherExposure?.exposed?exposedTorchSmokeRecipe:spatialTorchSmokeRecipe):torchSmokeRecipe}
 function resume(e,s){e.values.emission=1;e.values.sourceGain=s.gain;e.drain=0}
 function retire(e){if(e.values.emission!==0){e.values.emission=0;e.drain=0}}
 function emit(s,e,recipe){
   const f=s.source,seed=(Math.imul(Math.round(f.x*1000),73856093)^Math.imul(Math.round(f.z*1000),19349663)^Math.imul(++s.serial,83492791))>>>0
   resume(e,s);e.recipe=recipe
   e.id=world.play(recipe,{sockets:{fuel:s.position,lift:s.lift},seed,values:e.values})
 }
 function inspect(e){return e.id?world.inspect(e.id):null}
 function swap(s){[s.current,s.previous]=[s.previous,s.current]}
 function settle(s){
   const recipe=desired(s),prior=inspect(s.previous)
   // Retired births are gated to zero but old billows keep their original
   // trajectory/lifetime. Reuse the slot only once those particles expire.
   if(s.previous.id&&(!prior||s.previous.drain>=life))clear(s.previous)
   const current=inspect(s.current)
   if(!current){clear(s.current);emit(s,s.current,recipe);return}
   if(s.current.recipe===recipe&&current.time<duration){resume(s.current,s);return}
   const other=inspect(s.previous)
   retire(s.current)
   // A quickly returning authority can resume the corresponding still-live
   // emitter instead of allocating a third graph or erasing its particles.
   if(s.previous.recipe===recipe&&other&&other.time<duration){swap(s);resume(s.current,s);return}
   if(!s.previous.id){swap(s);emit(s,s.current,recipe)}
   // Both slots occupied by retiring effects: wait for the old billows to
   // expire. Do not emit under a stale weather model or exceed the pool.
 }
 function reset(){world.reset();for(const s of slots)release(s);active=false}
 function update(dt,camera,wind,enabled=true){
   if(closed)return
   if(!enabled){if(active)reset();return}
   active=true
   camera.updateMatrixWorld()
   for(const s of slots)if(s.source&&!visible(s.source,camera))release(s)
   for(const s of slots)if(!s.source){
     const f=fires.find(f=>!slots.some(a=>a.source===f)&&visible(f,camera))
     if(!f)break
     s.source=f;place(s,wind);emit(s,s.current,desired(s))
   }
   for(const s of slots)if(s.source){
     place(s,wind)
     settle(s)
   }
   const elapsed=Math.max(0,Math.min(1,dt))
   world.update(elapsed,camera.position)
   for(const s of slots)if(s.source){
     if(s.current.id&&s.current.values.emission===0)s.current.drain+=elapsed
     if(s.previous.id&&s.previous.values.emission===0)s.previous.drain+=elapsed
   }
 }
 return {root,update,reset,get exposure(){return slots.filter(s=>s.source?.weatherExposure?.exposed).map(s=>({x:s.source.x,z:s.source.z,gain:s.current.recipe===exposedTorchSmokeRecipe?s.current.values.sourceGain:1,spatial:s.spatial,emitting:s.current.recipe===desired(s)&&s.current.values.emission===1}))},get stats(){return {...world.stats,sources:slots.filter(s=>s.source).length,allocations:world.allocations}},dispose(){if(closed)return;closed=true;world.dispose();root.removeFromParent()}}
}
