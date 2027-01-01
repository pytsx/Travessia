// A bounded optical projection of the existing material and climate
// authorities. No state is written back to the world, and no historical
// weather or growth is fabricated by the renderer.
import * as T from 'three'
import {surfaceRecipe} from './pbr-surfaces.js'
import {substrateSampler} from './pbr-substrates.js'
import {erosion,structuralSample} from './pbr-structure.js'
import {mossCoatingSignals,mossFormationOpportunity} from './pbr-coating.js'
import {regionalMaterialLimits} from './regional-material-state.js'
import {clamp,ramp} from './pbr-fields.js'
const byte=x=>Math.round(255*clamp(x))
const good=v=>Number.isFinite(v)&&v>=0&&v<=1
const tickOk=t=>Number.isSafeInteger(t)&&t>=0&&t<=regionalMaterialLimits.tick
const cell=regionalMaterialLimits.cellM
const pause=()=>new Promise(resolve=>setTimeout(resolve,0))

// One common periodic signal array, not a complete PBR texture set per
// habitat, chunk, or weather condition. R=potential field; G=pigment
// before core; B=height before core; A=actual leaf occupancy. Values use
// the same authored constituent fields and leaf atlas as coatingSampler.
export function* spatialMossAtlasSteps(input,size=512){
 if(!Array.isArray(input)||input.length<1||input.length>4||![128,256,512].includes(size))throw RangeError('Spatial moss atlas budget')
 const recipes=input.map(surfaceRecipe)
 if(recipes.some(r=>!r.morphology?.coat||r.morphology.coat.kind!=='moss'))throw RangeError('Spatial moss atlas requires moss recipes')
 const data=new Uint8Array(size*size*4*recipes.length),p=structuralSample(),q=[0,0,0,0]
 for(const [layer,recipe] of recipes.entries()){
  const sample=substrateSampler(recipe),signals=mossCoatingSignals(recipe)
  for(let y=0;y<size;y++){
   if(y)yield
   for(let x=0;x<size;x++){
    const u=(x+.5)/size,v=(y+.5)/size,k=4*(layer*size*size+y*size+x)
    sample(u,v,p);erosion(p,recipe);signals(u,v,p,q)
    data[k]=byte(q[0]);data[k+1]=byte((q[1]+.25)/1.5)
    data[k+2]=byte(q[2]/1.5);data[k+3]=byte(q[3])
   }
  }
 }
 const texture=new T.DataArrayTexture(data,size,size,recipes.length)
 texture.name='Spatial material · moss constituent fields'
 texture.format=T.RGBAFormat;texture.type=T.UnsignedByteType;texture.colorSpace=T.NoColorSpace
 texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter
 texture.generateMipmaps=true;texture.anisotropy=4;texture.unpackAlignment=1;texture.needsUpdate=true
 const layers=Object.freeze(recipes.map(r=>Object.freeze({coverage:r.morphology.coat.coverage,thicknessM:r.morphology.coat.thicknessMm*r.relief/1000})))
 let closed=false
 return Object.freeze({texture,layers,bytes:4*(4*size*size-1)/3*recipes.length,
  dispose(){if(!closed){closed=true;texture.dispose()}}})
}
export async function spatialMossAtlas(input,size=512,{signal}={}){
 const it=spatialMossAtlasSteps(input,size)
 try{
  for(;;){
   signal?.throwIfAborted()
   const stop=performance.now()+5
   do{const r=it.next();if(r.done)return r.value}while(performance.now()<stop)
   await pause()
  }
 }finally{it.return?.()}
}
// CPU oracle for the L0 packed signal. Formation uses a threshold, not
// opacity of a permanently green base. Wetness is a separate optical port.
export function spatialMossAt(signal,opportunity,{coverage,thicknessM}){
 if(!Array.isArray(signal)||signal.length!==4||!signal.every(good)||!good(opportunity)||!good(coverage)||!Number.isFinite(thicknessM)||thicknessM<0)throw RangeError('Invalid spatial moss sample')
 const strength=coverage*opportunity,margin=signal[0]-(.92-.59*strength)
 const edge=ramp(-.028,.04,margin)*(strength>0?1:0),core=ramp(-.02,.19,margin)
 return Object.freeze({cover:edge*(.62+.22*signal[3]+.16*core),
  pigment:clamp(signal[1]*1.5-.25+.22*core),heightM:thicknessM*edge*(signal[2]*1.5+.47*core)})
}

