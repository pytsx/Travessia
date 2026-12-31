import * as T from 'three'
import {surfacePool,surfaceRecipe} from '../../engine/src/pbr-surfaces.js'
import {materialCatalogue} from '../../engine/src/material-catalogue.js'
import {proceduralTerrainRecipe} from '../../engine/src/terrain-procedural.js'
import {detailPixel} from '../../engine/src/pbr-detail.js'
import {woodMicroRelief} from '../../engine/src/surface-ultra-detail.js'
import {describe,spectrum,programStats} from './metrics.js'

const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
const gl=renderer.getContext(),scene=new T.Scene(),camera=new T.PerspectiveCamera(32,1,.02,20)
const radius=1/Math.PI,light=new T.DirectionalLight(0xfff5ea,3.35)
const sky=new T.HemisphereLight(0xe7eeff,0xbba894,1.22)
renderer.setClearColor(0x191b1e)
scene.add(light,sky)
const pool=surfacePool(),pixel=new Uint8Array(4)
const defaults=proceduralTerrainRecipe({seed:234890}).layers
const bark=materialCatalogue['forest-bark'].recipe
const rgb=s=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16))
function fields(r,material){
  const {width:n,data:color}=material.map.image,orm=material.roughnessMap.image.data
  const h=new Float32Array(n*n),dark=rgb(r.color),accent=rgb(r.accent)
  if(r.morphology){
    const range=material.userData.heightRangeM
    if(!range)throw Error('Missing physical height range')
    for(let i=0;i<h.length;i++)h[i]=(orm[i*4+3]/255-.5)*range
  }else{
    // Re-evaluate legacy height: v1 throws it away after normal encoding.
    const a=[],b=[],c=new Uint8Array(color.length),o=new Uint8Array(orm.length)
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const i=y*n+x
      detailPixel(r,(x+.5)/n,(y+.5)/n,a,b,dark,accent,c,o,h,i)
      h[i]*=.044*r.relief*r.detail.meters/r.scale
    }
  }
  return {h,n,orm,color,normal:material.normalMap.image.data}
}
function mapImage(n,fn){
  const c=document.createElement('canvas');c.width=c.height=n
  const ctx=c.getContext('2d'),img=ctx.createImageData(n,n)
  for(let i=0;i<n*n;i++){
    const v=fn(i)
    img.data.set(typeof v==='number'?[v,v,v,255]:[...v,255],4*i)
  }
  ctx.putImageData(img,0,0)
  return c.toDataURL()
}
let active,lease,mesh,info
function setup({family,recipe,size=660,quality=2}){
  lease?.release()
  renderer.setSize(size,size)
  const r=surfaceRecipe(recipe??(family==='bark'?bark:defaults[family]))
  const t=performance.now()
  lease=pool.acquire(r,quality)
  const cold=performance.now()-t,hot=[]
  for(let k=0;k<60;k++){
    const start=performance.now(),again=pool.acquire(r,quality)
    hot.push(performance.now()-start);again.release()
  }
  const f=fields(r,lease.material),{n,h,orm,color,normal}=f
  const channel=c=>Float32Array.from(h,(_,i)=>orm[4*i+c]/255)
  const height=describe(h,-.035,.035)
  info={recipe:r,cold,hot,n,pool:pool.stats,height,roughness:describe(channel(1)),ao:describe(channel(0)),spectrum:spectrum(h,n)}
  active={...f,mean:height.mean}
  return {info,images:{height:mapImage(n,i=>128+3600*(h[i]-height.mean)),rough:mapImage(n,i=>orm[i*4+1]),
    ao:mapImage(n,i=>orm[i*4]),albedo:mapImage(n,i=>color.subarray(i*4,i*4+3)),normal:mapImage(n,i=>normal.subarray(i*4,i*4+3))}}
}
function geometry(plane,displaced){
  const g=plane?new T.PlaneGeometry(2,2,256,256):new T.SphereGeometry(radius,320,160)
  const {position:p,uv,normal}=g.attributes,{n,h,mean}=active
  const r=info.recipe,tile=r.detail.meters/r.scale
  const at=(x,y)=>h[((y%n+n)%n)*n+(x%n+n)%n]
  for(let i=0;i<p.count;i++){
    let u=uv.getX(i),v=uv.getY(i)
    // The sphere spans 2 m along the equator, 1 m pole-to-pole.
    if(!plane&&(v===1||v===0))u=Math.round(u*320)/320
    u*=2;v*=plane?2:1
    uv.setXY(i,u,v)
    if(!displaced)continue
    const x=u/tile*n-.5,y=v/tile*n-.5,a=Math.floor(x),b=Math.floor(y)
    const s=(j)=>at(a,j)*(1-x+a)+at(a+1,j)*(x-a)
    const height=(s(b)*(1-y+b)+s(b+1)*(y-b)-mean)*(plane?1:Math.min(1,12*Math.min(v,1-v)))
    p.setXYZ(i,p.getX(i)+normal.getX(i)*height,p.getY(i)+normal.getY(i)*height,p.getZ(i)+normal.getZ(i)*height)
  }
  // Preserve analytic normals. Normal maps supply slope once.
  return g
}
function draw({shape='sphere',distance=1,lighting='diffuse',mode='full',samples=0}){
  const plane=shape==='plane'
  if(mesh){scene.remove(mesh);mesh.geometry.dispose();mesh.material.dispose()}
  const mat=lease.material.clone()
  if(mode==='color'||mode==='geometry')mat.normalMap=mat.roughnessMap=mat.aoMap=null
  if(mode==='normal'||mode==='geometry'){mat.map=null;mat.color.set(0xa0a0a0);mat.aoMap=mat.roughnessMap=null}
  if(mode==='no-ao')mat.aoMap=null
  if(mode==='albedo')mat.dispose()
  mesh=new T.Mesh(geometry(plane,['geometry','displaced'].includes(mode)),mode==='albedo'?new T.MeshBasicMaterial({map:mat.map}):mat)
  scene.add(mesh)
  light.position.set(...(lighting==='raking'?[-5,1,.65]:[-1.35,2.1,3.4]))
  sky.intensity=lighting==='raking'?.78:1.22
  camera.position.set(0,0,distance+(plane?0:radius))
  const frame=()=>{renderer.render(scene,camera);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)}
  frame()
  const times=[]
  if(samples)for(let i=-6;i<samples;i++){const t=performance.now();frame();if(i>=0)times.push(performance.now()-t)}
  const p=renderer.properties.get(mesh.material).currentProgram.program
  if(gl.getError()!==gl.NO_ERROR||!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error('WebGL')
  return {url:renderer.domElement.toDataURL('image/png'),stats:{...programStats(gl,p),...renderer.info.render,textures:renderer.info.memory.textures,times}}
}
function micro(){
  const {size:n,bytes}=woodMicroRelief()
  return {spectrum:spectrum(Float32Array.from({length:n*n},(_,i)=>bytes[4*i+3]/255),n),
    image:mapImage(n,i=>bytes[4*i+3]),backend:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)}
}
window.stage={setup,draw,micro}
