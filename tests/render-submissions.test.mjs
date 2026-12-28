import test from 'node:test'
import assert from 'node:assert/strict'
import {Mesh,InstancedMesh,BoxGeometry,PlaneGeometry,MeshBasicMaterial,MeshStandardMaterial,Texture,PerspectiveCamera} from 'three'
import {captureNativeDrawSubmissions,mergeDrawSubmissionSummary} from '../engine/src/render-submissions.js'
import {recorder} from '../engine/src/diagnostics.js'

function fakeRenderer(){
 const info={render:{calls:0,triangles:0,points:0,lines:0}}
 const renderer={info,invoked:0,renderBufferDirect(_camera,_scene,geometry,material,object,group){
  assert.equal(this,renderer);renderer.invoked++
  if(object.skip)return
  const n=object.isInstancedMesh?object.count:1
  info.render.calls+=object.batchCalls??1
  info.render.triangles+=n*(group?.count??3)/3
 }}
 return renderer
}
const eye=new PerspectiveCamera(),hands=new PerspectiveCamera(),reflected=new PerspectiveCamera()
const mat=new MeshBasicMaterial(),geo=new BoxGeometry(),regular=new Mesh(geo,mat)
function draw(renderer,camera=eye,object=regular,group=null){
 return renderer.renderBufferDirect(camera,null,object.geometry,object.material,object,group)
}
test('actual native draw receipts distinguish phases, material, instancing and zero-draw calls',()=>{
 const gl=fakeRenderer(),descriptor=Object.getOwnPropertyDescriptor(gl,'renderBufferDirect')
 const material=new MeshStandardMaterial({alphaTest:.4,normalMap:new Texture(),roughnessMap:new Texture()})
 const plane=new PlaneGeometry(1,1),instances=new InstancedMesh(plane,material,5)
 regular.name='sensitive object name';regular.material.name='private material';regular.skip=false
 const {sample,result}=captureNativeDrawSubmissions(gl,eye,scope=>{
  scope('lighting',()=>draw(gl,reflected))
  scope('reflection',()=>draw(gl,reflected,instances,{start:0,count:6}))
  scope('world',()=>{
    draw(gl);draw(gl);regular.skip=true;draw(gl);regular.skip=false
    draw(gl,hands,instances)
  })
  return 42
 })
 assert.equal(result,42);assert.equal(gl.invoked,6);assert.deepEqual(Object.getOwnPropertyDescriptor(gl,'renderBufferDirect'),descriptor)
 assert.equal(sample.status,'complete');assert.equal(sample.methodCalls,6)
 assert.equal(sample.phases.lighting.calls,1);assert.equal(sample.phases.reflection.calls,1)
 assert.equal(sample.phases.reflection.triangles,10);assert.equal(sample.phases.reflection.instanceCopies,5)
 assert.equal(sample.phases.reflection.categories['instances/standard/cutout/mapped-plane'].calls,1)
 assert.equal(sample.phases.world.calls,2);assert.equal(sample.phases.world.uniqueObjects,1);assert.equal(sample.phases.world.repeatTuples,1)
 assert.equal(sample.phases.hands.calls,1);assert.equal(sample.phases.hands.instanceCopies,5)
 assert.ok(!JSON.stringify(sample).includes('sensitive'));assert.ok(!JSON.stringify(sample).includes('private material'))
 assert.equal(Object.values(sample.phases).reduce((a,p)=>a+p.calls,0),gl.info.render.calls)
})
test('nested capture, unsupported hook, render exception and sample limit do not duplicate or replace actual draws',()=>{
 const gl=fakeRenderer(),original=gl.renderBufferDirect
 const {sample}=captureNativeDrawSubmissions(gl,eye,scope=>scope('world',()=>{
  draw(gl)
  const inner=captureNativeDrawSubmissions(gl,eye,innerScope=>innerScope('world',()=>draw(gl)))
  assert.equal(inner.sample,null);draw(gl)
 }))
 assert.equal(gl.invoked,3);assert.equal(sample.nestedSkipped,1);assert.equal(sample.phases.world.calls,2)
 assert.equal(gl.renderBufferDirect,original)
 assert.throws(()=>captureNativeDrawSubmissions(gl,eye,scope=>scope('world',()=>{draw(gl);throw Error('real draw failed')})),/real draw failed/)
 assert.equal(gl.renderBufferDirect,original)
 const limited=captureNativeDrawSubmissions(gl,eye,scope=>scope('world',()=>{draw(gl);draw(gl);draw(gl)}),{limit:2}).sample
 assert.equal(limited.status,'truncated');assert.equal(limited.methodCalls,2);assert.equal(limited.phases.world.calls,2)
 assert.equal(gl.invoked,7);assert.equal(gl.renderBufferDirect,original)
 Object.defineProperty(gl,'renderBufferDirect',{value:original,writable:false,configurable:false})
 const unavailable=captureNativeDrawSubmissions(gl,eye,scope=>scope('world',()=>draw(gl))).sample
 assert.equal(unavailable.status,'unsupported');assert.equal(gl.invoked,8);assert.equal(gl.renderBufferDirect,original)
})
test('draw summary is bounded and includes only fixed category labels and numerical data',()=>{
 const gl=fakeRenderer()
 const a=captureNativeDrawSubmissions(gl,eye,scope=>scope('world',()=>draw(gl))).sample
 const b=structuredClone(a);b.phases.world.categories['private user label']={calls:1000}
 const sum=mergeDrawSubmissionSummary(mergeDrawSubmissionSummary(null,a),b)
 assert.equal(sum.sampledFrames,2);assert.equal(sum.completeFrames,2)
 assert.equal(sum.phases.world.calls,2);assert.equal(sum.phases.world.categories['mesh/basic/opaque/other'].calls,2)
 assert.ok(!JSON.stringify(sum).includes('private user label'))
 assert.equal(Object.keys(sum.phases.world.categories).length,1)
})
test('F9 opt-in draws are sampled at most every two seconds, associated to original render group, default unchanged',()=>{
 let now=0
 const plain=recorder(()=>now,32,{environment:{}})
 plain.begin(0,true,0,{map:0});assert.equal(plain.wantsDrawSubmissions,false)
 assert.equal('drawSubmissions' in plain.report(),false)
 const disabled=recorder(()=>now,32,{environment:{},drawCategories:true})
 assert.equal(disabled.drawCategories,false)
 const monitor=recorder(()=>now,32,{environment:{},detailed:true,drawCategories:true})
 const gl=fakeRenderer()
 const sample=()=>captureNativeDrawSubmissions(gl,eye,scope=>scope('world',()=>draw(gl))).sample
 const frame=(t,map)=>{now=t;monitor.begin(now,true,now,{map,quality:2,post:true})}
 frame(0,2);assert.equal(monitor.wantsDrawSubmissions,true)
 const privatePayload={...sample(),accidentalPrivateField:'never export raw sample'}
 assert.equal(monitor.recordDrawSubmissions(privatePayload),true)
 assert.equal(monitor.recordDrawSubmissions(sample()),false);monitor.end()
 assert.ok(!JSON.stringify(monitor.report()).includes('never export raw sample'))
 frame(16,2);assert.equal(monitor.wantsDrawSubmissions,false);monitor.end()
 frame(1999,1);assert.equal(monitor.wantsDrawSubmissions,false);monitor.end()
 frame(2000,1);assert.equal(monitor.wantsDrawSubmissions,true)
 assert.equal(monitor.recordDrawSubmissions(sample()),true);monitor.end()
 frame(2016,1);monitor.end()
 const report=monitor.report()
 assert.equal(report.version,2);assert.equal(report.revision,4)
 assert.equal(report.drawSubmissions.sampledFrames,2);assert.equal(report.drawSubmissions.phases.world.calls,2)
 assert.equal(report.renderGroups.find(g=>g.context.map===2).drawSubmissions.sampledFrames,1)
 assert.equal(report.renderGroups.find(g=>g.context.map===1).drawSubmissions.sampledFrames,1)
 assert.ok(report.stalls.every(s=>!Object.hasOwn(s,'drawSubmissions')))
 monitor.reset();assert.equal(monitor.report().drawSubmissions.sampledFrames,0)
})
