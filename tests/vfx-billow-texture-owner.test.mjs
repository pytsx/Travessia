import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { WebGLTextures } from 'three/src/renderers/webgl/WebGLTextures.js'
import { WebGLProperties } from 'three/src/renderers/webgl/WebGLProperties.js'
import { billowAlphaAtlas,billowBatch } from '../engine/src/vfx-billow.js'
import { torchSmokePresenter } from '../games/divina-comedia/src/torch-smoke.js'

// Native Three texture cache and disposal, with a minimal recording GL port.
// The port counts actual requested R8 storage/texel transfers, not VRAM,
// renderer timings or pixels. Same source + sampler key may share storage.
function texturePort(){
 let current,allocations=0,uploads=0,bytes=0,deletes=0
 const gl={TEXTURE_2D:3553,TEXTURE0:33984,RED:6403,R8:33321,UNSIGNED_BYTE:5121,FLOAT:5126,HALF_FLOAT:5131,UNSIGNED_SHORT:5123,
  RGBA:6408,RED_INTEGER:36244,LINEAR:9729,NEAREST:9728,CLAMP_TO_EDGE:33071,TEXTURE_WRAP_S:10242,TEXTURE_WRAP_T:10243,TEXTURE_MAG_FILTER:10240,TEXTURE_MIN_FILTER:10241,
  NONE:0,BROWSER_DEFAULT_WEBGL:37444,UNPACK_FLIP_Y_WEBGL:37440,UNPACK_PREMULTIPLY_ALPHA_WEBGL:37441,UNPACK_COLORSPACE_CONVERSION_WEBGL:37443,UNPACK_ALIGNMENT:3317,
  createTexture:()=>({parameters:new Map()}),deleteTexture(t){assert.ok(!t.deleted);t.deleted=true;deletes++},
  texParameteri(_target,p,value){current.parameters.set(p,value)}}
 const properties=WebGLProperties(),info={memory:{textures:0},render:{frame:0}}
 const state={
  bindTexture(_target,v){current=v},activeTexture(){},pixelStorei(){},
  texStorage2D(target,levels,format,w,h){assert.equal(target,gl.TEXTURE_2D);assert.equal(levels,1);assert.equal(format,gl.R8);assert.equal(w,256);assert.equal(h,256);assert.ok(!current.data);current.data=new Uint8Array(w*h);allocations++},
  texSubImage2D(target,level,x,y,w,h,format,type,data){assert.equal(target,gl.TEXTURE_2D);assert.equal(level,0);assert.equal(x,0);assert.equal(y,0);assert.equal(w,256);assert.equal(h,256);assert.equal(format,gl.RED);assert.equal(type,gl.UNSIGNED_BYTE);assert.ok(data instanceof Uint8Array);current.data.set(data);uploads++;bytes+=data.byteLength}
 }
 const extensions={has:()=>false,get:()=>null},caps={maxTextures:16,maxTextureSize:4096,maxCubemapSize:4096,getMaxAnisotropy:()=>1},
 utils={convert(value){if(value===T.RedFormat)return gl.RED;if(value===T.UnsignedByteType)return gl.UNSIGNED_BYTE;throw Error('Unexpected atlas format '+value)}}
 const native=new WebGLTextures(gl,extensions,state,properties,caps,utils,info)
 return {draw(texture){
  native.setTexture2D(texture,0)
  const tex=properties.get(texture).__webglTexture
  assert.ok(tex&&!tex.deleted);assert.deepEqual(tex.data,texture.image.data)
  return tex
 },get receipt(){return{allocations,uploads,bytes,deletes,live:info.memory.textures}}}
}
const atlasOf=owner=>owner.root.children.find(m=>m.name==='VFX · Organic smoke').material.uniforms.atlas.value
function smoke(){
 const scene=new T.Scene(),halo=new T.Object3D();scene.add(halo)
 const f={x:0,z:-5,combustionY:1.2,halo},owner=torchSmokePresenter(scene,[f],1),cam=new T.PerspectiveCamera(60,1.6,.05,100)
 cam.position.set(0,1,0);cam.lookAt(0,1,-5);cam.updateMatrixWorld(true)
 for(let i=0;i<60;i++)owner.update(1/60,cam,1)
 const mesh=owner.root.children.find(m=>m.name==='VFX · Organic smoke')
 assert.ok(mesh.visible&&mesh.geometry.instanceCount>0)
 return {owner,mesh,cam}
}
const list=m=>m.geometry.attributes.centerRadius.data.array.slice(0,m.geometry.instanceCount*10)

