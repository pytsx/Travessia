// Bounded embedded glTF 2.0 subset for games and Studio. Validate before
// Three decodes any resources. This is an importer safety check, not a claim of
// full Khronos conformance; unsupported codecs require offline conversion.
import * as T from 'three'
import { instance } from './meshes.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

const MiB = 1048576
export const GLB_LIMITS = Object.freeze({
  fileBytes: 12 * MiB, decodedBytes: 64 * MiB, jsonBytes: 2 * MiB,
  vertices: 1000000, nodes: 2048, depth: 128, images: 32,
  textureSide: 4096, texturePixels: 16 * 1024 * 1024,
})
const invalid = () => { throw Error('Arquivo GLB inválido ou acima dos limites de importação.') }
const embedded = () => { throw Error('Use um GLB com as malhas e texturas embutidas.') }
const unsupported = () => { throw Error('Extensão ou formato GLB não suportado. Exporte as malhas e texturas embutidas em glTF 2.0 ou Meshopt.') }
const check = condition => { if (!condition) invalid() }
const integer = (n, min = 0, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && n >= min && n <= max
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x)
const list = (value, max = 4096) => {
  if (value === undefined) return []
  check(Array.isArray(value) && value.length <= max)
  return value
}
const at = (items, index) => { check(integer(index, 0, items.length - 1)); return items[index] }
const range = (offset, length, total) => integer(offset, 0, total) && integer(length, 0, total - offset)
const componentBytes = new Map([[5120,1],[5121,1],[5122,2],[5123,2],[5125,4],[5126,4]])
const dimensions = {SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT2:4,MAT3:9,MAT4:16}
const meshopt = ['EXT_meshopt_compression','KHR_meshopt_compression']
const supported = new Set([...meshopt,
  'KHR_lights_punctual','KHR_mesh_quantization','KHR_texture_transform','EXT_texture_webp',
  'EXT_mesh_gpu_instancing','KHR_materials_unlit','KHR_materials_clearcoat','KHR_materials_dispersion',
  'KHR_materials_ior','KHR_materials_sheen','KHR_materials_specular','KHR_materials_transmission',
  'KHR_materials_iridescence','KHR_materials_anisotropy','KHR_materials_volume','KHR_materials_emissive_strength',
  'EXT_materials_bump',
])

// Bound texture allocations before the browser's image decoder sees bytes.
function imageSize(bytes, mime) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const sig = (off, s) => off + s.length <= bytes.length && [...s].every((c, i) => bytes[off+i] === c.charCodeAt(0))
  if (mime === 'image/png') {
    check(bytes.length >= 24 && v.getUint32(0) === 0x89504e47 && v.getUint32(4) === 0x0d0a1a0a &&
      v.getUint32(8) === 13 && sig(12,'IHDR'))
    return [v.getUint32(16),v.getUint32(20)]
  }
  if (mime === 'image/jpeg') {
    check(bytes.length >= 4 && v.getUint16(0) === 0xffd8)
    let i = 2
    while (i + 3 < bytes.length && bytes[i++] === 0xff) {
      while (bytes[i] === 0xff) i++
      const marker = bytes[i++]
      if (marker === 0xd9 || marker === 0xda) break
      if (marker === 0x01 || marker >= 0xd0 && marker <= 0xd7) continue
      check(i + 2 <= bytes.length)
      const size = v.getUint16(i)
      check(size >= 2 && i + size <= bytes.length)
      if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)) {
        check(size >= 8)
        return [v.getUint16(i+5),v.getUint16(i+3)]
      }
      i += size
    }
    invalid()
  }
  if (mime === 'image/webp') {
    check(bytes.length >= 25 && sig(0,'RIFF') && sig(8,'WEBP') && v.getUint32(4,true)+8 === bytes.length)
    if (sig(12,'VP8X')) {
      check(bytes.length >= 30 && v.getUint32(16,true) === 10 && !(bytes[20] & 2)) // no animated textures
      return [1+bytes[24]+256*bytes[25]+65536*bytes[26],1+bytes[27]+256*bytes[28]+65536*bytes[29]]
    }
    if (sig(12,'VP8L')) {
      check(bytes[20] === 0x2f)
      const n = v.getUint32(21,true)
      return [1+(n&0x3fff),1+((n>>>14)&0x3fff)]
    }
    if (sig(12,'VP8 ')) {
      check(bytes.length >= 30 && bytes[23] === 0x9d && bytes[24] === 1 && bytes[25] === 0x2a)
      return [v.getUint16(26,true)&0x3fff,v.getUint16(28,true)&0x3fff]
    }
    invalid()
  }
  unsupported()
}

