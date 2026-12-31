// Only mounted by explicit water research builds. All resident finite
// domains share existing sky/ripple uniforms; no added sky/reflection pass.
import * as T from '@travessia/engine/three'
import {waveTexture,volume} from '@travessia/engine/graphics'
import {surfaceBasinView} from '@travessia/engine/surface-basin-view'
export function basinPresentation(scene,pilot){
 const active=new Map()
 let clouds=null,ripples=null,draws=0
 const color=x=>({value:new T.Color(x)}),scalar=value=>({value})
 const sky={clouds:scalar(null),pole:color(0x99c0d5),horizon:color(0xcdd9bc),glow:color(0xffedc5),
 cloudDark:color(0x7c857e),cloudLight:color(0xd2dccc),starDir:scalar(new T.Vector3(-8,13,-6).normalize()),
 night:scalar(0),drift:scalar(0),overcast:scalar(0),cloudCover:scalar(0),cloudDensityBias:scalar(0),cloudFormationScale:scalar(1)}
 function clear(id){active.get(id)?.draw.dispose();active.delete(id)}
 function update(t,w){
  const desired=pilot.renderBasins?.()??(!pilot.paused&&pilot.charged&&pilot.basin?.hasSurfaceWater?[{id:'legacy',basin:pilot.basin}]:[])
  const ids=new Set(desired.map(e=>e.id))
  for(const id of active.keys())if(!ids.has(id))clear(id)
  sky.night.value=1-w.day;sky.overcast.value=w.cloud;sky.cloudCover.value=w.cloud;sky.drift.value=t*.001
  for(const {id,basin} of desired){
   if(active.get(id)?.basin!==basin){
    clear(id);clouds??=volume();ripples??=waveTexture();sky.clouds.value=clouds
    const draw=surfaceBasinView(scene,basin,{sky,ripples})
    draw.mesh.name='ResearchConservedWater'
    draw.mesh.onAfterRender=()=>draws++
    active.set(id,{basin,draw})
   }
   const {draw}=active.get(id);draw.publish()
   const u=draw.mesh.material.uniforms
   u.clock.value=t;u.rain.value=w.rain??0;u.waterLight.value=.42+.58*w.day
  }
 }
 return {update,receipt:()=>({draws,vertices:[...active.values()].reduce((n,e)=>n+e.draw.mesh.geometry.drawRange.count,0),visible:[...active.values()].some(e=>e.draw.mesh.visible),...(pilot.network?{domains:[...active.keys()]}:{})}),
 dispose(){for(const id of active.keys())clear(id);clouds?.dispose();ripples?.dispose()}}
}
