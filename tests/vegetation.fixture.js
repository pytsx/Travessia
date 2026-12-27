import * as T from 'three'
import {attachVegetationWind,createVegetationWindClock,defineVegetationWind,enableLayeredAtmosphere,configureSceneAtmosphere} from '../engine/src/graphics.js'
export function probe(){
 const width=192,height=144
 const gl=new T.WebGLRenderer({antialias:false});gl.setSize(width,height,false)
 const scene=new T.Scene();scene.background=new T.Color(0)
 configureSceneAtmosphere(scene,{color:0x4c6677,near:3,far:20})
 const camera=new T.PerspectiveCamera(48,width/height,.1,40);camera.position.set(0,.7,3);camera.lookAt(0,.7,0);camera.updateMatrixWorld()
 const reflected=camera.clone();reflected.position.z=-3;reflected.lookAt(0,.7,0);reflected.updateMatrixWorld()
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute([-.1,0,0,.1,0,0,-.27,.8,0,.27,.8,0,-.03,1.4,0,.03,1.4,0],3))
 geo.setAttribute('bend',new T.Float32BufferAttribute([0,0,.5,.5,1,1],1))
 geo.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,0,.55,1,.55,0,1,1,1],2))
 geo.setIndex([0,1,2,2,1,3,2,3,4,4,3,5]);geo.computeVertexNormals()
 const texture=new T.DataTexture(new Uint8Array([22,180,70,255,22,180,70,255,22,180,70,255,22,180,70,0]),2,2,T.RGBAFormat)
 texture.needsUpdate=true
 const material=new T.MeshBasicMaterial({map:texture,alphaTest:.31,side:T.DoubleSide})
 const mesh=new T.Mesh(geo,material);scene.add(mesh)
 const clock=createVegetationWindClock(),profile=defineVegetationWind({amplitude:.18})
 const binding=attachVegetationWind(mesh,profile,clock);const visible=mesh.material
 enableLayeredAtmosphere(scene)
 const target=new T.WebGLRenderTarget(width,height)
 const pixels=new Uint8Array(width*height*4)
 function draw(material=visible,eye=camera,{fog=false}={}){
   mesh.material=material;scene.fog=fog?new T.FogExp2(0,.08):null
   gl.setRenderTarget(target);gl.clear();gl.render(scene,eye)
   gl.readRenderTargetPixels(target,0,0,width,height,pixels)
   const mask=[],sum=[0,0,0];let x=0,n=0
   for(let i=0;i<pixels.length;i+=4){
      if(Math.max(pixels[i],pixels[i+1],pixels[i+2])<=4)continue
      mask.push(i/4);x+=(i/4)%width;n++;sum[0]+=pixels[i];sum[1]+=pixels[i+1];sum[2]+=pixels[i+2]
   }
   return {mask,center:x/n,n,sum,draws:gl.info.render.calls,triangles:gl.info.render.triangles,error:gl.getContext().getError()}
 }
 clock.update(0,1);const first={color:draw(),depth:draw(mesh.customDepthMaterial),reflected:draw(visible,reflected)}
 clock.update(2,1);const second={color:draw(),depth:draw(mesh.customDepthMaterial),reflected:draw(visible,reflected),fog:draw(visible,camera,{fog:true})}
 // Rebase scene coordinates by 8m and camera identically; explicit world
 // offset retains the wind sample rather than changing the wave.
 mesh.position.x=-8;camera.position.x-=8;camera.updateMatrixWorld();clock.update(2,1,8,0)
 const rebased=draw();mesh.position.x=0;camera.position.x+=8;camera.updateMatrixWorld()
 // Native directional shadow map: hide only visible leaf color/depth,
 // keeping its actual customDepthMaterial in the native shadow pass.
 mesh.material=visible;visible.colorWrite=false;visible.depthWrite=false;mesh.castShadow=true
 const floorGeo=new T.PlaneGeometry(5,5),floorMat=new T.MeshLambertMaterial({color:0xffffff}),floor=new T.Mesh(floorGeo,floorMat)
 floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;scene.add(floor)
 const sun=new T.DirectionalLight(0xffffff,2.5);sun.position.set(-2,4,3);sun.castShadow=true
 sun.shadow.mapSize.set(128,128);Object.assign(sun.shadow.camera,{left:-2,right:2,top:2,bottom:-2,near:.1,far:10})
 scene.add(sun,new T.AmbientLight(0xffffff,.15));gl.shadowMap.enabled=true
 const shadowEye=new T.PerspectiveCamera(48,width/height,.1,40);shadowEye.position.set(2,4,4);shadowEye.lookAt(0,0,0);shadowEye.updateMatrixWorld()
 const shadowFrame=()=>{
   gl.setRenderTarget(target);gl.clear();gl.render(scene,shadowEye);gl.readRenderTargetPixels(target,0,0,width,height,pixels)
   return {data:new Uint8Array(pixels),error:gl.getContext().getError()}
 }
 clock.update(0,1);const shadowA=shadowFrame();clock.update(2,1);const shadowB=shadowFrame()
 let shadowChanged=0
 for(let i=0;i<shadowA.data.length;i+=4)if(Math.abs(shadowA.data[i]-shadowB.data[i])+Math.abs(shadowA.data[i+1]-shadowB.data[i+1])+Math.abs(shadowA.data[i+2]-shadowB.data[i+2])>15)shadowChanged++
 scene.remove(floor,sun);floorGeo.dispose();floorMat.dispose();sun.shadow.dispose();gl.shadowMap.enabled=false
 mesh.material=visible;binding.dispose()
 clock.update(0,1);const staticFirst=draw(material)
 clock.update(2,1);const staticSecond=draw(material)
 const compact=r=>({n:r.n,center:r.center,draws:r.draws,triangles:r.triangles,error:r.error,sum:r.sum})
 const delta=(a,b)=>{const x=new Set(a.mask),y=new Set(b.mask);return a.mask.filter(i=>!y.has(i)).length+b.mask.filter(i=>!x.has(i)).length}
 const result={first:compact(first.color),second:compact(second.color),depthFirst:compact(first.depth),depthSecond:compact(second.depth),
    colorMotion:delta(first.color,second.color),depthMotion:delta(first.depth,second.depth),depthAlignment:[delta(first.color,first.depth),delta(second.color,second.depth)],
    reflectionMotion:delta(first.reflected,second.reflected),rebaseDifference:delta(second.color,rebased),staticDifference:delta(staticFirst,staticSecond),
    fog:compact(second.fog),shadowChanged,shadowErrors:[shadowA.error,shadowB.error]}
 material.dispose();geo.dispose();texture.dispose();target.dispose();gl.dispose()
 return result
}