// WebGL2 standard material hook; caller already samples its substrate maps.
// No new pass or world/mesh mutation. Absolute height is apparent relief.
// Color mixing follows the compiler's sRGB pigment convention, then
// returns linear RGB to the existing lighting pipeline.
export const spatialMossShader=`
uniform highp sampler2DArray spatialMossSignals;
void spatialMoss(vec4 signal,float opportunity,vec2 profile,inout vec3 color,inout float rough,out float h){
 float strength=profile.x*opportunity,margin=signal.r-(.92-.59*strength);
 float edge=smoothstep(-.028,.04,margin)*step(.000001,strength),core=smoothstep(-.02,.19,margin);
 float cover=edge*(.62+.22*signal.a+.16*core),pigment=clamp(signal.g*1.5-.25+.22*core,0.,1.);
 vec3 coat=mix(vec3(46.,50.,18.),vec3(165.,181.,65.),pigment)/255.;
 if(cover>0.){color=sRGBTransferEOTF(vec4(mix(sRGBTransferOETF(vec4(color,1.)).rgb,coat,cover),1.)).rgb;
 rough=mix(rough,.86,cover);}
 h=profile.y*edge*(signal.b*1.5+.47*core);
}
`
export const spatialMossNormalHook=`
 vec3 materialN=normal,materialDx=dFdx(-vViewPosition),materialDy=dFdy(-vViewPosition);
 vec3 materialR1=cross(materialDy,materialN),materialR2=cross(materialN,materialDx);
 float materialDet=dot(materialDx,materialR1),coatDx=dFdx(spatialCoatHeight),coatDy=dFdy(spatialCoatHeight);
 if(abs(materialDet)>1e-10)normal=normalize(abs(materialDet)*materialN-sign(materialDet)*(coatDx*materialR1+coatDy*materialR2));
`

