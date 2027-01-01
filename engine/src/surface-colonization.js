// Static, regional moss habitat and shared native PBR presentation.
// No per-tree mesh/body, no growth per render frame, no vertex attribute.
import * as T from 'three'
import {solarCycle,solarDirection} from './solar-orientation.js'
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a));return u*u*(3-2*u)},mix=(a,b,t)=>a+(b-a)*t

// Slow colonization memory, independent of a game, renderer and scheduler.
// Source conditions must be observed by the owning host; no fabricated
// historical weather or physical moisture inventory lives here.
export const surfaceColonizationEvolutionProfile=Object.freeze({min:.65,max:1.35,growthHalfLifeSeconds:120,regressionHalfLifeSeconds:240,publishStep:.025})
export function surfaceColonizationWetness(humidity,precipitation,moisture){
 if(![humidity,precipitation,moisture].every(Number.isFinite))throw TypeError('Invalid observed colonization conditions')
 return .55*clamp(humidity)+.20*clamp(precipitation)+.25*clamp(moisture)
}
export function relaxSurfaceColonization(value,target,elapsedSeconds){
 const p=surfaceColonizationEvolutionProfile
 if(![value,target,elapsedSeconds].every(Number.isFinite)||elapsedSeconds<0||value<p.min||value>p.max||target<p.min||target>p.max)throw TypeError('Invalid colonization clock/gain')
 return target+(value-target)*2**(-elapsedSeconds/(target>value?p.growthHalfLifeSeconds:p.regressionHalfLifeSeconds))
}
export function advanceSurfaceColonization(value,habitual,observed,elapsedSeconds){
 if(![habitual,observed].every(v=>Number.isFinite(v)&&v>=0&&v<=1))throw TypeError('Invalid colonization wetness')
 const p=surfaceColonizationEvolutionProfile,target=clamp(1+1.4*(observed-habitual),p.min,p.max)
 return relaxSurfaceColonization(value,target,elapsedSeconds)
}
export function publishSurfaceColonization(previous,value){
 const p=surfaceColonizationEvolutionProfile
 if(![previous,value].every(v=>Number.isFinite(v)&&v>=p.min&&v<=p.max))throw TypeError('Invalid colonization presentation')
 return clamp(previous+clamp(value-previous,-p.publishStep,p.publishStep),p.min,p.max)
}