// Imported models are normalized to unit maximum dimension, with their base
// at y=0. Collider dimensions use the same units and origin.
function embeddedCollider(doc) {
  const collider = doc.asset.extras?.travessia?.collider
  if (collider === undefined) return
  const dimension = n => Number.isFinite(n) && n > 0 && n <= 4
  check(object(collider) && dimension(collider.height))
  const { shape, height, halfX, halfZ, radius } = collider
  if (shape === 'box') {
    check(dimension(halfX) && dimension(halfZ))
    return { shape, height, halfX, halfZ }
  }
  check(shape === 'cylinder' && dimension(radius))
  return { shape, height, radius }
}

// GLTFLoader copies punctual light values directly into native Three lights.
// Admit their numeric and reference contract before decode, not by limiting
// valid emitters to the unrelated authored scene-light budget.
function validatePunctualLights(doc, nodes) {
  const extension = 'KHR_lights_punctual'
  const definition = doc.extensions?.[extension]
  const gpuFinite = n => Number.isFinite(n) && Number.isFinite(Math.fround(n))
  let lights = []
  if (definition !== undefined) {
    check(object(definition) && Array.isArray(definition.lights))
    lights = definition.lights
    for (const light of lights) {
      check(object(light) && ['point','spot','directional'].includes(light.type))
      if (light.color !== undefined)
        check(Array.isArray(light.color) && light.color.length === 3 &&
          light.color.every(c => gpuFinite(c) && c >= 0 && c <= 1))
      if (light.intensity !== undefined) check(gpuFinite(light.intensity) && light.intensity >= 0)
      // Undefined is the legal unbounded range. A specified cutoff must
      // remain positive and finite when submitted as a GPU float.
      if (light.range !== undefined) check(gpuFinite(light.range) && Math.fround(light.range) > 0)
      if (light.type === 'spot') {
        // Preserve the existing loader's harmless omitted-descriptor default.
        const spot = light.spot === undefined ? {} : light.spot
        check(object(spot))
        const inner = spot.innerConeAngle === undefined ? 0 : spot.innerConeAngle
        const outer = spot.outerConeAngle === undefined ? Math.PI / 4 : spot.outerConeAngle
        check(gpuFinite(inner) && gpuFinite(outer) && inner >= 0 && inner < outer && outer <= Math.PI / 2)
      }
    }
  }
  for (const node of nodes) {
    const ref = node?.extensions?.[extension]
    if (ref !== undefined) { check(object(ref)); at(lights,ref.light) }
  }
}

