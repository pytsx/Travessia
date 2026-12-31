// Only mounted by the explicit test build. Sky uniform values mirror the
// existing Veredas lighting; do not add a sky draw or a reflection pass.
import * as T from '@travessia/engine/three'
import {waveTexture,volume} from '@travessia/engine/graphics'
import {surfaceBasinView} from '@travessia/engine/surface-basin-view'
export function basinPresentation(scene,pilot){
 let active=null,draw=null,clouds=null,ripples=null,draws=0
 const color=x=>({value:new T.Color(x)}),scalar=value=>({value})
 const sky={clouds:scalar(null),pole:color(0x99c0d5),horizon:color(0xcdd9bc),glow:color(0xffedc5),
 cloudDark:color(0x7c857e),cloudLight:color(0xd2dccc),starDir:scalar(new T.Vector3(-8,13,-6).normalize()),
 night:scalar(0),drift:scalar(0),overcast:scalar(0),cloudCover:scalar(0),cloudDensityBias:scalar(0),cloudFormationScale:scalar(1)}
 function clear(){draw?.dispose();draw=null;active=null}
 function update(t,w){
  if(pilot.paused||!pilot.charged||!pilot.basin?.hasSurfaceWater){clear();return}
  if(active!==pilot.basin){
   clear();clouds??=volume();ripples??=waveTexture();sky.clouds.value=clouds
   active=pilot.basin;draw=surfaceBasinView(scene,active,{sky,ripples})
   draw.mesh.name='ResearchConservedWater'
   draw.mesh.onAfterRender=()=>draws++
  }
  draw.publish()
  const u=draw.mesh.material.uniforms
  sky.night.value=1-w.day;sky.overcast.value=w.cloud;sky.cloudCover.value=w.cloud;sky.drift.value=t*.001
  u.clock.value=t;u.rain.value=w.rain??0;u.waterLight.value=.42+.58*w.day
 }
 return {update,receipt:()=>({draws,vertices:draw?.mesh.geometry.drawRange.count??0,visible:draw?.mesh.visible??false}),
 dispose(){clear();clouds?.dispose();ripples?.dispose()}}
}
