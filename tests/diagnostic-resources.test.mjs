import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {estimateTextureStorage,estimateRenderTargetStorage,rendererResourceEstimate} from '../engine/src/diagnostic-resources.js'

test('known 2D texture/mip and render target nominal byte arithmetic',()=>{
 const a=new T.Texture({width:8,height:4})
 assert.equal(estimateTextureStorage(a),(32+8+2+1)*4)
 a.generateMipmaps=false;assert.equal(estimateTextureStorage(a),128)
 a.internalFormat='UNKNOWN';assert.equal(estimateTextureStorage(a),null)
 const target=new T.WebGLRenderTarget(10,20,{format:T.RGFormat,type:T.HalfFloatType,depthBuffer:true,samples:2})
 const e=estimateRenderTargetStorage(target)
 assert.equal(e.colorBytes,800);assert.equal(e.depthNominalBytes,800);assert.equal(e.separateMultisampleNominalBytes,3200)
 a.dispose();target.dispose()
})

test('renderer scene inventory deduplicates shared geometry/textures, counts instance buffers, and declares truncation',()=>{
 const scene=new T.Scene(),g=new T.BufferGeometry(),positions=new Float32Array(9),tex=new T.Texture({width:4,height:4})
 tex.generateMipmaps=false;g.setAttribute('position',new T.BufferAttribute(positions,3));g.setIndex([0,1,2])
 const mat=new T.MeshBasicMaterial({map:tex})
 const a=new T.InstancedMesh(g,mat,2),b=new T.Mesh(g,mat);scene.add(a,b)
 const target=new T.WebGLRenderTarget(8,8,{type:T.HalfFloatType})
 const renderer={info:{memory:{geometries:1,textures:3},programs:[{},{}]}}
 const result=rendererResourceEstimate(renderer,scene,{post:{world:target}})
 assert.deepEqual(result.rendererCounts,{geometries:1,textures:3,programs:2})
 assert.equal(result.sceneSample.geometries,1);assert.equal(result.sceneSample.textures,1)
 assert.equal(result.sceneSample.geometryAttributeBytes,positions.byteLength+g.index.array.byteLength+a.instanceMatrix.array.byteLength)
 assert.equal(result.sceneSample.knownTextureBytes,64);assert.equal(result.knownPostColorBytes,512)
 assert.equal(result.sceneSample.truncated,false);assert.equal(rendererResourceEstimate(renderer,scene,{maxNodes:1}).sceneSample.truncated,true)
 assert.match(result.notes,/Not GPU VRAM/)
 target.dispose();g.dispose();mat.dispose();tex.dispose()
})