export function validateGLB(buffer) {
  check(buffer instanceof ArrayBuffer && integer(buffer.byteLength,20,GLB_LIMITS.fileBytes))
  const v = new DataView(buffer)
  check(v.getUint32(0,true) === 0x46546c67 && v.getUint32(4,true) === 2 && v.getUint32(8,true) === buffer.byteLength)
  const jsonSize = v.getUint32(12,true)
  check(integer(jsonSize,4,GLB_LIMITS.jsonBytes) && jsonSize % 4 === 0 &&
    v.getUint32(16,true) === 0x4e4f534a && range(20,jsonSize,v.byteLength))
  let doc
  try { doc = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(buffer,20,jsonSize))) }
  catch { invalid() }
  check(object(doc) && object(doc.asset) && doc.asset.version === '2.0' &&
    (doc.asset.minVersion === undefined || ['2.0','1.0'].includes(doc.asset.minVersion)))
  embeddedCollider(doc)
  let bin = new Uint8Array()
  const pos = 20+jsonSize
  if (pos !== v.byteLength) {
    check(range(pos,8,v.byteLength))
    const size = v.getUint32(pos,true)
    check(size % 4 === 0 && v.getUint32(pos+4,true) === 0x004e4942 && pos+8+size === v.byteLength)
    bin = new Uint8Array(buffer,pos+8,size)
  }

  // Limit the parsed document's depth and size before Three walks it.
  // Arbitrary extras are not resource descriptors; only inspect actual
  // buffer/image URI fields below and guard every later resource request.
  const stack = [{item:doc, depth:0}]
  let visited = 0
  while (stack.length) {
    const {item,depth} = stack.pop()
    check(depth <= GLB_LIMITS.depth && ++visited <= 100000)
    if (!item || typeof item !== 'object') continue
    for (const val of Object.values(item)) stack.push({item:val,depth:depth+1})
  }
  const used = list(doc.extensionsUsed,128), required = list(doc.extensionsRequired,128)
  check(used.every(x=>typeof x === 'string') && required.every(x=>typeof x === 'string' && used.includes(x)))
  if (required.some(x=>!supported.has(x))) unsupported()

  const buffers = list(doc.buffers,32), views = list(doc.bufferViews)
  check(buffers.length > 0 && bin.length > 0)
  for (const [i,b] of buffers.entries()) {
    check(object(b) && integer(b.byteLength,1,GLB_LIMITS.decodedBytes))
    if (Object.hasOwn(b,'uri')) embedded()
    if (i === 0) check(b.byteLength <= bin.length && bin.length-b.byteLength <= 3)
    // A Meshopt-only fallback buffer is virtual, never loaded independently.
    else check(meshopt.some(name=>b.extensions?.[name]?.fallback === true))
  }
  let decoded = 0
  for (const view of views) {
    check(object(view) && integer(view.byteLength,1,GLB_LIMITS.decodedBytes))
    const b = at(buffers,view.buffer)
    check(range(view.byteOffset ?? 0,view.byteLength,b.byteLength))
    if (view.byteStride !== undefined) check(integer(view.byteStride,4,252) && view.byteStride%4 === 0)
    const compression = meshopt.filter(name=>view.extensions?.[name] !== undefined)
    check(compression.length <= 1)
    if (compression.length) {
      const m = view.extensions[compression[0]]
      check(object(m) && m.buffer === 0 && range(m.byteOffset ?? 0,m.byteLength,buffers[0].byteLength) &&
        m.byteLength > 0 && integer(m.count,1,GLB_LIMITS.vertices) && integer(m.byteStride,1,256) &&
        m.count*m.byteStride === view.byteLength && (!view.byteStride || view.byteStride === m.byteStride))
      check(['ATTRIBUTES','TRIANGLES','INDICES'].includes(m.mode) && ['NONE','OCTAHEDRAL','QUATERNION','EXPONENTIAL','COLOR'].includes(m.filter ?? 'NONE'))
      if (m.mode === 'ATTRIBUTES') {
        check(m.byteStride%4 === 0)
        if (['OCTAHEDRAL','COLOR'].includes(m.filter)) check([4,8].includes(m.byteStride))
        if (m.filter === 'QUATERNION') check(m.byteStride === 8)
      }
      else check([2,4].includes(m.byteStride) && (m.filter ?? 'NONE') === 'NONE' &&
        (m.mode !== 'TRIANGLES' || m.count%3 === 0))
    } else check(view.buffer === 0)
    decoded += view.byteLength
    check(decoded <= GLB_LIMITS.decodedBytes)
  }
  const accessors = list(doc.accessors)
  let accessorBytes = 0
  for (const a of accessors) {
    check(object(a) && componentBytes.has(a.componentType) && Object.hasOwn(dimensions,a.type) &&
      integer(a.count,1,GLB_LIMITS.vertices))
    const size = componentBytes.get(a.componentType)
    // Matrix columns are individually aligned to four bytes.
    const cols = a.type.startsWith('MAT') ? Number(a.type[3]) : 0
    const element = cols ? cols*Math.ceil(cols*size/4)*4 : dimensions[a.type]*size
    const offset = a.byteOffset ?? 0
    check(integer(offset) && offset%size === 0)
    if (a.bufferView !== undefined) {
      const view = at(views,a.bufferView), stride = view.byteStride ?? element
      check(stride >= element && stride%size === 0 && (offset+(view.byteOffset??0))%size === 0 &&
        range(offset,(a.count-1)*stride+element,view.byteLength))
    } else check(offset === 0)
    for (const bounds of [a.min,a.max]) if (bounds !== undefined)
      check(Array.isArray(bounds) && bounds.length === dimensions[a.type] && bounds.every(Number.isFinite))
    if (a.min && a.max) check(a.min.every((min,i)=>min <= a.max[i]))
    if (a.sparse !== undefined) {
      const s = a.sparse
      check(object(s) && integer(s.count,1,a.count) && object(s.indices) && object(s.values) &&
        [5121,5123,5125].includes(s.indices.componentType))
      const indices = at(views,s.indices.bufferView), values = at(views,s.values.bufferView)
      const width = componentBytes.get(s.indices.componentType)
      check(range(s.indices.byteOffset ?? 0,s.count*width,indices.byteLength) &&
        range(s.values.byteOffset ?? 0,s.count*element,values.byteLength))
    }
    accessorBytes += a.count*element
    check(accessorBytes <= GLB_LIMITS.decodedBytes)
  }
  const meshes = list(doc.meshes,1024), materials = list(doc.materials,1024)
  let vertices = 0, primitives = 0
  const meshCounts = []
  for (const mesh of meshes) {
    let count = 0
    check(object(mesh))
    const entries = list(mesh.primitives,128)
    check(entries.length > 0)
    for (const p of entries) {
      check(object(p) && object(p.attributes) && integer(p.mode ?? 4,0,6) && ++primitives <= 2048)
      const position = at(accessors,p.attributes.POSITION)
      check(position.type === 'VEC3')
      for (const i of Object.values(p.attributes)) check(at(accessors,i).count === position.count)
      if (p.indices !== undefined) {
        const indices = at(accessors,p.indices)
        check(indices.type === 'SCALAR' && [5121,5123,5125].includes(indices.componentType))
      }
      if (p.material !== undefined) at(materials,p.material)
      for (const target of list(p.targets,32)) {
        check(object(target))
        for (const i of Object.values(target)) check(at(accessors,i).count === position.count)
      }
      vertices += position.count
      count += position.count
      check(vertices <= GLB_LIMITS.vertices)
    }
    meshCounts.push(count)
  }

  const nodes = list(doc.nodes,GLB_LIMITS.nodes), scenes = list(doc.scenes,64)
  validatePunctualLights(doc,nodes)
  const skins = list(doc.skins,128)
  for (const skin of skins) {
    const joints = list(skin.joints,256)
    check(joints.length && new Set(joints).size === joints.length)
    for (const joint of joints) at(nodes,joint)
    if (skin.skeleton !== undefined) at(nodes,skin.skeleton)
    if (skin.inverseBindMatrices !== undefined) {
      const bind = at(accessors,skin.inverseBindMatrices)
      check(bind.type === 'MAT4' && bind.componentType === 5126 && bind.count >= joints.length)
    }
  }
  for (const animation of list(doc.animations,128)) {
    const samplers = list(animation.samplers,1024)
    for (const channel of list(animation.channels,1024)) {
      const sampler = at(samplers,channel.sampler)
      const input = at(accessors,sampler.input), output = at(accessors,sampler.output)
      const path = channel.target?.path
      at(nodes,channel.target?.node)
      check(input.type === 'SCALAR' && input.componentType === 5126 &&
        ['LINEAR','STEP','CUBICSPLINE'].includes(sampler.interpolation ?? 'LINEAR') &&
        ['translation','rotation','scale','weights'].includes(path))
      const keys = input.count * (sampler.interpolation === 'CUBICSPLINE' ? 3 : 1)
      check(path === 'weights' ? output.type === 'SCALAR' && output.count % keys === 0 :
        output.count === keys && output.type === (path === 'rotation' ? 'VEC4' : 'VEC3'))
    }
  }
  const parents = new Set()
  let sceneVertices = 0
  for (const n of nodes) {
    let instanceCount = 1
    check(object(n))
    if (n.skin !== undefined) at(skins,n.skin)
    if (n.mesh !== undefined) at(meshes,n.mesh)
    for (const child of list(n.children,GLB_LIMITS.nodes)) {
      at(nodes,child)
      check(!parents.has(child)); parents.add(child)
    }
    for (const [key,len] of [['matrix',16],['rotation',4],['scale',3],['translation',3]])
      if (n[key] !== undefined) check(Array.isArray(n[key]) && n[key].length === len && n[key].every(Number.isFinite))
    const instancing = n.extensions?.EXT_mesh_gpu_instancing
    if (instancing !== undefined) {
      check(object(instancing) && object(instancing.attributes) && n.mesh !== undefined)
      const counts = Object.values(instancing.attributes).map(i=>at(accessors,i).count)
      check(counts.length > 0 && counts.every(x=>x === counts[0]) && counts[0] <= 4096)
      instanceCount = counts[0]
    }
    if (n.mesh !== undefined) sceneVertices += meshCounts[n.mesh]*instanceCount
    check(sceneVertices <= GLB_LIMITS.vertices)
  }
  // Walk from actual roots, so input order cannot hide abusive depth. Every
  // parentless tree is traversed, and a disconnected cycle cannot be missed.
  const seen = new Set()
  function visit(i,depth) {
    check(depth <= GLB_LIMITS.depth && !seen.has(i))
    seen.add(i)
    for (const child of list(nodes[i].children,GLB_LIMITS.nodes)) visit(child,depth+1)
  }
  for (const i of nodes.keys()) if (!parents.has(i)) visit(i,0)
  check(seen.size === nodes.length)
  check(scenes.length > 0)
  at(scenes,doc.scene ?? 0)
  for (const scene of scenes) {
    check(object(scene))
    const roots = list(scene.nodes,GLB_LIMITS.nodes)
    check(new Set(roots).size === roots.length)
    for (const i of roots) { at(nodes,i); check(!parents.has(i)) }
  }
  let pixels = 0
  const images = list(doc.images,GLB_LIMITS.images)
  for (const image of images) {
    check(object(image))
    if (Object.hasOwn(image,'uri')) embedded()
    const view = at(views,image.bufferView)
    check(view.buffer === 0 && !meshopt.some(name=>view.extensions?.[name]))
    const offset = view.byteOffset ?? 0
    const [width,height] = imageSize(bin.subarray(offset,offset+view.byteLength),image.mimeType)
    check(integer(width,1,GLB_LIMITS.textureSide) && integer(height,1,GLB_LIMITS.textureSide))
    pixels += width*height
    check(pixels <= GLB_LIMITS.texturePixels)
  }
  const samplers = list(doc.samplers,128)
  for (const texture of list(doc.textures,128)) {
    check(object(texture))
    if (texture.sampler !== undefined) at(samplers,texture.sampler)
    const source = texture.extensions?.EXT_texture_webp?.source ?? texture.source
    at(images,source)
    if (texture.source !== undefined) at(images,texture.source)
  }
  return doc
}

