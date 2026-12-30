import {compileVfx,createVfx} from '@travessia/engine/vfx'
import {fixedStep} from '@travessia/engine'
import stone from '@travessia/engine/vfx/stone-impact' with {type:'json'}

// Native material IDs select art recipes, not physical outcomes. The stone
// recipe is the exact portable Studio catalogue example; these small soil
// and bark variations use the same factory, particle pool and operators.
const soil=(id,seed,color,grit,size)=>compileVfx({
 version:2,id,seed,components:[
  {id:'earth',type:'dust',color,position:[0,.045,0],duration:.13,burst:12,rate:0,limit:12,
   radius:.12,speed:.75,spread:1.25,gravity:-.25,life:.55,size,opacity:.26,
   sizeCurve:[.55,.94,1.26],opacityCurve:[.3,.83,.58,0]},
  {id:'grit',type:'particles',blend:'alpha',color:grit,position:[0,.05,0],duration:.065,
   burst:10,rate:0,limit:10,shape:'disc',radius:.07,speed:1.45,spread:1.28,gravity:-6.7,
   life:.34,size:.025,opacity:.82}
 ]})
const bark=compileVfx({version:2,id:'wood-contact',seed:78129,components:[
 {id:'chips',type:'fragments',blend:'alpha',color:'#a7804b',gradient:['#c5a06a','#997346','#68462b'],
  position:[0,.025,0],duration:.07,burst:15,rate:0,limit:15,shape:'disc',radius:.055,
  speed:2.6,spread:1.3,gravity:-7.8,life:.44,size:.048,aspect:.58,opacity:.94,spin:2.2,
  sizeCurve:[1,.92,.65,.1]},
 {id:'dust',type:'dust',color:'#b79a70',position:[0,.025,0],duration:.11,burst:8,rate:0,limit:8,
  radius:.07,speed:.54,spread:1.15,gravity:-.36,life:.44,size:.10,opacity:.2}
]})
const recipes=Object.freeze({
 'dry-loam':soil('loam-work',23019,'#9e7951','#795a39',.16),
 'river-sand':soil('sand-work',23031,'#d8bc89','#c5a46b',.13),
 'fractured-scree':compileVfx(stone),'forest-bark':bark,
})
const valid=p=>[p?.x,p?.y,p?.z].every(Number.isFinite)

// One bounded visual owner, driven by the game's actual monotonic tick.
// The latest accepted receipt remains idempotent even after expiry. There
// is no force, hit query, inventory access or animation clock here.
export function workFeedback(scene,{seed=0}={}){
 const fx=createVfx(scene,{effects:4,particles:128,segments:256,spheres:4,instances:64,near:14,far:45})
 fx.prepare(Object.values(recipes))
 let lastTick=null,accepted=null,acceptedTick=-1,count=0,receipt=null
 const advance=(ticks,observer)=>{
  if(fx.stats.effects||fx.stats.particles){
   while(ticks>60&&(fx.stats.effects||fx.stats.particles)){fx.update(1,observer);ticks-=60}
   if(fx.stats.effects||fx.stats.particles)fx.update(Math.min(60,ticks)*fixedStep,observer)
  }
 }
 function sample(impact,tick,observer){
  if(!Number.isSafeInteger(tick)||tick<0)throw TypeError('Work VFX tick')
  if(lastTick!==null&&tick<lastTick){fx.reset();accepted=impact?.id??null;acceptedTick=impact?.tick??-1;count=0;receipt=null;lastTick=tick}
  if(lastTick===null)lastTick=tick
  if(impact&&impact.id!==accepted&&recipes[impact.material]&&valid(impact.point)&&
     Number.isSafeInteger(impact.tick)&&impact.tick>acceptedTick&&impact.tick<=tick){
   const at=Math.max(lastTick,impact.tick)
   advance(at-lastTick,observer)
   const id=fx.play(recipes[impact.material],{position:impact.point,event:impact.id,
    seed:(seed^Math.imul(impact.tick,2654435761))>>>0})
   accepted=impact.id;acceptedTick=impact.tick
   if(id){count++;receipt={id:impact.id,tick:impact.tick,material:impact.material,point:{...impact.point}}}
   // New bursts become visible even if render and contact have same tick.
   advance(tick-at,observer)
  }else advance(tick-lastTick,observer)
  lastTick=tick
 }
 return {sample,dispose:()=>fx.dispose(),get stats(){return {...fx.stats,accepted:count,receipt}}}
}
