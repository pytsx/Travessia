import * as T from 'three'
import {atmosphereDome,volume} from '../engine/src/sky.js'
import {atmosphereVisibilityProfile,withAtmosphereVisibility,registerAtmosphereHorizon,enableLayeredAtmosphere} from '../engine/src/atmosphere-visibility.js'
export function probe(){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,2,.05,50)
  scene.fog=new T.FogExp2(0x425265,.02)
  const tex=volume()
  const sky=atmosphereDome(scene,{clouds:tex,pole:0x315b9f,horizon:0x90c5ff,glow:0x99ccff,
    cloudDark:0x182c56,cloudLight:0xffffff,starDir:[-.4,.6,-1]})
  const block=(x,z,size,color,fog=true)=>{const mesh=new T.Mesh(new T.PlaneGeometry(size,size),new T.MeshBasicMaterial({color,fog}));mesh.position.set(x,0,z);scene.add(mesh);return mesh}
  const near=block(-1,-2,.75,0xe42c26),far=block(4,-10,3,0x27e85e),ridge=block(0,-20,4,0xef29f1,false)
  const left=block(-1.8,-4,.75,0x27e85e),right=block(1.8,-4,.75,0x27e85e)
  left.position.y=right.position.y=1.6
  registerAtmosphereHorizon(scene,ridge)
  enableLayeredAtmosphere(scene)
  const renderer=new T.WebGLRenderer({antialias:false})
  renderer.setSize(160,80,false)
  const pixels=new Uint8Array(4),gl=renderer.getContext()
  const read=(x,y)=>{gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixels);return [...pixels.slice(0,3)]}
  function draw(){renderer.render(scene,camera);return {near:read(45,40),far:read(108,40),ridge:read(80,40),sky:read(80,72),left:read(49,68),right:read(111,68),draws:renderer.info.render.calls,triangles:renderer.info.render.triangles,error:gl.getError()}}
  const base=draw(),profile=atmosphereVisibilityProfile({distance:3.5,transmittance:.015,color:0x73818a,horizon:1})
  const dense=withAtmosphereVisibility(scene,profile,1,draw)
  const neutral=0x989693,layer={near:.8,height:3.8,variation:.29,frequency:.62}
  const newProfile=atmosphereVisibilityProfile({distance:4.5,transmittance:.015,color:neutral,horizon:1,layer})
  const layered=withAtmosphereVisibility(scene,newProfile,1,draw,{heightOrigin:-1.65,time:1})
  const tuned=withAtmosphereVisibility(scene,atmosphereVisibilityProfile({distance:4.5,transmittance:.005,color:neutral,horizon:1,layer:{near:.35,height:2.8,variation:.33,frequency:.62,far:9.5}}),1,draw,{heightOrigin:-1.3,time:1})
  const bridge=withAtmosphereVisibility(scene,atmosphereVisibilityProfile({distance:12,transmittance:.08,color:neutral,horizon:1,layer:{...layer,near:1.1,height:4.8,variation:.24,frequency:.30}}),1,draw,{heightOrigin:-1.65,time:1})
  const restored=draw()
  const result={base,dense,layered,tuned,bridge,restored,restoredFog:scene.fog.density,restoredSky:sky.uniforms.transitionMist.value}
  for(const object of [near,far,ridge,left,right]){object.geometry.dispose();object.material.dispose()}
  tex.dispose();renderer.dispose()
  return result
}