// Stable imported material slots are decoded from the validated glTF
// primitive indices, never runtime UUIDs, names or author-controlled extras.
// This metadata is private and additive: imported donor resources are not
// changed, and existing callers still use the exact same instance geometry.
const donorSurfaceSlots=new WeakMap(),instanceSurfaceSlots=new WeakMap()
const emptySurfaceSlots=Object.freeze([])
function surfaceSlotReason(node,primitive,animated,geometryCache){
  if(animated)return 'animated'
  if(!node.isMesh||![4,5,6].includes(primitive.mode??4))return 'non-triangle'
  if(node.isSkinnedMesh)return 'skinned'
  if(node.isInstancedMesh)return 'instanced'
  if(node.morphTargetInfluences?.length||Object.keys(node.geometry.morphAttributes??{}).length)return 'morph'
  if(Array.isArray(node.material)||!node.material?.isMeshStandardMaterial||node.material.isMeshPhysicalMaterial)return 'material'
  const geometry=node.geometry
  if(!geometryCache.has(geometry)){
    const position=geometry.getAttribute('position'),uv=geometry.getAttribute('uv'),normal=geometry.getAttribute('normal')
    let validUV=!!uv&&uv.itemSize===2&&uv.count===position.count
    for(let i=0;validUV&&i<uv.count;i++)validUV=Number.isFinite(uv.getX(i))&&Number.isFinite(uv.getY(i))
    let validNormal=!!normal&&normal.itemSize===3&&normal.count===position.count
    for(let i=0;validNormal&&i<normal.count;i++){
      const x=normal.getX(i),y=normal.getY(i),z=normal.getZ(i)
      validNormal=Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z)&&x*x+y*y+z*z>1e-12
    }
    geometryCache.set(geometry,!validUV?'uv0':!validNormal?'normal':null)
  }
  return geometryCache.get(geometry)
}
function decodedPrimitiveRef(node,doc,associations){
  const ref=associations?.get(node)
  if(integer(ref?.meshes,0,(doc.meshes?.length??0)-1)&&integer(ref?.primitives,0,doc.meshes[ref.meshes].primitives.length-1))return ref
  // The native instancing extension constructs replacement meshes and may
  // omit their primitive association. It preserves primitive order under its
  // decoded mesh group; describe that slot only to mark it unsupported.
  if(!node.isInstancedMesh)return null
  const own=doc.nodes?.[ref?.nodes]?.mesh
  if(integer(own,0,doc.meshes.length-1)&&doc.meshes[own].primitives.length===1)return {meshes:own,primitives:0}
  const parent=node.parent,group=associations?.get(parent)
  const mesh=group?.meshes??doc.nodes?.[group?.nodes]?.mesh
  if(integer(mesh,0,doc.meshes.length-1)&&parent.children.length===doc.meshes[mesh].primitives.length&&
    parent.children.every(child=>child.isInstancedMesh))return {meshes:mesh,primitives:parent.children.indexOf(node)}
  return null
}
function describeSurfaceSlots(root,doc,associations,animated){
  const byMesh=new Map(),groups=new Map(),geometryCache=new WeakMap()
  root.traverse(node=>{
    if(!node.geometry)return
    const ref=decodedPrimitiveRef(node,doc,associations)
    // If a decoder loses a primitive association, do not infer a supported
    // slot. A known donor material is explicitly blocked as a whole, since
    // an instance may not apply a shared material only to some of its uses.
    const knownMaterial=associations?.get(node.material)?.materials
    if(!ref&&!integer(knownMaterial,0,(doc.materials?.length??0)-1))return
    const primitive=ref?doc.meshes[ref.meshes].primitives[ref.primitives]:null
    const material=primitive?primitive.material:knownMaterial
    const id=material===undefined?'primitive:'+ref.meshes+':'+ref.primitives:'material:'+material
    const importedName=material===undefined?undefined:doc.materials[material]?.name
    const name=typeof importedName==='string'&&importedName.trim()?importedName.trim().slice(0,80):material===undefined?'Material padrão':'Material '+(material+1)
    const reason=primitive?surfaceSlotReason(node,primitive,animated,geometryCache):'unmapped'
    let group=groups.get(id)
    if(!group){group={id,label:String(name),eligible:true,reasons:new Set(),meshCount:0};groups.set(id,group)}
    group.meshCount++
    if(reason){group.eligible=false;group.reasons.add(reason)}
    byMesh.set(node,id)
  })
  const slots=Object.freeze([...groups.values()].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).map(g=>Object.freeze({
    id:g.id,label:g.label,eligible:g.eligible,meshCount:g.meshCount,reasons:Object.freeze([...g.reasons].sort())
  })))
  donorSurfaceSlots.set(root,{slots,byMesh})
}
// Plain descriptions (no donor materials/geometry or mutable slot maps).
export function modelSurfaceSlots(model){return donorSurfaceSlots.get(model)?.slots??instanceSurfaceSlots.get(model)?.slots??emptySurfaceSlots}
// Resolve a ray-hit mesh only within the owning, decoded instance.
export function modelSurfaceSlotAt(instance,mesh){
  const data=instanceSurfaceSlots.get(instance),id=data?.byMesh.get(mesh)
  return id===undefined?undefined:data.slots.find(slot=>slot.id===id)
}
// Only eligible instance-local meshes can be returned to a material owner.
// The caller may assign a leased material to these meshes, never the donor.
export function modelSurfaceSlotMeshes(instance,id){
  const data=instanceSurfaceSlots.get(instance),slot=data?.slots.find(s=>s.id===id)
  if(!slot?.eligible)throw RangeError('Superfície importada indisponível para material procedural.')
  return data.meshes.get(id)
}
function pairSurfaceSlots(source,model,root,hasLod){
  const donor=donorSurfaceSlots.get(source)
  if(!donor)return
  const byMesh=new Map(),meshes=new Map()
  function pair(a,b){
    if(!b||a.children.length!==b.children.length)return false
    const id=donor.byMesh.get(a)
    if(id!==undefined){
      if(a.geometry!==b.geometry||!(Array.isArray(a.material)?Array.isArray(b.material)&&a.material.length===b.material.length&&a.material.every((m,i)=>m===b.material[i]):a.material===b.material))return false
      byMesh.set(b,id)
      const targets=meshes.get(id)??[];targets.push(b);meshes.set(id,targets)
    }
    return a.children.every((child,i)=>pair(child,b.children[i]))
  }
  const paired=pair(source,model)
  const slots=Object.freeze(donor.slots.map(slot=>hasLod||!paired?Object.freeze({...slot,eligible:false,
    reasons:Object.freeze([...new Set([...slot.reasons,hasLod?'lod':'instance-mismatch'])].sort())}):slot))
  if(!paired){byMesh.clear();meshes.clear()}
  for(const [id,targets] of meshes)meshes.set(id,Object.freeze(targets))
  instanceSurfaceSlots.set(root,{slots,byMesh,meshes})
}

