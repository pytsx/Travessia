import * as T from 'three'
import { reflectionsFor } from './reflection-budget.js'

// This is a bounded inventory of known resources, not driver VRAM or system
// memory. No GL calls, uploads, image reads, shader compilation or disposal.
const channels=new Map([[T.RedFormat,1],[T.RGFormat,2],[T.RGBAFormat,4],[T.RGBFormat,3],[T.DepthFormat,1],[T.DepthStencilFormat,1]].filter(([k])=>typeof k==='number'))
const componentBytes=new Map([[T.UnsignedByteType,1],[T.ByteType,1],[T.ShortType,2],[T.UnsignedShortType,2],[T.HalfFloatType,2],[T.IntType,4],[T.UnsignedIntType,4],[T.FloatType,4]])
const packedBytes=new Map([[T.UnsignedShort4444Type,2],[T.UnsignedShort5551Type,2],[T.UnsignedInt248Type,4],[T.UnsignedInt5999Type,4],[T.UnsignedInt101111Type,4]].filter(([k])=>typeof k==='number'))
const mapKeys=['map','alphaMap','aoMap','bumpMap','normalMap','displacementMap','emissiveMap','envMap','lightMap','metalnessMap','roughnessMap','specularMap','specularColorMap','specularIntensityMap','clearcoatMap','clearcoatNormalMap','clearcoatRoughnessMap','transmissionMap','thicknessMap','sheenColorMap','sheenRoughnessMap','iridescenceMap','iridescenceThicknessMap','anisotropyMap','gradientMap']
const mipFilters=new Set([T.NearestMipmapNearestFilter,T.NearestMipmapLinearFilter,T.LinearMipmapNearestFilter,T.LinearMipmapLinearFilter])
function size(value){return Number.isInteger(value)&&value>0&&value<=65536?value:null}
function dimensions(image){
  const width=size(image?.width??image?.naturalWidth),height=size(image?.height??image?.naturalHeight)
  return width&&height?[width,height,size(image?.depth)??1]:null
}
function texelBytes(texture){
  // Explicit custom internal formats are not assumed to match format/type.
  if(texture.internalFormat!=null)return null
  return packedBytes.get(texture.type)??(channels.get(texture.format)&&componentBytes.get(texture.type)?channels.get(texture.format)*componentBytes.get(texture.type):null)
}
function mipTexels(w,h,d=1,levels=false,shrinkDepth=false){
  let count=w*h*d
  if(levels)while(w>1||h>1||shrinkDepth&&d>1){
    w=Math.max(1,Math.floor(w/2));h=Math.max(1,Math.floor(h/2));if(shrinkDepth)d=Math.max(1,Math.floor(d/2));count+=w*h*d
  }
  return count
}
export function estimateTextureStorage(texture){
  if(!texture?.isTexture)return null
  if(texture.isCompressedTexture){
    if(!texture.mipmaps?.length||texture.mipmaps.length>32)return null
    let bytes=0
    for(const mip of texture.mipmaps){if(!Number.isFinite(mip?.data?.byteLength))return null;bytes+=mip.data.byteLength}
    return bytes
  }
  const bpp=texelBytes(texture)
  if(!bpp||texture.isVideoTexture)return null
  const auto=texture.generateMipmaps===true&&mipFilters.has(texture.minFilter)
  if(texture.isCubeTexture){
    if(!Array.isArray(texture.image)||texture.image.length!==6||texture.mipmaps?.length)return null
    let bytes=0
    for(const face of texture.image){const d=dimensions(face);if(!d)return null;bytes+=mipTexels(...d,auto)*bpp}
    return bytes
  }
  if(texture.mipmaps?.length){
    if(texture.mipmaps.length>32)return null
    let bytes=0
    for(const mip of texture.mipmaps){const d=dimensions(mip);if(!d)return null;bytes+=mipTexels(...d)*bpp}
    return bytes
  }
  const d=dimensions(texture.image)
  return d?mipTexels(...d,auto,texture.isData3DTexture===true)*bpp:null
}
export function estimateRenderTargetStorage(target){
  const w=size(target?.width),h=size(target?.height),d=size(target?.depth)??1
  if(!w||!h)return null
  const textures=Array.isArray(target.textures)?target.textures:[target.texture]
  let colorBytes=0,unknownColorAttachments=0
  for(const texture of textures){
    const bpp=texelBytes(texture??{})
    if(!bpp){unknownColorAttachments++;continue}
    colorBytes+=mipTexels(w,h,d,texture.generateMipmaps===true&&mipFilters.has(texture.minFilter))*bpp
  }
  // Native depth attachments have driver-dependent storage. Report a nominal
  // four-byte depth/depth-stencil budget only, separately from known colors.
  const depthNominalBytes=target.depthBuffer?(w*h*d*(target.depthTexture?texelBytes(target.depthTexture)??4:4)):0
  const samples=Number.isInteger(target.samples)&&target.samples>0?target.samples:0
  // Some WebGL implementations render directly to multisampled textures;
  // this is only an upper nominal separate renderbuffer estimate.
  return {width:w,height:h,depth:d,samples,colorBytes,unknownColorAttachments,depthNominalBytes,
    separateMultisampleNominalBytes:samples?(colorBytes+depthNominalBytes)*samples:0}
}
export function rendererResourceEstimate(renderer,scene,{post=null,overlay=null,maxNodes=2048,maxResources=1024}={}){
  if(!Number.isInteger(maxNodes)||maxNodes<1||maxNodes>8192||!Number.isInteger(maxResources)||maxResources<1||maxResources>4096)throw RangeError('Invalid diagnostic resource budget')
  const geometries=new Set(),attributes=new Set(),textures=new Set(),materials=new Set(),stack=[],targets=[]
  let nodes=0,geometryAttributeBytes=0,knownTextureBytes=0,unknownTextureCount=0,sceneRenderTargetTextureCount=0,truncated=false
  const keep=(set,value)=>{if(!value||set.has(value))return false;if(set.size>=maxResources){truncated=true;return false}set.add(value);return true}
  const attribute=a=>{const owner=a?.isInterleavedBufferAttribute?a.data:a;if(keep(attributes,owner)&&Number.isFinite(owner?.array?.byteLength))geometryAttributeBytes+=owner.array.byteLength}
  const geometry=g=>{
    if(!keep(geometries,g))return
    attribute(g.index)
    const attrs=Object.values(g.attributes??{}),morph=Object.values(g.morphAttributes??{})
    if(attrs.length>128||morph.length>128)truncated=true
    for(const a of attrs.slice(0,128))attribute(a)
    for(const list of morph.slice(0,128)){if(list.length>128)truncated=true;for(const a of list.slice(0,128))attribute(a)}
  }
  const texture=t=>{
    if(!t?.isTexture||!keep(textures,t))return
    if(t.isRenderTargetTexture){sceneRenderTargetTextureCount++;return}
    const bytes=estimateTextureStorage(t)
    if(bytes===null)unknownTextureCount++
    else knownTextureBytes+=bytes
  }
  const material=m=>{
    if(!keep(materials,m))return
    for(const key of mapKeys)texture(m[key])
    // Only direct texture uniforms/short arrays; never inspect other shader
    // data, names, scene metadata or private asset contents.
    const keys=Object.keys(m.uniforms??{})
    if(keys.length>128)truncated=true
    for(const key of keys.slice(0,128)){
      const v=m.uniforms[key]?.value
      if(Array.isArray(v)){if(v.length>16)truncated=true;for(const item of v.slice(0,16))texture(item)}
      else texture(v)
    }
  }
  for(const root of [scene,overlay])if(root)stack.push(root)
  while(stack.length&&nodes<maxNodes){
    const o=stack.pop();nodes++
    if(o.geometry)geometry(o.geometry)
    attribute(o.instanceMatrix);attribute(o.instanceColor);texture(o.morphTexture)
    if(Array.isArray(o.material)){if(o.material.length>32)truncated=true;for(const m of o.material.slice(0,32))material(m)}
    else material(o.material)
    const children=o.children??[]
    for(let i=children.length-1;i>=0;i--){
      if(stack.length>=maxNodes-nodes){truncated=true;break}
      stack.push(children[i])
    }
  }
  if(stack.length)truncated=true
  // Only the explicitly owned existing post targets. Reflection/shadow/
  // driver allocations are not guessed or added to these bytes.
  if(post){
    for(const [name,target] of [['world',post.world],['ao',post.ao],['bright',post.bright],['near',post.near],['far',post.far],
      ['historyA',post.history?.[0]],['historyB',post.history?.[1]],['meterA',post.meters?.[0]],['meterB',post.meters?.[1]]]){
      const estimate=estimateRenderTargetStorage(target)
      if(estimate)targets.push({name,...estimate})
    }
  }
  const info=renderer?.info
  return {
    rendererCounts:{geometries:Number.isFinite(info?.memory?.geometries)?info.memory.geometries:null,textures:Number.isFinite(info?.memory?.textures)?info.memory.textures:null,programs:Array.isArray(info?.programs)?info.programs.length:null},
    sceneSample:{nodes,maxNodes,maxResources,truncated,geometries:geometries.size,attributeBuffers:attributes.size,geometryAttributeBytes,materials:materials.size,textures:textures.size,knownTextureBytes,unknownTextureCount,sceneRenderTargetTextureCount},
    postTargets:targets,
    reflectionTargets:reflectionsFor(scene)?.resources() ?? {count:0,colorBytes:0,depthNominalBytes:0},
    knownPostColorBytes:targets.reduce((n,t)=>n+t.colorBytes,0),
    nominalPostDepthBytes:targets.reduce((n,t)=>n+t.depthNominalBytes,0),
    nominalSeparateMultisampleBytes:targets.reduce((n,t)=>n+t.separateMultisampleNominalBytes,0),
    notes:'Known vertex/index/instance array bytes and estimated texture storage only; includes separately estimated planar color and nominal depth, excludes framebuffer/shadow/driver copies or unknown formats. Counts are renderer-reported. Not GPU VRAM, total JS heap, or process memory.',
  }
}
