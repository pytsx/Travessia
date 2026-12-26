import * as T from 'three'
import {atmosphereDome,volume} from '../engine/src/sky.js'
import {atmosphereVisibilityProfile,withAtmosphereVisibility,registerAtmosphereHorizon} from '../engine/src/atmosphere-visibility.js'
export function probe(){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,2,.05,50)
  scene.fog=new T.FogExp2(0x425265,.02)
  const tex=volume()
  const sky=atmosphereDome(scene,{clouds:tex,pole:0x315b9f,horizon:0x90c5ff,glow:0x99ccff,
    cloudDark:0x182c56,cloudLight:0xffffff,starDir:[-.4,.6,-1]})
  const block=(x,z,size,color,fog=true)=>{const mesh=new T.Mesh(new T.PlaneGeometry(size,size),new T.MeshBasicMaterial({color,fog}));mesh.position.set(x,0,z);scene.add(mesh);return mesh}
  const near=block(-1,-2,.75,0xe42c26),far=block(4,-10,3,0x27e85e),ridge=block(0,-20,4,0xef29f1,false)
  registerAtmosphereHorizon(scene,ridge)
  const renderer=new T.WebGLRenderer({antialias:false})
  renderer.setSize(160,80,false)
  const pixels=new Uint8Array(4),gl=renderer.getContext()
  const read=(x,y)=>{gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixels);return [...pixels.slice(0,3)]}
  function draw(){renderer.render(scene,camera);return {near:read(45,40),far:read(108,40),ridge:read(80,40),sky:read(80,72),error:gl.getError()}}
  const base=draw(),profile=atmosphereVisibilityProfile({distance:3.5,transmittance:.015,color:0x73818a,horizon:1})
  const dense=withAtmosphereVisibility(scene,profile,1,draw)
  const restored=draw()
  const result={base,dense,restored,restoredFog:scene.fog.density,restoredSky:sky.uniforms.transitionMist.value}
  for(const object of [near,far,ridge]){object.geometry.dispose();object.material.dispose()}
  tex.dispose();renderer.dispose()
  return result
}