export async function loadGLB(buffer) {
  const doc = validateGLB(buffer)
  const manager = new T.LoadingManager()
  // Fail closed even if an unsupported URI-bearing extension is introduced
  // later in the loader. Only object URLs constructed from embedded images.
  manager.setURLModifier(url => {
    if (!url.startsWith('blob:')) embedded()
    return url
  })
  let scene, animations, parser, resourceFailed = false
  manager.onError = () => { resourceFailed = true }
  try {
    ({ scene, animations, parser } = await new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer,''))
  } catch {
    invalid()
  }
  try {
    check(!resourceFailed)
    let rendered = 0
    scene.traverse(node => {
      const geometry = node.geometry
      if (!geometry) return
      const position = geometry.getAttribute('position')
      check(position && integer(position.count,1,GLB_LIMITS.vertices))
      rendered += position.count * (node.isInstancedMesh ? node.count : 1)
      check(rendered <= GLB_LIMITS.vertices)
      for (let i=0;i<position.count;i++) check(Number.isFinite(position.getX(i)) &&
        Number.isFinite(position.getY(i)) && Number.isFinite(position.getZ(i)))
      if (geometry.index) for (let i=0;i<geometry.index.count;i++) check(integer(geometry.index.getX(i),0,position.count-1))
      // Use decoded positions rather than trusting declared accessor bounds.
      geometry.computeBoundingBox()
    })
    check(rendered > 0)
    const box = new T.Box3().setFromObject(scene)
    const size = box.getSize(new T.Vector3())
    const max = Math.max(size.x,size.y,size.z)
    if (!(max > 0 && Number.isFinite(max))) throw Error('O GLB não tem uma malha visível.')
    const center = box.getCenter(new T.Vector3())
    check([center.x,center.y,center.z,box.min.y].every(Number.isFinite))
    const root = new T.Group()
    scene.scale.setScalar(1/max)
    scene.position.set(-center.x/max,-box.min.y/max,-center.z/max)
    root.add(scene)
    for (const clip of animations) {
      check(clip.validate() && Number.isFinite(clip.duration))
      for (const track of clip.tracks) check(track.values.every(Number.isFinite) && track.times.every(Number.isFinite))
    }
    root.animations = animations
    root.userData.collider = embeddedCollider(doc)
    describeSurfaceSlots(root,doc,parser?.associations,animations.length>0)
    return root
  } catch (error) {
    // Failed imports must not retain uploaded buffers or GPU resources.
    const released = new Set()
    const dispose = resource => { if (resource?.dispose && !released.has(resource)) { released.add(resource); resource.dispose() } }
    scene.traverse(node => {
      dispose(node.geometry)
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        if (!material) continue
        for (const item of Object.values(material)) if (item?.isTexture) dispose(item)
        dispose(material)
      }
    })
    throw error
  }
}

