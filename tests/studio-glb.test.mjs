import assert from 'node:assert/strict'
import test from 'node:test'
import { triangle, document, makeGLB, compressed, texturedCompressed } from './fixtures/studio-glb.mjs'
import { validateGLB, loadGLB, GLB_LIMITS } from '../studio/glb.js'

function modelPositions(root) {
  let values
  root.traverse(n => {if (n.geometry) values = n.geometry.getAttribute('position').array})
  return Array.from(values)
}
test('Studio imports an embedded triangle and preserves the original normalization', async()=>{
  const doc = document();doc.extras={uri:'metadata, not a resource'}
  const root = await loadGLB(makeGLB(doc))
  assert.deepEqual(modelPositions(root),Array.from(triangle))
  assert.equal(root.children[0].scale.x,.5)
  assert.equal(root.children[0].position.x,-.5)
  assert.equal(Math.abs(root.children[0].position.y),0)
})
test('actual Three Meshopt decoder imports encoded EXT and KHR meshes completely offline', async()=>{
  const fetch = globalThis.fetch
  let calls = 0
  globalThis.fetch = async()=>{calls++;throw Error('network not allowed')}
  try {
    for (const name of ['EXT_meshopt_compression','KHR_meshopt_compression']) {
      const {doc,bytes} = await compressed(name)
      assert.deepEqual(modelPositions(await loadGLB(makeGLB(doc,bytes))),Array.from(triangle))
    }
    assert.equal(calls,0)
  } finally {globalThis.fetch = fetch}
})
test('rejects malformed headers, truncated payloads and invalid resource references',()=>{
  const valid=makeGLB(document())
  for (const buffer of [valid.slice(0,16),valid.slice(0,-1),new ArrayBuffer(GLB_LIMITS.fileBytes+1)]) assert.throws(()=>validateGLB(buffer))
  const mutate = change=>{const d=document();change(d);assert.throws(()=>validateGLB(makeGLB(d)))}
  mutate(d=>d.asset.version='1.0')
  mutate(d=>d.buffers[0].byteLength=1000)
  mutate(d=>d.bufferViews[0].byteOffset=4)
  mutate(d=>d.accessors[0].count=GLB_LIMITS.vertices+1)
  mutate(d=>d.accessors[0].bufferView=2)
  mutate(d=>d.meshes[0].primitives[0].attributes.POSITION=3)
  mutate(d=>d.nodes[0].children=[0])
  mutate(d=>{d.nodes=Array.from({length:GLB_LIMITS.depth+2},(_,i)=>i===0?{mesh:0}:{children:[i-1]});d.scenes=[{nodes:[d.nodes.length-1]}]})
  mutate(d=>{d.nodes.push({children:[0]});d.scenes=[{nodes:[0]}]})
  mutate(d=>{d.extensionsUsed=['KHR_draco_mesh_compression'];d.extensionsRequired=d.extensionsUsed})
  mutate(d=>{d.extensionsUsed=['unknown'];d.extensionsRequired=d.extensionsUsed})
  mutate(d=>{d.images=[{bufferView:0,mimeType:'image/png'}]})
})
test('rejects all external, data and relative resource URLs before the loader can fetch',async()=>{
  const fetch=globalThis.fetch
  let calls=0
  globalThis.fetch=async()=>{calls++;throw Error('unexpected request')}
  try{
    for(const uri of ['https://example.invalid/model.bin','/other.png','../../file','data:application/octet-stream;base64,AA==','blob:foreign']){
      const d=document();d.buffers[0].uri=uri
      await assert.rejects(loadGLB(makeGLB(d)),/embutidas/)
      const e=document();e.images=[{uri}]
      await assert.rejects(loadGLB(makeGLB(e)),/embutidas/)
    }
    assert.equal(calls,0)
  }finally{globalThis.fetch=fetch}
})
test('rejects oversized compressed allocations and malformed compressed ranges before decode',async()=>{
  const {doc,bytes}=await compressed('EXT_meshopt_compression')
  const m=doc.bufferViews[0].extensions.EXT_meshopt_compression
  m.count=GLB_LIMITS.vertices+1
  assert.throws(()=>validateGLB(makeGLB(doc,bytes)))
  m.count=3; m.byteOffset=bytes.length
  assert.throws(()=>validateGLB(makeGLB(doc,bytes)))
  m.byteOffset=0;m.mode='unexpected'
  assert.throws(()=>validateGLB(makeGLB(doc,bytes)))
})

test('embedded PNG dimensions and aggregate texture bounds are checked before decode',async()=>{
  const {doc,bytes}=await texturedCompressed()
  assert.equal(validateGLB(makeGLB(doc,bytes)).images.length,1)
  const offset=doc.bufferViews[2].byteOffset
  new DataView(bytes.buffer).setUint32(offset+16,GLB_LIMITS.textureSide+1)
  assert.throws(()=>validateGLB(makeGLB(doc,bytes)))
})
