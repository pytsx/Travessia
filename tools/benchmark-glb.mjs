/** CPU-only comparison for an identical regular indexed mesh, not a GPU FPS or
 * memory/VRAM benchmark. Uses real Meshopt encoding and the actual Studio loader. */
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { MeshoptEncoder } from 'meshoptimizer/encoder'
import { makeGLB } from '../tests/fixtures/studio-glb.mjs'
import { loadGLB } from '../studio/glb.js'

const side = 128
const positions = new Float32Array(side*side*3)
const indices = new Uint16Array((side-1)**2*6)
for(let z=0;z<side;z++)for(let x=0;x<side;x++){
  const i=(z*side+x)*3
  positions[i]=x;positions[i+1]=0;positions[i+2]=z
}
for(let z=0,k=0;z<side-1;z++)for(let x=0;x<side-1;x++){
  const i=z*side+x
  indices.set([i,i+side,i+1,i+1,i+side,i+side+1],k);k+=6
}
const pos=new Uint8Array(positions.buffer),idx=new Uint8Array(indices.buffer)
const rawBytes=new Uint8Array(pos.length+idx.length)
rawBytes.set(pos);rawBytes.set(idx,pos.length)
const raw={
  asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
  meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}],
  buffers:[{byteLength:rawBytes.length}],
  bufferViews:[{buffer:0,byteLength:pos.length},{buffer:0,byteOffset:pos.length,byteLength:idx.length}],
  accessors:[{bufferView:0,componentType:5126,count:positions.length/3,type:'VEC3',min:[0,0,0],max:[side-1,0,side-1]},
    {bufferView:1,componentType:5123,count:indices.length,type:'SCALAR'}],
}
await MeshoptEncoder.ready
const encodedPos=MeshoptEncoder.encodeGltfBuffer(pos,positions.length/3,12,'ATTRIBUTES')
const encodedIdx=MeshoptEncoder.encodeGltfBuffer(idx,indices.length,2,'TRIANGLES')
const offset=Math.ceil(encodedPos.length/4)*4
const encodedBytes=new Uint8Array(offset+encodedIdx.length)
encodedBytes.set(encodedPos);encodedBytes.set(encodedIdx,offset)
const name='EXT_meshopt_compression',packed=structuredClone(raw)
packed.extensionsUsed=[name];packed.extensionsRequired=[name]
packed.buffers=[{byteLength:encodedBytes.length},{byteLength:rawBytes.length,extensions:{[name]:{fallback:true}}}]
packed.bufferViews=[
  {buffer:1,byteLength:pos.length,byteStride:12,extensions:{[name]:{buffer:0,byteLength:encodedPos.length,byteStride:12,count:positions.length/3,mode:'ATTRIBUTES'}}},
  {buffer:1,byteOffset:pos.length,byteLength:idx.length,extensions:{[name]:{buffer:0,byteOffset:offset,byteLength:encodedIdx.length,byteStride:2,count:indices.length,mode:'TRIANGLES'}}},
]
const assets={raw:makeGLB(raw,rawBytes),meshopt:makeGLB(packed,encodedBytes)}
function verifyAndDispose(root,verify) {
  root.traverse(node=>{
    if(!node.geometry)return
    if(verify){
      assert.deepEqual(node.geometry.getAttribute('position').array,positions)
      const actual=node.geometry.index.array
      // Meshopt may rotate the same oriented triangle cyclically.
      assert.equal(actual.length,indices.length)
      for(let k=0;k<actual.length;k+=3){
        const j=[0,1,2].find(i=>actual[k]===indices[k+i])
        assert.ok(j!==undefined&&actual[k+1]===indices[k+(j+1)%3]&&actual[k+2]===indices[k+(j+2)%3])
      }
    }
    node.geometry.dispose()
    for(const material of [node.material].flat())material?.dispose()
  })
}
for(let i=0;i<4;i++)for(const asset of Object.values(assets))verifyAndDispose(await loadGLB(asset),i===0)
const samples={raw:[],meshopt:[]}
const runs=20
for(let i=0;i<runs;i++)for(const key of i%2?['meshopt','raw']:['raw','meshopt']){
  const start=performance.now(),root=await loadGLB(assets[key])
  samples[key].push(performance.now()-start)
  verifyAndDispose(root,false)
}
const median=xs=>{const sorted=xs.toSorted((a,b)=>a-b);return (sorted[runs/2-1]+sorted[runs/2])/2}
console.log(JSON.stringify({
  vertices:positions.length/3,triangles:indices.length/3,runsPerVariant:runs,warmupsPerVariant:4,
  glbBytes:{raw:assets.raw.byteLength,meshopt:assets.meshopt.byteLength},
  savedPercent:100*(1-assets.meshopt.byteLength/assets.raw.byteLength),
  medianCpuImportMs:{raw:median(samples.raw),meshopt:median(samples.meshopt)},
  scope:'actual Studio validation, decode, geometry validation and normalization; no GPU or cold start',
},null,2))