// Single embedded buffer, including image bufferViews. Convert to the same
// bounded binary path before invoking the decoder.
export function embeddedGLTF(buffer) {
  check(buffer instanceof ArrayBuffer && buffer.byteLength <= GLB_LIMITS.fileBytes)
  const doc = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer))
  check(doc.buffers?.length === 1)
  const source = doc.buffers[0]
  const match = /^data:application\/(?:octet-stream|gltf-buffer);base64,([a-zA-Z0-9+/]+=*)$/.exec(source.uri)
  if (!match) embedded()
  const binary = Uint8Array.from(atob(match[1]), c => c.charCodeAt(0))
  check(binary.length === source.byteLength)
  delete source.uri
  const json = new TextEncoder().encode(JSON.stringify(doc))
  const pad = n => Math.ceil(n / 4) * 4
  const result = new ArrayBuffer(28 + pad(json.length) + pad(binary.length))
  const view = new DataView(result)
  const bytes = new Uint8Array(result)
  view.setUint32(0, 0x46546c67, true)
  view.setUint32(4, 2, true)
  view.setUint32(8, bytes.length, true)
  view.setUint32(12, pad(json.length), true)
  view.setUint32(16, 0x4e4f534a, true)
  const chunk = 20 + pad(json.length)
  bytes.fill(32, 20, chunk)
  bytes.set(json, 20)
  view.setUint32(chunk, pad(binary.length), true)
  view.setUint32(chunk + 4, 0x004e4942, true)
  bytes.set(binary, chunk + 8)
  return result
}

