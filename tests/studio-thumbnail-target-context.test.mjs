import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {sceneTools} from '../studio/authoring/scene-tools.js'

const configurations=[
 ['canvas',()=>null,0,0],['legacy',()=>new T.WebGLRenderTarget(128,64),0,0,true],
 ['2D',()=>new T.WebGLRenderTarget(128,64),0,0],['2D mip',()=>new T.WebGLRenderTarget(128,64),0,2],
 ['cube face',()=>new T.WebGLCubeRenderTarget(128),4,0],['cube mip',()=>new T.WebGLCubeRenderTarget(128),3,2],
 ['array layer',()=>new T.WebGLArrayRenderTarget(128,64,8),5,0],
]
for(const [name,make,face,mip,legacy] of configurations)for(const fault of [null,'render','read','canvas']){
 test(name+' restores native thumbnail context '+(fault??'success'),()=>{
  const previous=make(),nativeViewport=new T.Vector4(2,3,24,26),nativeScissor=new T.Vector4(3,4,16,18)
  if(previous){previous.viewport.copy(nativeViewport);previous.scissor.copy(nativeScissor);previous.scissorTest=true}
  let current=previous,lastFace=face,lastMip=mip,viewport=nativeViewport.clone(),scissor=nativeScissor.clone(),scissorTest=true
  const binds=[],events=[],sentinel=new Error('thumbnail '+fault)
  let previewTarget,draws=0,reads=0,imageResult
  const canvas={
   getContext:()=>({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(image){imageResult=image.data}}),
   toDataURL(){if(fault==='canvas')throw sentinel;return 'data:image/png;base64,dGVzdA=='}
  }
  const document=globalThis.document
  globalThis.document={createElement(tag){assert.equal(tag,'canvas');return canvas}}
  const gl={getRenderTarget:()=>current,
   ...(legacy?{}:{getActiveCubeFace:()=>lastFace,getActiveMipmapLevel:()=>lastMip}),
   setRenderTarget(t,f=0,m=0){
    binds.push([t,f,m]);current=t;lastFace=f;lastMip=m
    // Three target binding restores its own viewport/scissor; the canvas
    // keeps its separate configured state. No raw per-pass GL overrides.
    viewport=(t?.viewport??nativeViewport).clone();scissor=(t?.scissor??nativeScissor).clone();scissorTest=t?.scissorTest??true
    if(t&&t!==previous&&!previewTarget){previewTarget=t;t.addEventListener('dispose',()=>events.push('target'))}
   },
   render(stage,camera){
    draws++;assert.ok(stage.isScene&&camera.isOrthographicCamera)
    assert.equal(current,previewTarget);assert.equal(current.width,112);assert.equal(current.height,112)
    if(fault==='render')throw sentinel
   },
   readRenderTargetPixels(t,x,y,w,h,bytes){
    reads++;assert.ok(t===previewTarget);assert.deepEqual([x,y,w,h],[0,0,112,112])
    if(fault==='read')throw sentinel
    for(let row=0;row<h;row++)bytes.fill(row,row*w*4,(row+1)*w*4)
   },
  }
  const borrowed=new T.BoxGeometry(),owned=new T.MeshStandardMaterial()
  borrowed.addEventListener('dispose',()=>events.push('borrowed'))
  owned.addEventListener('dispose',()=>events.push('owned'))
  const root=new T.Group();root.add(new T.Mesh(borrowed,owned))
  const scene=new T.Scene(),tool=sceneTools({gl,scene,create:()=>({root,owned:[owned]}),height:()=>0,visuals:new Map()})
  try{
   if(fault)assert.throws(()=>tool.thumbnail('block'),e=>e===sentinel)
   else assert.equal(tool.thumbnail('block'),'data:image/png;base64,dGVzdA==')
   assert.ok(current===previous);assert.equal(lastFace,face);assert.equal(lastMip,mip)
   assert.deepEqual(viewport.toArray(),nativeViewport.toArray());assert.deepEqual(scissor.toArray(),nativeScissor.toArray());assert.equal(scissorTest,true)
   assert.equal(binds.length,2);assert.ok(binds[0][0]===previewTarget);assert.ok(binds[1][0]===previous)
   assert.equal(draws,1);assert.equal(reads,fault==='render'?0:1)
   assert.deepEqual(events,['target','owned']);assert.equal(scene.children.length,0)
   if(!fault||fault==='canvas'){
    assert.equal(canvas.width,112);assert.equal(canvas.height,112)
    for(let row=0;row<112;row++){
      const stride=112*4
      assert.equal(imageResult[row*stride],111-row)
      assert.equal(imageResult[(row+1)*stride-1],111-row)
    }
   }
  }finally{
   globalThis.document=document;previous?.dispose();borrowed.dispose()
  }
 })
}