export function solarExposureProfile(direction){
 if(!Array.isArray(direction)||direction.length!==3||!direction.every(Number.isFinite)||Math.hypot(direction[0],direction[2])<.001)throw TypeError('Invalid authored solar direction')
 const axis=Math.atan2(direction[0],-direction[2]),sum=[0,0,0],dirs=Array.from({length:3},()=>[0,0,0])
 for(let i=0;i<24;i++){const hour=6+(i+.5)*.5,{altitude,azimuth}=solarCycle(hour),d=solarDirection(axis,altitude,azimuth),n=Math.hypot(...d),weight=altitude,bin=Math.floor(i/8);sum[bin]+=weight;for(let j=0;j<3;j++)dirs[bin][j]+=d[j]/n*weight}
 const total=sum.reduce((n,x)=>n+x,0)
 return Object.freeze({directions:Object.freeze(dirs.map(d=>Object.freeze(d.map(v=>v/Math.hypot(...d))))),weights:Object.freeze(sum.map(w=>w/total))})
}
export function colonizationSolarExposure(normal,solar){
 const n=Math.hypot(...normal)||1;return solar.directions.reduce((s,d,i)=>s+solar.weights[i]*Math.max(0,(normal[0]*d[0]+normal[1]*d[1]+normal[2]*d[2])/n),0)
}
function atlasSample(bytes,size,x,z,channel){
 const a=clamp(x,0,size-1),b=clamp(z,0,size-1),i=Math.floor(a),j=Math.floor(b),u=a-i,v=b-j,h=Math.min(i+1,size-1),k=Math.min(j+1,size-1),at=(p,q)=>bytes[(q*size+p)*4+channel]/255
 return mix(mix(at(i,j),at(h,j),u),mix(at(i,k),at(h,k),u),v)
}
import {createMossLeafTile} from './moss-substrate.js'
export {createMossLeafTile,habitualSubstrateMoisture} from './moss-substrate.js'
export function surfaceColonizationAtlas({bounds,size=48,humidity,moisture,canopies=[],solar,formation}){
 if(!Array.isArray(bounds)||bounds.length!==4||!bounds.every(Number.isFinite)||bounds[2]<=bounds[0]||bounds[3]<=bounds[1]||!Number.isInteger(size)||size<16||size>64||typeof humidity!=='function'||typeof moisture!=='function'||!Array.isArray(canopies)||canopies.length>4096||!solar?.directions||solar.directions.length!==3)throw TypeError('Invalid colonization habitat')
 // A habitat atlas is published once; snapshot and validate its solar authority
 // before allocating/populating it. Sparse or partial directions are not shade.
 const directions=Array.from(solar.directions,d=>d?.length===3?Array.from(d):[]),weights=Array.from(solar.weights??[])
 if(directions.some(d=>d.length!==3||!d.every(Number.isFinite))||weights.length!==3||!weights.every(Number.isFinite))throw TypeError('Invalid colonization solar sample')
 const dx=(bounds[2]-bounds[0])/size,dz=(bounds[3]-bounds[1])/size,grid=new Float32Array(size*size),bytes=new Uint8Array(size*size*4)
 // Actual canopy owners, bounded region raster. Only a local footprint of
 // each canopy is visited; no per-frame, per-vertex or all-tree raycast.
 for(const c of canopies){
  if(![c.x,c.z,c.radius,c.height].every(Number.isFinite)||c.radius<=0||c.radius>30||c.height<=0)throw TypeError('Invalid canopy footprint')
  const r=c.radius*1.22,x0=Math.max(0,Math.floor((c.x-r-bounds[0])/dx)),x1=Math.min(size-1,Math.ceil((c.x+r-bounds[0])/dx)),z0=Math.max(0,Math.floor((c.z-r-bounds[1])/dz)),z1=Math.min(size-1,Math.ceil((c.z+r-bounds[1])/dz))
  for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){const x=bounds[0]+(i+.5)*dx,z=bounds[1]+(j+.5)*dz,q=Math.hypot(x-c.x,z-c.z)/r;grid[j*size+i]+=1-smooth(.2,1,q)}
 }
 const totalHeight=canopies.reduce((n,c)=>n+c.height,0),typicalHeight=canopies.length?totalHeight/canopies.length:6;
 const cover=(x,z)=>{if(x<0||z<0||x>=size||z>=size)return 0;const i=Math.min(size-1,Math.max(0,Math.round(x))),j=Math.min(size-1,Math.max(0,Math.round(z)));return 1-Math.exp(-grid[j*size+i]*.83)}
 const encode=x=>Math.round(clamp(x)*255)
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
  const x=bounds[0]+(i+.5)*dx,z=bounds[1]+(j+.5)*dz,k=(j*size+i)*4,h=humidity(x,z),m=moisture(x,z,h)
  if(!Number.isFinite(h)||!Number.isFinite(m))throw TypeError('Nonfinite habitat sample')
  const dense=cover(i,j),near=(dense*2+cover(i-1,j)+cover(i+1,j)+cover(i,j-1)+cover(i,j+1))/6
  // Directional shelter approximation: test the raster at three
  // projected canopy distances along the real daytime solar directions.
  let canopy=0;for(let n=0;n<3;n++){const d=directions[n],px=d[0]/Math.max(.25,d[1]),pz=d[2]/Math.max(.25,d[1]);let blocked=0;for(const height of [typicalHeight*.24,typicalHeight*.52,typicalHeight*.82])blocked=Math.max(blocked,cover(i+px*height/dx,j+pz*height/dz));canopy+=weights[n]*blocked}
  const site=formation?.sampleAt(x,z,{},['moisture','shelter','exposure'])
  const siteMoisture=site?.moisture,siteShelter=site?.shelter
  // Uint8Array silently converts NaN to zero. An absent historical value
  // may fall back, but a defined nonfinite value is a failed observation.
  if((siteMoisture!=null&&!Number.isFinite(siteMoisture))||(siteShelter!=null&&!Number.isFinite(siteShelter)))throw TypeError('Invalid formation habitat sample')
  const shelter=Math.max(dense*.78,near*.68,canopy*.88,siteShelter??0)
  bytes[k]=encode(h);bytes[k+1]=encode(siteMoisture??m)
  bytes[k+2]=encode(shelter);bytes[k+3]=encode(near)
 }
 return Object.freeze({size,bounds:Object.freeze(bounds.slice()),bytes,sample(x,z){const u=(x-bounds[0])/dx-.5,v=(z-bounds[1])/dz-.5;return {humidity:atlasSample(bytes,size,u,v,0),moisture:atlasSample(bytes,size,u,v,1),shelter:atlasSample(bytes,size,u,v,2),density:atlasSample(bytes,size,u,v,3)}}})
}
let mossLeafTile
const mossTileLayout=Object.freeze([[1,65,256],[260,1,128],[390,1,64],[390,67,32]])
export function packMossSurfaceAtlas(atlas){
 const n=512,data=new Uint8Array(n*n*4)
 const blit=(src,size,x,y,repeat)=>{const wrap=p=>repeat?(p%size+size)%size:clamp(p,0,size-1);for(let j=-1;j<=size;j++)for(let i=-1;i<=size;i++){const k=(wrap(j)*size+wrap(i))*4,d=((j+y)*n+i+x)*4;data.set(src.subarray(k,k+4),d)}}
 blit(atlas.bytes,atlas.size,1,1,false)
 let tile=mossLeafTile??=createMossLeafTile(),size=256
 for(const [x,y,w] of mossTileLayout){
  if(w!==size){const next=new Uint8Array(w*w*4);for(let j=0;j<w;j++)for(let i=0;i<w;i++)for(let c=0;c<4;c++){const k=((j*2)*size+i*2)*4+c;next[(j*w+i)*4+c]=Math.round((tile[k]+tile[k+4]+tile[k+size*4]+tile[k+size*4+4])*.25)}tile=next;size=w}
  blit(tile,size,x,y,true)
 }
 return data
}
export function createSurfaceColonizationView(atlas,solar,ultraBytes,evolution=null){
 if(!atlas?.bytes||!solar?.directions)throw TypeError('Invalid colonization view')
 if(evolution&&(evolution.size!==16||!(evolution.factors instanceof Float32Array)||evolution.factors.length!==256||!evolution.factors.every(v=>Number.isFinite(v)&&v>=.6499999&&v<=1.3500001)||!Number.isFinite(evolution.min)||!Number.isFinite(evolution.cell)||!(evolution.cell>0) ))throw TypeError('Invalid habitat evolution field')
 const layer=packMossSurfaceAtlas(atlas),layerBytes=512*512*4;
 if(!(ultraBytes instanceof Uint8Array)||ultraBytes.byteLength!==layerBytes)throw TypeError('Exact shared ultra bark tile required')
 const bytes=new Uint8Array(layerBytes*2);bytes.set(layer,0);bytes.set(ultraBytes,layerBytes)
 const texture=new T.DataArrayTexture(bytes,512,512,2);texture.format=T.RGBAFormat;texture.type=T.UnsignedByteType;texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter;texture.generateMipmaps=true;texture.anisotropy=4;texture.needsUpdate=true
 const b=atlas.bounds,uniforms={mossHabitat:{value:texture},mossHabitatSize:{value:atlas.size},mossBounds:{value:new T.Vector4(b[0],b[1],1/(b[2]-b[0]),1/(b[3]-b[1]))},mossSun0:{value:new T.Vector3(...solar.directions[0])},mossSun1:{value:new T.Vector3(...solar.directions[1])},mossSun2:{value:new T.Vector3(...solar.directions[2])},mossWeights:{value:new T.Vector3(...solar.weights)},mossDark:{value:new T.Color('#35431e')},mossLight:{value:new T.Color('#b1bd63')}}
 if(evolution){
  uniforms.mossEvolutionField={value:evolution.factors};uniforms.mossEvolutionGrid={value:new T.Vector2(evolution.min,1/evolution.cell)}
 }
 return Object.freeze({atlas,solar,texture,uniforms,dispose(){texture.dispose()}})
}
const vertexPrefix='uniform vec3 mossSun0,mossSun1,mossSun2,mossWeights;varying vec4 vMossRest,vMossSite;\n'
const vertexHook=`
 vMossRest=vec4(position,0.);vMossSite=vec4(0.);
 #ifdef USE_INSTANCING
 vec3 mx=normalize(vec3(instanceMatrix[0].x,0.,instanceMatrix[0].z)),mz=normalize(vec3(instanceMatrix[2].x,0.,instanceMatrix[2].z)),mn=normalize(mx*normal.x+vec3(0.,normal.y,0.)+mz*normal.z);
 vec2 owner=instanceMatrix[3].xz;
 vMossRest.xyz=position*vec3(length(instanceMatrix[0].xyz),abs(instanceMatrix[1].y),length(instanceMatrix[2].xyz));
 vMossRest.w=fract(dot(owner,vec2(.137,.173)));
 vMossSite=vec4(owner,dot(max(vec3(0.),vec3(dot(mn,mossSun0),dot(mn,mossSun1),dot(mn,mossSun2))),mossWeights),1.);
 #endif
`
const fragmentPrefix=`
uniform highp sampler2DArray mossHabitat;uniform vec4 mossBounds;uniform vec3 mossDark,mossLight;varying vec4 vMossRest,vMossSite;
float mossHash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float mossNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(mossHash(i),mossHash(i+vec3(1,0,0)),f.x),mix(mossHash(i+vec3(0,1,0)),mossHash(i+vec3(1,1,0)),f.x),f.y),mix(mix(mossHash(i+vec3(0,0,1)),mossHash(i+vec3(1,0,1)),f.x),mix(mossHash(i+vec3(0,1,1)),mossHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
`
const normalHook=`
 vec3 mossN=normalize(mix(normal,nonPerturbedNormal,mossCover*.58));
 vec3 mossX=dFdx(-vViewPosition),mossY=dFdy(-vViewPosition),mossR1=cross(mossY,mossN),mossR2=cross(mossN,mossX);
 float mossDet=dot(mossX,mossR1),mossDx=dFdx(mossHeight),mossDy=dFdy(mossHeight);
 if(abs(mossDet)>1e-10)normal=normalize(abs(mossDet)*mossN-sign(mossDet)*(mossDx*mossR1+mossDy*mossR2));
`
// V2 shares the same climate/site atlas. Growth changes the chance of a
// discrete colony, never the opacity of a diffuse green film.
export function surfaceColonizationClusterPotential({humidity,moisture,shelter,density,exposure,height}){
 const base=1-smooth(.08,2.7,Math.max(0,height)),shade=1-clamp(exposure*(1-.62*shelter)*1.65),wet=smooth(.27,.70,.76*humidity+.24*moisture),closed=smooth(.24,.88,Math.max(shelter,.80*density))
 return clamp(wet*(.09+.91*shade*shade)*(.24+.76*base)*(.27+.73*closed)*1.8)
}
const colorHookCluster=`
 vec4 mh=texture2D(mossHabitat,(vMossSite.xy-mossBounds.xy)*mossBounds.zw);
 float mossBase=1.-smoothstep(.08,2.7,max(0.,vMossRest.y)),mossShade=1.-clamp(vMossSite.z*(1.-.62*mh.b)*1.65,0.,1.),mossWet=smoothstep(.27,.70,.76*mh.r+.24*mh.g),mossClosed=smoothstep(.24,.88,max(mh.b,.80*mh.a));
 float mossGrowth=clamp(mossWet*(.09+.91*mossShade*mossShade)*(.24+.76*mossBase)*(.27+.73*mossClosed)*1.8,0.,1.)*vMossSite.w;
 vec3 mp=vMossRest.xyz+vec3(4.3,1.7,3.1)*vMossRest.w;
 float grainFoot=max(max(length(dFdx(mp)),length(dFdy(mp))),.00001);
 // Three spatial scales, isotropic in canonical local position (not UV).
 // Fragments/tufts cut through the larger colony contour.
 float mossMacro=mossNoise(mp*11.5),mossMeso=mix(mossNoise(mp*39.),.5,smoothstep(.018,.055,grainFoot)),mossMicro=mix(mossNoise(mp*116.),.5,smoothstep(.004,.013,grainFoot));
 float crevice=1.-smoothstep(.045,.16,dot(diffuseColor.rgb,vec3(.2126,.7152,.0722)));
 float mossPattern=.57*mossMacro+.30*mossMeso+.13*mossMicro;
 float mossThreshold=mix(.87,.50,mossGrowth)-.060*crevice*mossGrowth;
 float mossEdge=clamp(fwidth(mossPattern)*.65,.014,.085);
 float mossCover=smoothstep(mossThreshold-mossEdge,mossThreshold+mossEdge,mossPattern);
 // Dry habitat and exposed upper wood cannot become a green veil even
 // when an isolated stochastic maximum exceeds the colony threshold.
 mossCover*=smoothstep(.035,.15,mossGrowth);
 float mossTuft=smoothstep(.32,.72,mossMeso*.57+mossMicro*.43);
 float mossCore=smoothstep(0.,.16,mossPattern-mossThreshold);
 vec3 mossColor=mix(mossDark,mossLight,clamp(.06+.49*mossTuft+.34*mossMicro+.11*mossCore,0.,1.));
 mossColor*=.72+.28*mossCore;
 diffuseColor.rgb=mix(diffuseColor.rgb,mossColor,mossCover*.94);
 // Actual surface-gradient bump from the same colony and tuft field.
 // 2–7 mm apparent tuft depth, filtered by pixel footprint.
 float mossHeight=.007*mossCover*(.22+.38*mossCore+.40*mossTuft);
`
const leafPrefix=`
uniform float mossHabitatSize;
vec4 mossTileLevel(vec2 p,float level){
 vec3 cell=level<.5?vec3(1.,65.,256.):level<1.5?vec3(260.,1.,128.):level<2.5?vec3(390.,1.,64.):vec3(390.,67.,32.);
 return textureLod(mossHabitat,vec3((cell.xy+fract(p)*cell.z)/512.,0.),0.);
}
vec4 mossTile(vec2 p,float lod){
 float l=floor(lod);return mix(mossTileLevel(p,l),mossTileLevel(p,min(3.,l+1.)),fract(lod));
}
`
const colorHookLeaf=colorHookCluster
 .replace('texture2D(mossHabitat,(vMossSite.xy-mossBounds.xy)*mossBounds.zw)','textureLod(mossHabitat,vec3((vec2(1.)+clamp((vMossSite.xy-mossBounds.xy)*mossBounds.zw,0.,1.)*mossHabitatSize)/512.,0.),0.)')
 .replace(`vec3 mossColor=mix(mossDark,mossLight,clamp(.06+.49*mossTuft+.34*mossMicro+.11*mossCore,0.,1.));
 mossColor*=.72+.28*mossCore;
 diffuseColor.rgb=mix(diffuseColor.rgb,mossColor,mossCover*.94);`,
 `vec4 leaves=vec4(.38,.42,.78,.68);
 // Triplanar in canonical rest space, weighted by geometric face normal.
 // Compute gradients outside the branch. Explicit prefiltered atlas
 // levels prevent leaf shimmer when the same tree walks through LOD.
 vec3 mossAxis=abs(cross(dFdx(mp),dFdy(mp)));
 mossAxis=pow(mossAxis/max(max(mossAxis.x,mossAxis.y),max(mossAxis.z,1e-9)),vec3(6.));mossAxis/=max(dot(mossAxis,vec3(1.)),1e-6);
 float mossLod=clamp(log2(max(1.,grainFoot*256./.12)),0.,3.),mossFine=1.-smoothstep(.015,.040,grainFoot);
 if(mossCover>.001&&mossFine>.001){
  vec3 q=mp/.12;
  leaves=mix(leaves,mossTile(q.yz,mossLod)*mossAxis.x+mossTile(q.xz,mossLod)*mossAxis.y+mossTile(q.xy,mossLod)*mossAxis.z,mossFine);
 }
 float mossLeafCover=mossCover*(.17+.83*leaves.a);
 vec3 mossColor=mix(mossDark,mossLight,clamp(leaves.g*.86+.14*mossCore,0.,1.));
 mossColor*=.49+.51*leaves.b;
 diffuseColor.rgb=mix(diffuseColor.rgb,mossColor,mossLeafCover*.97);`)
 .replace('float mossHeight=.007*mossCover*(.22+.38*mossCore+.40*mossTuft);','float mossHeight=mossCover*(.0008*mossCore+.0038*mossFine*leaves.r+.0012*leaves.a);')