const loaded = new WeakMap()
export function loadModel(buffer) {
  check(buffer instanceof ArrayBuffer && buffer.byteLength >= 4 && buffer.byteLength <= GLB_LIMITS.fileBytes)
  if (!loaded.has(buffer)) {
    const binary = new DataView(buffer).getUint32(0, true) === 0x46546c67 ? buffer : embeddedGLTF(buffer)
    loaded.set(buffer, loadGLB(binary).catch(error => {
      loaded.delete(buffer)
      throw error
    }))
  }
  return loaded.get(buffer)
}

// Instances share decoded geometry/materials/textures. Only cloned skeletons
// and their mixer are instance-owned, including private LOD skeletons.
// The scene owner detaches the instance before retiring its presentation.
export function instantiateModel(source, { animation = 0, levels = [] } = {}) {
  const skeletons = new Set()
  let model,root,mixer,closed=false
  function ownedClone(donor){
    const copy=clone(donor)
    copy.traverse(node=>{if(node.isSkinnedMesh&&node.skeleton)skeletons.add(node.skeleton)})
    return copy
  }
  function dispose(){
    if(closed)return
    closed=true
    const errors=[]
    const retire=fn=>{try{fn()}catch(error){errors.push(error)}}
    if(mixer){
      retire(()=>mixer.stopAllAction())
      retire(()=>mixer.uncacheRoot(model))
    }
    for(const skeleton of skeletons)retire(()=>skeleton.dispose())
    skeletons.clear()
    if(errors.length===1)throw errors[0]
    if(errors.length)throw new AggregateError(errors,'Model instance release failed')
  }
  try{
    // Validate every LOD distance before creating a private rig.
    for(const {distance} of levels)check(Number.isFinite(distance)&&distance>0)
    model=root=ownedClone(source)
    if(levels.length){
      root=new T.LOD()
      root.addLevel(model,0)
      for(const {distance,model:detail} of levels)root.addLevel(ownedClone(detail),distance)
    }
    pairSurfaceSlots(source,model,root,levels.length>0)
    const clip=source.animations[animation]
    mixer=clip&&new T.AnimationMixer(model)
    if(clip)mixer.clipAction(clip).play()
    return {root,animate:mixer?time=>{if(!closed)mixer.setTime(time)}:undefined,
      ownsInstance:!!mixer||skeletons.size>0,dispose}
  }catch(error){
    try{dispose()}catch(cleanup){throw new AggregateError([error,cleanup],'Model instance preparation failed')}
    throw error
  }
}