// 11x11 global climate cells and a bounded optical clock, independent
// of frame rate. Static habitat is cached only within the active window;
// every coordinate has the same seed-derived value on re-entry. Live
// soil is queried through the host's existing read-only physical oracle at
// one absolute committed time. No projected cell feeds back into physics.
export function spatialMaterialProjection({climatology,moistureAt,formationAt,shade=.58,size=11,intervalTicks=180,budget=3,strideTicks=4}={}){
 if(typeof climatology?.sampleAt!=='function'||typeof moistureAt!=='function'||!good(shade)||
    !Number.isInteger(size)||size<3||size>15||size%2!==1||
    !Number.isInteger(intervalTicks)||intervalTicks<60||intervalTicks%60!==0||
    !Number.isInteger(budget)||budget<1||budget>8||!Number.isInteger(strideTicks)||strideTicks<1||
    Math.ceil(size*size/budget)*strideTicks>intervalTicks)throw RangeError('Spatial material projection budget')
 const data=new Uint8Array(size*size*2),staging=new Uint8Array(data.length)
 for(let i=1;i<data.length;i+=2)data[i]=byte(.12)
 const texture=new T.DataTexture(data,size,size,T.RGFormat,T.UnsignedByteType)
 texture.name='Spatial material · climate opportunity and soil moisture'
 texture.colorSpace=T.NoColorSpace;texture.wrapS=texture.wrapT=T.ClampToEdgeWrapping
 texture.minFilter=texture.magFilter=T.LinearFilter;texture.generateMipmaps=false;texture.unpackAlignment=1
 texture.needsUpdate=true
 const transform={value:new T.Vector4(1/(size*cell),1/(size*cell),0,0)}
 let current=null,pending=null,closed=false,initialized=false,lastStep=-1,lastPump=-1,uploads=1,climateReads=0,moistureReads=0,maxVisits=0
 const position=(x,z)=>{
  if(![x,z].every(v=>Number.isFinite(v)&&Math.abs(v)<regionalMaterialLimits.coordinateM-size*cell))throw RangeError('Spatial material coordinate')
  return [Math.floor(x/cell),Math.floor(z/cell)]
 }
 function task(tick,x,z){
  const [ix,iz]=position(x,z),margin=(size-1)/2
  return {tick,ix,iz,ix0:ix-margin,iz0:iz-margin,cursor:0,habitual:new Map()}
 }
 function visit(job,i){
  const ix=job.ix0+i%size,iz=job.iz0+Math.floor(i/size),key=ix+','+iz,x=(ix+.5)*cell,z=(iz+.5)*cell
  let habitat=current?.habitual.get(key)
  if(habitat===undefined){
   const sample=climatology.sampleAt(x,z)
   if(!sample||![sample.humidity,sample.precipitation,sample.exposure].every(good))throw RangeError('Invalid material climatology')
   const base=mossFormationOpportunity({...sample,shade})
   const formed=formationAt?formationAt(x,z,base):base
   if(!good(formed))throw RangeError('Invalid surface formation')
   habitat=byte(formed);climateReads++
  }
  job.habitual.set(key,habitat)
  const wet=moistureAt(x,z,job.tick);moistureReads++
  if(!good(wet))throw RangeError('Invalid authoritative soil moisture')
  staging[i*2]=habitat;staging[i*2+1]=byte(wet)
 }
 function advance(count){
  if(!pending)return
  const job=pending,end=Math.min(size*size,job.cursor+count);let visits=0
  try{
   while(job.cursor<end){visit(job,job.cursor++);visits++}
   if(job.cursor===size*size){
    const changed=!current||current.ix0!==job.ix0||current.iz0!==job.iz0||data.some((v,i)=>v!==staging[i])
    if(changed){data.set(staging);texture.needsUpdate=true;uploads++}
    transform.value.set(1/(size*cell),1/(size*cell),-job.ix0/size,-job.iz0/size)
    current=job;pending=null
   }
  }catch(error){pending=null;throw error}
  return visits
 }
 async function initialize(tick,x,z){
  if(closed||initialized||pending||!tickOk(tick))throw RangeError('Invalid material projection initialization')
  pending=task(Math.floor(tick/60)*60,x,z)
  // Boot may yield cooperatively. It does not publish a partly filled grid.
  try{while(pending&&!closed){advance(9);if(pending)await pause()}
   if(closed)throw Error('Spatial material projection released')
   initialized=true;lastStep=tick;lastPump=tick
  }catch(error){pending=null;throw error}
 }
 function step(tick,x,z){
  if(closed||!initialized||!tickOk(tick)||tick<lastStep)throw RangeError('Invalid material projection clock')
  if(tick===lastStep)return 0
  lastStep=tick
  const [ix,iz]=position(x,z),target=Math.floor(tick/60)*60
  if(!pending&&(target>=current.tick+intervalTicks||
    target>current.tick&&Math.max(Math.abs(ix-current.ix),Math.abs(iz-current.iz))>1))pending=task(target,x,z)
  if(!pending||tick-lastPump<strideTicks)return 0
  lastPump=tick
  const visits=advance(budget)??0;maxVisits=Math.max(maxVisits,visits)
  return visits
 }
 function sampleAtGlobal(x,z){
  if(!Number.isFinite(x)||!Number.isFinite(z))throw RangeError('Spatial material sample')
  if(!current)return {opportunity:0,moisture:.12,tick:null,resident:false}
  const u=x/cell-current.ix0,v=z/cell-current.iz0
  if(u<0||u>size||v<0||v>size)return {opportunity:0,moisture:.12,tick:current.tick,resident:false}
  const px=Math.max(0,Math.min(size-1,u-.5)),pz=Math.max(0,Math.min(size-1,v-.5)),ix=Math.floor(px),iz=Math.floor(pz)
  const jx=Math.min(size-1,ix+1),jz=Math.min(size-1,iz+1),tx=px-ix,tz=pz-iz
  const at=(a,b,k)=>data[(a+b*size)*2+k],value=k=>((at(ix,iz,k)*(1-tx)+at(jx,iz,k)*tx)*(1-tz)+(at(ix,jz,k)*(1-tx)+at(jx,jz,k)*tx)*tz)/255
  return {opportunity:value(0),moisture:value(1),tick:current.tick,resident:true}
 }
 return Object.freeze({texture,transform,initialize,step,sampleAtGlobal,
  get stats(){return {tick:current?.tick??null,origin:current?[current.ix0*cell,current.iz0*cell]:null,pendingTick:pending?.tick??null,pendingVisits:pending?.cursor??0,
   size,climateReads,moistureReads,maxVisits,uploads,bytes:data.byteLength}},
  dispose(){if(!closed){closed=true;pending=null;current=null;texture.dispose()}}})
}