export function applySurfaceColonization(material,view){
 if(!view?.uniforms)throw TypeError('Missing colonization habitat')
 const prior=material.onBeforeCompile,key=material.customProgramCacheKey.call(material)
 const evolution=!!view.uniforms.mossEvolutionField
 material.customProgramCacheKey=()=>key+'-surface-colonization-array-v4'+(evolution?'-evolution-v1':'')
 material.onBeforeCompile=function(shader,renderer){prior.call(this,shader,renderer);Object.assign(shader.uniforms,view.uniforms)
  if(!shader.vertexShader.includes('#include <begin_vertex>')||!['#include <color_fragment>','#include <metalnessmap_fragment>','#include <clearcoat_normal_fragment_begin>'].every(marker=>shader.fragmentShader.includes(marker)))throw Error('Colonization PBR shader contract changed')
  const prefix=evolution?'uniform vec4 mossEvolutionField[64];uniform vec2 mossEvolutionGrid;\n':''
  const gain=evolution?`
  vec2 mossCell=floor((owner-vec2(mossEvolutionGrid.x))*mossEvolutionGrid.y);
  if(all(greaterThanEqual(mossCell,vec2(0.)))&&all(lessThan(mossCell,vec2(16.)))){
   int mossIndex=int(mossCell.y)*16+int(mossCell.x);
   vMossSite.w=mossEvolutionField[mossIndex/4][mossIndex%4];
  }
  `:''
  shader.vertexShader=prefix+vertexPrefix+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>'+vertexHook.replace(' #endif',gain+' #endif'))
  // Structural material has actual cavities. Use its visibility instead
  // of confusing dark pigment with a sheltered crack. Same bound ORM.
  const colonization=material.aoMap?colorHookLeaf.replace(
    '1.-smoothstep(.045,.16,dot(diffuseColor.rgb,vec3(.2126,.7152,.0722)))',
    '1.-texture2D(aoMap,vAoMapUv).r'):colorHookLeaf
  const color=evolution?colonization.replace(')*vMossSite.w;',')*vMossSite.w; mossGrowth=clamp(mossGrowth,0.,1.);'):colonization
  shader.fragmentShader=fragmentPrefix+leafPrefix+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>'+color).replace('#include <metalnessmap_fragment>','roughnessFactor=mix(roughnessFactor,.91,mossCover);\n#include <metalnessmap_fragment>').replace('#include <clearcoat_normal_fragment_begin>',normalHook+'#include <clearcoat_normal_fragment_begin>')
 }
 material.needsUpdate=true
}
