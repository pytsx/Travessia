import * as T from 'three'
import {encodeHeightNormals} from './normal-map.js'
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x))
export const terrainDetailSize=512
// Image-derived height is an estimate, not photogrammetric displacement.
// Remove broad albedo colour shifts before gradients so stains do not become
// cliffs; local roughness correlates with the same fine relief structure.
export function terrainDetailPixels(rgba,n){
  if(!Number.isInteger(n)||n<4||n>1024||rgba?.length!==4*n*n)throw RangeError('Invalid terrain detail image')
  const luma=new Float32Array(n*n),height=new Float32Array(n*n),rough=new Float32Array(n*n),packed=new Uint8Array(4*n*n)
  for(let i=0;i<luma.length;i++)luma[i]=(.2126*rgba[i*4]+.7152*rgba[i*4+1]+.0722*rgba[i*4+2])/255
  const at=(x,y)=>luma[clamp(y,0,n-1)*n+clamp(x,0,n-1)]
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=y*n+x,c=at(x,y),small=(4*c+at(x-1,y)+at(x+1,y)+at(x,y-1)+at(x,y+1))/8,
      large=(c+at(x-7,y)+at(x+7,y)+at(x,y-7)+at(x,y+7))/5
    height[i]=clamp(.5+(small-large)*1.55+(c-small)*.35,0,1)
    rough[i]=clamp(.71+Math.abs(small-large)*.75+Math.abs(c-small)*.65,.68,.95)
  }
  encodeHeightNormals(height,n,n*.022*.72,packed,{mirror:true})
  for(let i=0;i<rough.length;i++){packed[4*i+2]=Math.round(rough[i]*255);packed[4*i+3]=255}
  return packed
}
const maps=new WeakMap()
// Atlas-owned, once per source texture; no per-frame generation and no new
// scene pass. RGB packs tangent normal XY and linear dry roughness. Normal Z
// is recovered in the existing material shader. Lifetime follows the albedo.
export function terrainDetailTexture(source){
  if(!source?.isTexture||!source.image||source.wrapS!==T.MirroredRepeatWrapping||source.wrapT!==T.MirroredRepeatWrapping)throw TypeError('Terrain detail requires a loaded mirrored-repeat albedo texture')
  if(maps.has(source))return maps.get(source)
  const n=terrainDetailSize,canvas=document.createElement('canvas');canvas.width=canvas.height=n
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(source.image,0,0,n,n)
  const pixels=terrainDetailPixels(ctx.getImageData(0,0,n,n).data,n),flipped=new Uint8Array(pixels.length)
  // Match Image/Canvas upload (source bottom at V=0), and convert the
  // image-down normal Y to texture-up. No driver-dependent typed-array flip.
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const from=(y*n+x)*4,to=((n-1-y)*n+x)*4
    flipped[to]=pixels[from];flipped[to+1]=255-pixels[from+1];flipped[to+2]=pixels[from+2];flipped[to+3]=255
  }
  const detail=new T.DataTexture(flipped,n,n)
  detail.wrapS=source.wrapS;detail.wrapT=source.wrapT;detail.repeat.copy(source.repeat);detail.offset.copy(source.offset)
  detail.magFilter=T.LinearFilter;detail.minFilter=T.LinearMipmapLinearFilter;detail.generateMipmaps=true;detail.anisotropy=source.anisotropy
  detail.needsUpdate=true;detail.name='Terrain normal XY / roughness'
  maps.set(source,detail)
  source.addEventListener('dispose',function release(){source.removeEventListener('dispose',release);maps.delete(source);detail.dispose()})
  return detail
}
