import { createAreaMarkerLayer, projectedAreaMarker } from '@travessia/engine/graphics'
import { compileVfx, createVfx } from '@travessia/engine/vfx'
import { fixedStep } from '@travessia/engine'

const spine=[[0,0,0],[.42,2,.16],[-.28,4.2,.33],[.8,6.4,-.35],[.15,8.7,0],[-.55,11.6,.5]]
const branch=[spine[2],[-1.4,5.7,.65],[-1.95,7.1,.1]]
const segments=(points,size,color)=>points.slice(0,-1).map((position,i)=>{
  const direction=points[i+1].map((n,j)=>n-position[j])
  return {type:'beam',position,direction,length:Math.hypot(...direction),size,color,duration:.18,fadeOut:.11}
})
// Existing engine primitives; same world anchor as the contact. No renderer
// or gameplay event generation in this presentation module.
const strike=compileVfx({version:1,seed:867,components:[
  ...segments(spine,.047,'#effcff'),...segments(branch,.023,'#9acbff'),
  {type:'core',size:.42,color:'#e4f7ff',duration:.18,fadeOut:.12},
  {type:'wave',size:2.1,width:.09,color:'#b9e8ff',duration:.34,fadeOut:.31},
  {type:'sparks',color:'#c9e9ff',burst:18,duration:.12,life:.35,speed:3.2,gravity:-5,size:.032},
]})
export function createStormVisuals(scene){
  const pool=createVfx(scene,{particles:32,effects:2,segments:256,spheres:4,near:30,far:115})
  const markers=createAreaMarkerLayer(scene)
  let lastTick=null,lastImpact=null
  function update(g,camera){
    const frame=g.connection?null:g.stormPresentation
    if(!frame){markers.clear();if(lastTick!==null)pool.reset();lastTick=null;lastImpact=null;return}
    const {tick,warning,impact}=frame
    const reset=lastTick===null||tick<lastTick
    if(reset){pool.reset();lastTick=tick;lastImpact=null}
    const elapsed=Math.min(1,Math.max(0,(tick-lastTick)*fixedStep))
    pool.update(elapsed,camera?.position)
    lastTick=tick
    markers.sync(warning?[warning]:[],{
      create:w=>projectedAreaMarker(g.field,{x:w.point.x,z:w.point.z,radius:w.radius,color:0xffc75b}),
      progress:w=>Math.max(0,Math.min(1,(tick-w.tick)/(w.impactTick-w.tick))),
    })
    if(impact&&impact!==lastImpact){
      lastImpact=impact
      const age=(tick-impact.tick)*fixedStep
      if(age<.45){
        pool.play(strike,{position:impact.point,seed:impact.event})
        pool.update(age,camera?.position)
      }
    }
  }
  return {scene,update,get warningCount(){return markers.size},stats:pool.stats,
    dispose(){markers.clear();pool.dispose()}}
}