test('Two native regional smoke owners share one immutable Three source per renderer, without premature release',()=>{
 const one=smoke(),a=atlasOf(one.owner),native=texturePort(),other=texturePort(),raw=native.draw(a),rawOther=other.draw(a),version=a.source.version
 let two,three,newPort
 try{
  two=smoke();const b=atlasOf(two.owner)
  assert.notEqual(b,a);assert.notEqual(two.mesh.material,one.mesh.material);assert.notEqual(two.mesh.geometry,one.mesh.geometry)
  assert.deepEqual(a.image.data,billowAlphaAtlas().data);assert.deepEqual(a.image.data,b.image.data);assert.deepEqual(list(one.mesh),list(two.mesh))
  assert.equal(two.mesh.material.vertexShader,one.mesh.material.vertexShader);assert.equal(two.mesh.material.fragmentShader,one.mesh.material.fragmentShader)
  assert.equal(a.source.version,version)
  const rawB=native.draw(b),rawOtherB=other.draw(b)
  console.log('Regional smoke texture requests',JSON.stringify({native:native.receipt,other:other.receipt,sourceShared:a.source===b.source}))
  assert.equal(a.source,b.source);assert.equal(raw,rawB);assert.equal(rawOther,rawOtherB);assert.notEqual(raw,rawOther)
  assert.deepEqual(native.receipt,{allocations:1,uploads:1,bytes:65536,deletes:0,live:1})
  assert.deepEqual(other.receipt,native.receipt)
  let disposedA=0,disposedB=0;a.addEventListener('dispose',()=>disposedA++);b.addEventListener('dispose',()=>disposedB++)
  one.owner.dispose();one.owner.dispose();assert.equal(disposedA,1);assert.equal(disposedB,0)
  assert.equal(native.receipt.deletes,0);assert.equal(other.receipt.deletes,0)
  two.owner.reset();for(let i=0;i<60;i++)two.owner.update(1/60,two.cam,1)
  assert.equal(native.draw(b),raw);assert.equal(other.draw(b),rawOther)
  // A fresh texture cache/renderer after a context replacement uploads once;
  // the existing live owner is still valid in its previous renderer.
  newPort=texturePort();const replacement=newPort.draw(b);assert.notEqual(replacement,raw);assert.equal(newPort.receipt.uploads,1)
  two.owner.dispose();assert.equal(disposedB,1)
  for(const port of [native,other,newPort])assert.deepEqual(port.receipt,{allocations:1,uploads:1,bytes:65536,deletes:1,live:0})
  // After the last owner retires, reuse CPU Source but allocate fresh storage.
  three=smoke();const c=atlasOf(three.owner);assert.equal(native.draw(c).deleted,undefined);assert.equal(native.receipt.allocations,2);assert.equal(native.receipt.uploads,2)
  assert.equal(native.receipt.live,1);three.owner.dispose();assert.equal(native.receipt.deletes,2);assert.equal(native.receipt.live,0)
 }finally{one.owner.dispose();two?.owner.dispose();three?.owner.dispose()}
})

test('Independent texture handles retain native cache keys when their samplers differ',()=>{
 const p=billowBatch(2),q=billowBatch(2),a=p.mesh.material.uniforms.atlas.value,b=q.mesh.material.uniforms.atlas.value,native=texturePort()
 try{
  assert.notEqual(a,b);assert.equal(a.source,b.source)
  const raw=native.draw(a);assert.equal(native.draw(b),raw)
  b.minFilter=T.NearestFilter;b.needsUpdate=true
  const distinct=native.draw(b);assert.notEqual(distinct,raw)
  assert.equal(native.receipt.live,2);assert.equal(native.receipt.allocations,2)
  assert.equal(a.minFilter,T.LinearFilter);assert.equal(native.draw(a),raw)
  q.dispose();assert.equal(native.receipt.live,1);assert.equal(native.draw(a),raw)
  p.dispose();assert.equal(native.receipt.live,0);assert.equal(native.receipt.deletes,2)
 }finally{p.dispose();q.dispose()}
})