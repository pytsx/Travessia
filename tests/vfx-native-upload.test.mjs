import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { WebGLAttributes } from 'three/src/renderers/webgl/WebGLAttributes.js'
import { workFeedback } from '../games/veredas/src/work-feedback.js'
import { vfxBatches } from '../engine/src/vfx-batches.js'

// Real Three WebGLAttributes owns range interpretation and version checks.
// The narrow GL port records exactly the requested bytes, and models transfer
// to available GPU storage without claiming GPU time or driver bandwidth.
function transfers(){
  let current
  const receipts=[]
  const gl={
    ARRAY_BUFFER:34962,FLOAT:5126,
    createBuffer:()=>({}),
    bindBuffer(_target,buffer){current=buffer},
    bufferData(_target,array){current.array=array.slice();receipts.push({kind:'allocate',bytes:array.byteLength})},
    bufferSubData(_target,offset,array,start=0,count=array.length){
      current.array.set(array.subarray(start,start+count),offset/array.BYTES_PER_ELEMENT)
      receipts.push({kind:'upload',bytes:count*array.BYTES_PER_ELEMENT})
    },
    deleteBuffer(){}
  }
  const native=WebGLAttributes(gl)
  return {draw(mesh){
    receipts.length=0
    for(const attribute of [mesh.instanceMatrix,mesh.geometry.attributes.color]){
      native.update(attribute,gl.ARRAY_BUFFER)
      const gpu=native.get(attribute).buffer.array
      // Every active matrix and RGBA value must be present, exactly.
      assert.deepEqual(gpu.slice(0,mesh.count*attribute.itemSize),attribute.array.slice(0,mesh.count*attribute.itemSize))
    }
    return receipts.slice()
  }}
}
const bytes=rows=>rows.reduce((n,r)=>n+r.bytes,0)
test('Veredas native wood chips submit only active geometry instance bytes after allocation',()=>{
  const scene=new T.Scene(),fx=workFeedback(scene),gpu=transfers()
  const impact={id:'wood-1',tick:1,material:'forest-bark',point:{x:0,y:1,z:0}},eye=new T.Vector3(0,1,2)
  try{
    fx.sample(impact,1,eye)
    const mesh=scene.children.find(o=>o.name==='VFX shardalpha'&&o.visible)
    assert.ok(mesh);assert.equal(mesh.count,15);assert.equal(mesh.instanceMatrix.count,64)
    const allocation=gpu.draw(mesh)
    assert.equal(bytes(allocation),64*80);assert.ok(allocation.every(r=>r.kind==='allocate'))
    for(let tick=2;tick<=12;tick++){
      fx.sample(impact,tick,eye)
      assert.equal(mesh.count,15);assert.equal(fx.stats.accepted,1)
      const update=gpu.draw(mesh)
      assert.equal(update.length,2);assert.ok(update.every(r=>r.kind==='upload'))
      assert.equal(bytes(update),15*80)
    }
    fx.sample(null,60,eye)
    assert.equal(mesh.visible,false);assert.equal(mesh.count,0)
    assert.equal(bytes(gpu.draw(mesh)),0)
    fx.sample({...impact,id:'wood-2',tick:61},61,eye)
    assert.equal(mesh.count,15);assert.equal(bytes(gpu.draw(mesh)),15*80);assert.equal(fx.stats.accepted,2)
  }finally{fx.dispose()}
  assert.equal(scene.children.length,0)
})
test('matrix and tint prefixes survive skipped draws, shrink, zero, growth and reuse for shells and geometry',()=>{
  const scene=new T.Scene(),stats={uploadRanges:0,droppedInstances:0,droppedSegments:0,droppedSpheres:0}
  const batch=vfxBatches(scene,64,16,stats,128,()=>0,32),gpu=transfers()
  const color=new T.Color(0x8844cc),direction=new T.Vector3(0,0,1)
  const shard={op:'shard',blend:'alpha',direction,color,aspect:1},sphere={type:'sphere',blend:'additive',color}
  const emit=(n,seed)=>{
    batch.begin()
    for(let i=0;i<n;i++){
      const p=new T.Vector3(i+seed,seed*.1,-i),size=.2+i*.01,opacity=.5
      batch.submit(shard,p,size,opacity,1,null,{},0,direction,seed)
      batch.submit(sphere,p,size,opacity,1,null,{},0,direction,seed)
    }
    batch.end()
  }
  try{
    emit(4,1)
    const g=scene.children.find(o=>o.name==='VFX shardalpha'),s=scene.children.find(o=>o.name==='VFX 2')
    assert.ok(g&&s);assert.ok(g.isInstancedMesh&&s.isInstancedMesh)
    assert.equal(bytes(gpu.draw(g)),128*80);assert.equal(bytes(gpu.draw(s)),16*80)
    // Let 9 writes remain pending, then shrink to 2 before the next draw.
    emit(9,2);emit(2,3)
    for(const mesh of [g,s]){
      assert.equal(mesh.count,2)
      assert.equal(bytes(gpu.draw(mesh)),9*80)
    }
    emit(1,4)
    for(const mesh of [g,s])assert.equal(bytes(gpu.draw(mesh)),80)
    emit(0,5)
    for(const mesh of [g,s]){assert.equal(mesh.count,0);assert.equal(mesh.visible,false);assert.equal(bytes(gpu.draw(mesh)),0)}
    emit(7,6)
    for(const mesh of [g,s]){assert.equal(mesh.count,7);assert.equal(mesh.visible,true);assert.equal(bytes(gpu.draw(mesh)),7*80)}
    assert.equal(stats.instances,7);assert.equal(stats.spheres,7)
  }finally{batch.dispose()}
  assert.equal(scene.children.length,0)
})