// Terrain's owned packed pool has three colour/normal pairs at one size.
// Reuse their actual bytes in two immutable arrays. Separate sRGB colour
// from linear normals/signals so hardware interpolation and mipmaps keep
// the original transfer function. No new PBR bakes, no shared lease release.
export function spatialTerrainArrays(colors,normals,signals,{geologyCover=false}={}){
 const n=colors?.[0]?.image?.width,count=colors?.length
 const valid=(m,colorSpace)=>m?.isDataTexture&&m.colorSpace===colorSpace&&m.image.width===n&&m.image.height===n&&
   m.image.data instanceof Uint8Array&&m.image.data.length===n*n*4
 if(typeof geologyCover!=='boolean'||count!==(geologyCover?4:3)||!Array.isArray(normals)||normals.length!==count||![128,256,512].includes(n)||
    !colors.every(m=>valid(m,T.SRGBColorSpace))||!normals.every(m=>valid(m,T.NoColorSpace))||
    !signals?.isDataArrayTexture||signals.colorSpace!==T.NoColorSpace||signals.image.width!==n||signals.image.height!==n||
    signals.image.depth!==count||!(signals.image.data instanceof Uint8Array)||signals.image.data.length!==n*n*4*count)
  throw RangeError('Spatial terrain array inputs')
 const layerBytes=4*n*n,make=(bytes,depth,colorSpace,name)=>{
  const texture=new T.DataArrayTexture(bytes,n,n,depth)
  texture.name=name;texture.format=T.RGBAFormat;texture.type=T.UnsignedByteType;texture.colorSpace=colorSpace
  texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter
  texture.generateMipmaps=true;texture.anisotropy=4;texture.unpackAlignment=1;texture.needsUpdate=true
  return texture
 }
 const colorData=new Uint8Array(layerBytes*count),linearData=new Uint8Array(layerBytes*count*2)
 for(let i=0;i<count;i++){
  colorData.set(colors[i].image.data,layerBytes*i)
  linearData.set(normals[i].image.data,layerBytes*i)
 }
 linearData.set(signals.image.data,layerBytes*count)
 let color=null,linear=null,closed=false
 try{
  color=make(colorData,count,T.SRGBColorSpace,'Terrain · spatial colour array')
  linear=make(linearData,count*2,T.NoColorSpace,'Terrain · spatial normal and coat array')
  return Object.freeze({color,linear,bytes:4*(4*n*n-1)/3*count*3,cpuBytes:colorData.length+linearData.length,
    dispose(){if(!closed){closed=true;color.dispose();linear.dispose()}}})
 }catch(error){color?.dispose();linear?.dispose();throw error}
}
export function uncoatSpatialMossRecipe(r){
 if(r.morphology?.coat?.kind!=='moss')throw RangeError('Spatial terrain requires a moss coating')
 return surfaceRecipe({...r,morphology:{...r.morphology,coat:{...r.morphology.coat,coverage:0}}})
}
export {mossFormationOpportunity} from './pbr-coating.js'