// Transfer local rotation deltas between corresponding bones in bind pose.
// The target retains its own lengths and bind translations.
export function retargetAction(clip, source, target, mapping) {
  const tracks = []
  for (const track of clip.tracks) {
    if (!track.name.endsWith('.quaternion')) continue
    const name = track.name.slice(0, -11)
    const to = mapping[name]
    if (!to) continue
    check(source[name]?.isBone && target[to]?.isBone && track.getValueSize() === 4)
    const next = track.clone()
    next.name = to + '.quaternion'
    const basis = target[to].quaternion.clone().multiply(source[name].quaternion.clone().invert())
    const value = new T.Quaternion()
    for (let i = 0; i < next.values.length; i += 4) {
      value.fromArray(next.values, i).premultiply(basis).normalize().toArray(next.values, i)
    }
    tracks.push(next)
  }
  check(tracks.length > 0)
  return new T.AnimationClip(clip.name, clip.duration, tracks)
}

// The application supplies already bundled bytes or authored Three templates.
// Only plain, static meshes are eligible for the shared instancing pass.
export async function placePrefabs(world, assets, sources) {
  const root = new T.Group(), fixed = new T.Group()
  root.add(fixed)
  const colliders = [], animations = [], templates = new Map(), instances=[]
  let closed=false
  function dispose(){
    if(closed)return
    closed=true
    const errors=[]
    for(const placed of instances)try{placed.dispose()}catch(error){errors.push(error)}
    instances.length=animations.length=0
    if(errors.length===1)throw errors[0]
    if(errors.length)throw new AggregateError(errors,'Prefab instance release failed')
  }
  try{
  for (const item of [...world.structures, ...world.vegetation]) {
    const { asset, x, y, z, yaw = 0, scale = 1 } = item
    const descriptor = assets[asset]
    if (!templates.has(asset)) {
      const source = sources[descriptor.uri ?? asset]
      const model = source instanceof ArrayBuffer ? await loadModel(source) : source
      if (!model?.isObject3D) throw new Error('Missing prefab: ' + asset)
      let batch = !model.animations.length
      model.traverse(node => {
        if (node.isLOD || node.isSkinnedMesh || node.isInstancedMesh || node.morphTargetInfluences ||
            Array.isArray(node.material) || !node.visible) batch = false
      })
      templates.set(asset, { model, batch })
    }
    const { model, batch } = templates.get(asset)
    const placed = instantiateModel(model, { animation: descriptor.animation ?? 0 })
    if(placed.ownsInstance)instances.push(placed)
    const transform = new T.Group()
    transform.position.set(x, y, z)
    transform.rotation.y = yaw
    transform.scale.setScalar(scale)
    transform.add(placed.root)
    if (batch) fixed.add(transform)
    else root.add(transform)
    if (placed.animate) animations.push(placed.animate)
    const collider = descriptor.collider ?? model.userData.collider
    if (collider) {
      const shape = collider.shape === 'box'
        ? { halfX: collider.halfX * scale, halfZ: collider.halfZ * scale, yaw }
        : { r: collider.radius * scale }
      colliders.push({ id: colliders.length + 1, x, z, bottom: y, top: y + collider.height * scale, ...shape })
    }
  }
  instance(fixed)
  return { root, colliders, animate(time) { for (const animate of animations) animate(time) },dispose }
  }catch(error){
    try{dispose()}catch(cleanup){throw new AggregateError([error,cleanup],'Prefab preparation failed')}
    throw error
  }
}
