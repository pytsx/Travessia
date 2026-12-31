// A read-only optical projection of actual regional material cells. It owns
// no weather, physics, clock, terrain mesh or save. One R8 texel per 10 m
// cell plus a sampling halo; unknown cells contain the authored baseline.
import * as T from 'three'
import {regionalMaterialLimits as L} from './regional-material-state.js'
const limit=64,maxTexels=4096
const valid01=n=>Number.isFinite(n)&&n>=0&&n<=1
const byte=n=>Math.round(n*255)
export function terrainMoistureProjection({bounds,originX=0,originZ=0,uvMeters=5,baseline=.12,formationAt,cellM:cell=L.cellM,living=false}={}){
 if(!Number.isFinite(cell)||cell<1||cell>100||typeof living!=='boolean'||living&&!formationAt)
  throw RangeError('Invalid terrain projection grid')
 if(!bounds||![bounds.minX,bounds.maxX,bounds.minZ,bounds.maxZ,originX,originZ].every(n=>Number.isFinite(n)&&Math.abs(n)<=L.coordinateM-cell*2)||
    bounds.maxX<=bounds.minX||bounds.maxZ<=bounds.minZ||!Number.isFinite(uvMeters)||uvMeters<=0||uvMeters>100||!valid01(baseline)||(formationAt!==undefined&&typeof formationAt!=='function'))
  throw RangeError('Invalid terrain moisture projection bounds')
 // Bounds cover the actual visual geometry, including a continuation. One
 // cell beyond each edge supplies linear sampling. If that halo is active in
 // the same physical store (e.g. a bridge), its real value is used, not paint.
 const ix0=Math.floor(bounds.minX/cell)-1,iz0=Math.floor(bounds.minZ/cell)-1,
  width=Math.ceil(bounds.maxX/cell)-ix0+1,height=Math.ceil(bounds.maxZ/cell)-iz0+1
 if(width>limit||height>limit||width*height>maxTexels)throw RangeError('Terrain moisture projection budget')
 const size=width*height,stride=living?4:formationAt?2:1,data=new Uint8Array(size*stride),staging=new Uint8Array(data.length),initial=byte(baseline)
 // Static formation remains immutable unless the host explicitly supplies
 // living colonization, cover and sediment. Commit all channels atomically.
 for(let i=0;i<size;i++){
  data[i*stride]=initial
  if(formationAt){
   const x=(ix0+i%width+.5)*cell,z=(iz0+Math.floor(i/width)+.5)*cell,v=formationAt(x,z)
   if(!valid01(v))throw RangeError('Invalid material formation sample')
   data[i*stride+1]=byte(v)
  }
 }
 staging.set(data)
 const texture=new T.DataTexture(data,width,height,living?T.RGBAFormat:formationAt?T.RGFormat:T.RedFormat,T.UnsignedByteType)
 texture.name=formationAt?'Terrain · regional moisture and material formation':'Terrain · regional physical moisture'
 texture.colorSpace=T.NoColorSpace;texture.wrapS=texture.wrapT=T.ClampToEdgeWrapping
 texture.minFilter=texture.magFilter=T.LinearFilter;texture.generateMipmaps=false;texture.flipY=false;texture.unpackAlignment=1
 texture.needsUpdate=true
 const transform={value:new T.Vector4(uvMeters/(width*cell),uvMeters/(height*cell),
  (originX-ix0*cell)/(width*cell),(originZ-iz0*cell)/(height*cell))}
 const enabled={value:0},fallback={value:baseline}
 let owner=null,lastTick=-1,lastRevision=-1,closed=false,uploads=1,reads=0
 function disable(){owner=null;lastTick=-1;lastRevision=-1;enabled.value=0;return false}
 function update(source){
  if(closed)throw Error('Terrain moisture projection released')
  const tick=source?.tick,revision=source?.revision??0
  if(!source||typeof source.sampleAt!=='function'||!Number.isSafeInteger(tick)||tick<0||tick%L.intervalTicks!==0||
    !Number.isSafeInteger(revision)||revision<0)return disable()
  if(owner===source&&lastTick===tick&&lastRevision===revision&&enabled.value)return true
  // Update only on a committed physical tick, a restore/revision, or the
  // actual port owner rebind. No texture/new typed-array allocation on update.
  try{
   let changed=false
   for(let j=0,k=0;j<height;j++)for(let i=0;i<width;i++,k++){
    const ix=ix0+i,iz=iz0+j,row=source.sampleAt((ix+.5)*cell,(iz+.5)*cell)
    reads++
    if(row!==undefined&&(!row||row.ix!==ix||row.iz!==iz||row.tick!==tick||!valid01(row.moisture)))return disable()
    const value=row===undefined?initial:byte(row.moisture);staging[k*stride]=value
    changed||=data[k*stride]!==value
    if(living){
     if(!valid01(row?.colonization)||!valid01(row.cover)||!valid01(row.sediment))return disable()
     staging[k*stride+1]=byte(row.colonization)
     staging[k*stride+2]=byte(row.cover)
     staging[k*stride+3]=byte(row.sediment)
     for(let c=1;c<4;c++)changed||=data[k*stride+c]!==staging[k*stride+c]
    }
   }
   if(source.tick!==tick||(source.revision??0)!==revision)return disable()
   if(changed){data.set(staging);texture.needsUpdate=true;uploads++}
   owner=source;lastTick=tick;lastRevision=revision;enabled.value=1
   return true
  }catch{return disable()}
 }
 // CPU diagnostic matches GPU R8 linear filtering at global cell centers.
 // Outside the texture envelope there is no authority: authored baseline.
 function sampleChannel(x,z,channel,fallbackValue){
  if(!Number.isFinite(x)||!Number.isFinite(z))throw RangeError('Invalid terrain moisture sample')
  const u=x/cell-ix0,v=z/cell-iz0
  if(u<0||u>width||v<0||v>height)return fallbackValue
  const px=Math.max(0,Math.min(width-1,u-.5)),pz=Math.max(0,Math.min(height-1,v-.5))
  const ix=Math.floor(px),iz=Math.floor(pz),nx=Math.min(width-1,ix+1),nz=Math.min(height-1,iz+1),tx=px-ix,tz=pz-iz
  const at=(i,j)=>data[(j*width+i)*stride+channel],a=at(ix,iz)*(1-tx)+at(nx,iz)*tx,b=at(ix,nz)*(1-tx)+at(nx,nz)*tx
  return (a*(1-tz)+b*tz)/255
 }
 const sampleAtGlobal=(x,z)=>sampleChannel(x,z,0,baseline)
 return {texture,transform,enabled,fallback,update,sampleAtGlobal,bytes:data.byteLength,
  ...(formationAt?{sampleFormationAtGlobal:(x,z)=>sampleChannel(x,z,1,0)}:{}),
  get stats(){return Object.freeze({width,height,bytes:data.byteLength,cpuBytes:data.byteLength*2,uploads,reads,tick:lastTick,regional:!!enabled.value})},
  dispose(){if(closed)return;closed=true;disable();texture.dispose()}}
}
