import { MeshoptEncoder } from 'meshoptimizer/encoder'

export const triangle = new Float32Array([0,0,0, 2,0,0, 0,2,0])
const positions = new Uint8Array(triangle.buffer)
export function makeGLB(doc,binary=positions) {
  const raw = new TextEncoder().encode(JSON.stringify(doc))
  const jsonSize = Math.ceil(raw.length/4)*4, binSize = Math.ceil(binary.length/4)*4
  const buffer = new ArrayBuffer(20+jsonSize+8+binSize), v = new DataView(buffer), bytes = new Uint8Array(buffer)
  v.setUint32(0,0x46546c67,true); v.setUint32(4,2,true); v.setUint32(8,v.byteLength,true)
  v.setUint32(12,jsonSize,true); v.setUint32(16,0x4e4f534a,true)
  bytes.fill(0x20,20,20+jsonSize); bytes.set(raw,20)
  v.setUint32(20+jsonSize,binSize,true); v.setUint32(24+jsonSize,0x004e4942,true)
  bytes.set(binary,28+jsonSize)
  return buffer
}
export const document = () => ({
  asset:{version:'2.0'},
  buffers:[{byteLength:positions.length}],
  bufferViews:[{buffer:0,byteLength:positions.length}],
  accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[2,2,0]}],
  meshes:[{primitives:[{attributes:{POSITION:0}}]}],
  nodes:[{mesh:0}],scenes:[{nodes:[0]}],scene:0,
})
export async function compressed(name) {
  await MeshoptEncoder.ready
  const bytes = MeshoptEncoder.encodeGltfBuffer(positions,3,12,'ATTRIBUTES')
  const doc = document()
  doc.extensionsUsed=[name];doc.extensionsRequired=[name]
  doc.buffers=[{byteLength:bytes.length},{byteLength:positions.length,extensions:{[name]:{fallback:true}}}]
  doc.bufferViews=[{buffer:1,byteLength:positions.length,byteStride:12,extensions:{[name]:{
    buffer:0,byteOffset:0,byteLength:bytes.length,byteStride:12,count:3,mode:'ATTRIBUTES',filter:'NONE',
  }}}]
  return {doc,bytes}
}

// One actual embedded PNG (1×1 RGBA), texture coordinates and Meshopt mesh.
// Buffer 0 contains compressed geometry and image bytes; buffer 1 is the
// virtual fallback specified by EXT_meshopt_compression.
export async function texturedCompressed() {
  const {doc,bytes}=await compressed('EXT_meshopt_compression')
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP436DwHwAGwAKfEDfU4gAAAABJRU5ErkJggg==','base64')
  const uv=new Uint8Array(new Float32Array([0,0,1,0,0,1]).buffer)
  const uvOffset=Math.ceil(bytes.length/4)*4
  const imageOffset=uvOffset+uv.length
  const combined=new Uint8Array(imageOffset+png.length)
  combined.set(bytes);combined.set(uv,uvOffset);combined.set(png,imageOffset)
  doc.buffers[0].byteLength=combined.length
  doc.bufferViews.push({buffer:0,byteOffset:uvOffset,byteLength:uv.length},{buffer:0,byteOffset:imageOffset,byteLength:png.length})
  doc.accessors.push({bufferView:1,componentType:5126,count:3,type:'VEC2'})
  doc.images=[{bufferView:2,mimeType:'image/png'}];doc.textures=[{source:0}]
  doc.materials=[{pbrMetallicRoughness:{baseColorTexture:{index:0}}}]
  Object.assign(doc.meshes[0].primitives[0],{attributes:{POSITION:0,TEXCOORD_0:1},material:0})
  return {doc,bytes:combined}
}
