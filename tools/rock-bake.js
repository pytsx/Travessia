// Offline GLB transfer only. Rasterize the unlit receiver in disjoint UV
// charts. No game renderer, camera shading or collision approximation here.
import * as T from 'three'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {rockFormation} from '@travessia/engine/rock-formation'
import {rockSurfaceSteps} from '@travessia/engine/rock-surface'

function chart(mesh){
 const g=mesh.geometry.toNonIndexed(),pos=g.attributes.position
 const count=pos.count,columns=Math.ceil(Math.sqrt(count/3)),size=columns*16
 const uv=new T.BufferAttribute(new Float32Array(count*2),2)
 const edge=new T.BufferAttribute(new Float32Array(count*3),3)
 const a=new T.Vector3(),b=new T.Vector3()
 for(let k=0;k<count;k+=3){
  const x=k/3%columns*16+2,y=Math.floor(k/3/columns)*16+2
  uv.setXY(k,x/size,y/size)
  uv.setXY(k+1,(x+12)/size,y/size)
  uv.setXY(k+2,x/size,(y+12)/size)
  b.fromBufferAttribute(pos,k+1).sub(a.fromBufferAttribute(pos,k)).normalize()
  for(let i=0;i<3;i++)edge.setXYZ(k+i,b.x,b.y,b.z)
 }
 g.setAttribute('uv',uv);g.setAttribute('edgeU',edge)
 mesh.geometry.dispose();mesh.geometry=g
 return size
}

// Extrude the last valid texel along the chart edge. No cross-chart reads.
function pad(data,n){
 for(let j=0;j<n;j+=16)for(let i=0;i<n;i+=16){
  for(let y=0;y<16;y++)for(let x=0;x<16;x++){
   const at=4*((j+y)*n+i+x)
   if(data[at+3])continue
   let u=Math.max(2,x),v=Math.max(2,y)
   while(u+v>14){if(u>v)u--;else v--}
   const copy=4*((j+v)*n+i+u)
   data.copyWithin(at,copy,copy+4)
  }
 }
}

export async function bake({model,site}){
 const it=rockSurfaceSteps({types:[model.type],quality:2})
 let r;do r=it.next();while(!r.done)
 const palette=r.value,{mesh}=palette.create(rockFormation(model),site)
 const size=chart(mesh),renderer=new T.WebGLRenderer({alpha:true}),scene=new T.Scene(),camera=new T.OrthographicCamera()
 const target=new T.WebGLRenderTarget(size,size,{depthBuffer:false})
 const source=mesh.material,channel={value:0},hook=source.onBeforeCompile
 source.onBeforeCompile=shader=>{
  hook(shader)
  shader.uniforms.channel=channel
  shader.vertexShader='attribute vec3 edgeU; varying vec3 tu;\n'+shader.vertexShader
   .replace('#include <project_vertex>','#include <project_vertex>\ntu=edgeU;gl_Position=vec4(uv*2.-1.,0.,1.);')
  shader.fragmentShader='uniform int channel; varying vec3 tu;\n'+shader.fragmentShader
   .replace('if(meso>0.)','if(false)') // no fixed viewing direction
   .replace('#include <dithering_fragment>',`
    vec3 du=normalize(tu-dot(tu,rockN)*rockN),dv=cross(rockN,du);
    vec3 tn=vec3(dot(normal,du),dot(normal,dv),dot(normal,rockN));
    vec3 packOrm=vec3(mix(stoneAO,1.,.6*bed.x),stoneRough,0.);
    gl_FragColor=vec4(channel==0?sRGBTransferOETF(vec4(diffuseColor.rgb,1.)).rgb:channel==1?.5*tn+.5:packOrm,1.);
   `)
 }
 mesh.frustumCulled=false
 scene.add(mesh)
 camera.position.z=10
 renderer.setRenderTarget(target)
 const maps=[]
 for(let k=0;k<3;k++){
  channel.value=k
  renderer.render(scene,camera)
  const pixels=new Uint8Array(size*size*4)
  renderer.readRenderTargetPixels(target,0,0,size,size,pixels)
  if(!pixels.some((x,i)=>i%4===3&&x>0))throw Error('Empty chart')
  pad(pixels,size)
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=size
  canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer),size,size),0,0)
  const t=new T.CanvasTexture(canvas)
  t.flipY=false
  t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter
  t.colorSpace=k?T.NoColorSpace:T.SRGBColorSpace
  t.needsUpdate=true
  maps.push(t)
 }
 const g=mesh.geometry
 g.deleteAttribute('edgeU');g.deleteAttribute('bedding')
 mesh.material=new T.MeshStandardMaterial({map:maps[0],normalMap:maps[1],aoMap:maps[2],
   metalnessMap:maps[2],roughnessMap:maps[2],metalness:0,roughness:1})
 mesh.name=model.type
 const bytes=await new GLTFExporter().parseAsync(mesh,{binary:true})
 const blob=new Blob([bytes])
 const url=await new Promise((resolve,reject)=>{
  const reader=new FileReader()
  reader.onload=()=>resolve(reader.result)
  reader.onerror=reject;reader.readAsDataURL(blob)
 })
 for(const m of maps)m.dispose()
 target.dispose();source.dispose();mesh.material.dispose()
 g.dispose();renderer.dispose();palette.dispose()
 return url.split(',')[1]
}
