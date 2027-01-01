import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {WebGLLights} from 'three/src/renderers/webgl/WebGLLights.js'
import {validateGLB,loadGLB,instantiateModel} from '../engine/src/assets.js'
import {document,makeGLB} from './fixtures/studio-glb.mjs'

const extension='KHR_lights_punctual'
function fixture(light,count=1){
 const doc=document()
 doc.extensionsUsed=[extension];doc.extensionsRequired=[extension]
 doc.extensions={[extension]:{lights:[light]}}
 for(let i=0;i<count;i++){
  doc.nodes.push({name:'lamp-'+i,translation:[i,1.5,0],extensions:{[extension]:{light:0}}})
  doc.scenes[0].nodes.push(i+1)
 }
 return doc
}
function replaceNumber(buffer,from,to){
 assert.equal(from.length,to.length)
 const v=new DataView(buffer),bytes=new Uint8Array(buffer,20,v.getUint32(12,true))
 const json=new TextDecoder().decode(bytes),offset=json.indexOf(from)
 assert.ok(offset>=0)
 bytes.set(new TextEncoder().encode(to),offset)
 return buffer
}
function nativeLights(root){
 const scene=new T.Scene();scene.add(root);scene.updateMatrixWorld(true)
 const lights=[];scene.traverseVisible(o=>{if(o.isLight)lights.push(o)})
 const native=new WebGLLights({has:()=>false});native.setup(lights)
 const {point,spot,directional}=native.state
 return {scene,lights,uniforms:[...point,...spot,...directional]}
}
test('malformed punctual declarations and references fail before even calling the native GLTF decoder',async()=>{
 const cases=[
  ...[
   {type:'point',color:[1,.5]},
   {type:'point',color:[1,1,1,1]},
   {type:'point',color:[1,-.5,1]},
   {type:'point',color:[1,1,2]},
   {type:'point',color:[1,null,1]},
   {type:'point',intensity:-2},
   {type:'point',intensity:1e39},
   {type:'point',intensity:null},
   {type:'point',range:-4},
   {type:'point',range:0},
   {type:'point',range:1e-100},
   {type:'point',range:1e39},
   {type:'point',range:null},
   {type:'spot',spot:{innerConeAngle:0,outerConeAngle:0}},
   {type:'spot',spot:{innerConeAngle:1,outerConeAngle:.2}},
   {type:'spot',spot:{innerConeAngle:.5,outerConeAngle:.5}},
   {type:'spot',spot:{outerConeAngle:2}},
   {type:'spot',spot:{innerConeAngle:-.2}},
   {type:'spot',spot:{outerConeAngle:null}},
   {type:'spot',spot:null},
   {type:'unsupported'},
   null,
  ].map(light=>makeGLB(fixture(light))),
  ...[-1,1,.2,null].map(index=>{const doc=fixture({type:'point'});doc.nodes[1].extensions[extension].light=index;return makeGLB(doc)}),
  ...[undefined,null].map(definition=>{const doc=fixture({type:'point'});doc.extensions[extension]=definition;return makeGLB(doc)}),
  (()=>{const doc=fixture({type:'point'});doc.nodes[1].extensions[extension]={};return makeGLB(doc)})(),
  replaceNumber(makeGLB(fixture({type:'point',intensity:10000})),'10000','1e400'),
 ]
 const parse=GLTFLoader.prototype.parseAsync;let decoderCalls=0
 GLTFLoader.prototype.parseAsync=function(...args){decoderCalls++;return parse.apply(this,args)}
 try{
  for(const [i,bytes] of cases.entries()){
   assert.throws(()=>validateGLB(bytes),/GLB inválido/,'validator case '+i)
   await assert.rejects(loadGLB(bytes),/GLB inválido/,'decode case '+i)
  }
  assert.equal(decoderCalls,0)
 }finally{GLTFLoader.prototype.parseAsync=parse}
})
test('valid omitted/default/infinite, zero-intensity and bounded point/spot/directional lights preserve native output and five independent instances',async()=>{
 const cases=[
  [{type:'point',color:[.4,.6,1],intensity:8,range:4},[3.2,4.8,8],4],
  [{type:'point'},[1,1,1],0],
  [{type:'point',intensity:0,color:[0,0,0]},[0,0,0],0],
  [{type:'spot',spot:{}},[1,1,1],0,Math.PI/4,0],
  [{type:'spot',spot:{innerConeAngle:0,outerConeAngle:Math.PI/2},range:2},[1,1,1],2,Math.PI/2,0],
  [{type:'spot',spot:{innerConeAngle:.2,outerConeAngle:.4}},[1,1,1],0,.4,.2],
  [{type:'spot'},[1,1,1],0,Math.PI/4,0], // safe historical loader default
  [{type:'directional',intensity:3},[3,3,3]],
  [{type:'directional'},[1,1,1]],
 ]
 for(const [recipe,rgb,range,outer,inner] of cases){
  const bytes=makeGLB(fixture(recipe,5))
  const donor=await loadGLB(bytes),instance=instantiateModel(donor),second=instantiateModel(donor)
  try{
   const A=nativeLights(instance.root),B=nativeLights(second.root)
   assert.equal(A.lights.length,5);assert.equal(B.lights.length,5)
   assert.equal(new Set([...A.lights,...B.lights].map(l=>l.id)).size,10)
   for(const native of [A,B]){
    assert.equal(native.uniforms.length,5)
    for(const [i,u] of native.uniforms.entries()){
     assert.deepEqual(u.color.toArray(),rgb)
     if(range!==undefined)assert.equal(u.distance,range)
     if(outer!==undefined){assert.ok(Math.abs(u.coneCos-Math.cos(outer))<1e-12);assert.ok(Math.abs(u.penumbraCos-Math.cos(inner))<1e-12)}
     assert.deepEqual(native.lights[i].getWorldPosition(new T.Vector3()).toArray(),[(i-1)/2,.75,0])
    }
   }
  }finally{instance.root.removeFromParent();second.root.removeFromParent();instance.dispose();second.dispose()}
 }
 const unlit=instantiateModel(await loadGLB(makeGLB(document())))
 try{assert.equal(nativeLights(unlit.root).lights.length,0)}finally{unlit.root.removeFromParent();unlit.dispose()}
})
