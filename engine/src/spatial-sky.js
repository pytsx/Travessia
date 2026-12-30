// Read-only presentation of the actual meteorological field. No climate
// clock, weather selection, advection, physics or per-ray CPU simulation.
import * as T from 'three'
const clamp=x=>Math.max(0,Math.min(1,x)),mix=(a,b,t)=>a+(b-a)*t
const smooth=x=>{const t=clamp(x);return t*t*(3-2*t)}
// Reuse the engine quality tiers (0–2); explicit cloud preference is
// separate from physical weather: 0 legacy, 1 economical, 2 auto, 3 high.
// A stored valid choice is always honored; only missing/invalid values use
// this default. The old settings writer persisted implicit and chosen 1 alike.
export const DEFAULT_CLOUD_PREFERENCE=0
export function resolveCloudDetail(quality,preference=DEFAULT_CLOUD_PREFERENCE){
 if(!Number.isInteger(quality)||quality<0||quality>2||!Number.isInteger(preference)||preference<0||preference>3)throw RangeError('Invalid cloud quality')
 return preference===2?quality+1:preference
}
// Apply the authored tier to the existing scene, only at a host-owned safe
// boundary. Sky and each water consumer share exactly these uniform objects.
// Positive-tier changes are uniform-only; crossing OFF invalidates precisely
// the existing shader variants, never the material, geometry or field lease.
export function setSceneCloudDetail(scene,detail){
 if(!Number.isInteger(detail)||detail<0||detail>3)throw RangeError('Invalid cloud detail')
 if(!scene)return false
 const skies=new Set(),waters=new Set()
 scene.traverse(o=>{for(const m of [o.material].flat())if(m?.userData.spatialSkyCloudCapability)skies.add(m);else if(m?.userData.water)waters.add(m)})
 const groups=[...skies].map(sky=>({sky,u:sky.uniforms,composition:detail>0&&sky.userData.spatialSkyCloudCapability.composition,consumers:[sky,...[...waters].filter(m=>m.uniforms.spatialSkyField===sky.uniforms.spatialSkyField)]}))
 if(groups.some(({u,consumers})=>consumers.some(m=>['spatialSkyCumulus','spatialSkyComposition','spatialSkyCumulusDetail'].some(k=>m.uniforms[k]!==u[k]))))throw Error('Spatial sky consumer uniforms must be shared')
 let changed=false
 for(const {sky,u,composition,consumers} of groups){
  for(const [k,v] of [['spatialSkyCumulus',detail?1:0],['spatialSkyComposition',composition?1:0],['spatialSkyCumulusDetail',detail]])if(u[k].value!==v){u[k].value=v;changed=true}
  for(const m of consumers){
   let recompile=false
   for(const [k,enabled] of [['SPATIAL_SKY_CUMULUS',detail>0],['SPATIAL_SKY_CUMULUS_REFLECT',detail>0&&m!==sky],['SPATIAL_SKY_COMPOSITION',composition]]){
    if(enabled&&m.defines[k]!==1){m.defines[k]=1;recompile=true}
    else if(!enabled&&Object.hasOwn(m.defines,k)){delete m.defines[k];recompile=true}
   }
   if(recompile){m.needsUpdate=true;changed=true}
  }
 }
 return changed
}
// CPU oracle of the bounded direct stellar attenuation used by the shared
// atmosphere shader. Alpha comes from each existing optical cloud column,
// not diffuse colour-strength/presentation multipliers.
export function stellarCloudTransmission(lowOpacity,highOpacity=0){
 if(![lowOpacity,highOpacity].every(x=>Number.isFinite(x)&&x>=0&&x<=1))throw RangeError('Invalid cloud opacity')
 const t=(1-lowOpacity)*(1-highOpacity);return t**8
}
// CPU reference of the presentation proxy used by both cloud shaders.
// It consumes sampled regional field values, not the observer's weather.
export function sampleCloudComposition(humidity,cloud,weather,edge=1){
 const [rain,storm]=[weather?.rain,weather?.storm]
 if(![humidity,cloud,rain,storm,edge].every(x=>Number.isFinite(x)&&x>=0&&x<=1))throw RangeError('Invalid cloud composition sample')
 const regional=mix(.38,.12+.70*smooth((humidity-.25)/.55)*smooth((cloud-.18)/.64),edge)
 const convection=clamp(regional+.48*storm+.20*rain)
 const scattered=1-smooth((convection-.20)/.76)
 const stratus=mix(.18+.68*scattered,.74,smooth(Math.max(storm,rain*.72)))
 return Object.freeze({convection,stratus,convectiveOccupancy:mix(.58,1,convection)})
}
export function defineSpatialSky(value){
  if(!value||Object.getPrototypeOf(value)!==Object.prototype||Object.keys(value).some(key=>!['version','layers','edgeCells','cumulus','composition'].includes(key))||
    (Object.hasOwn(value,'cumulus')&&typeof value.cumulus!=='boolean')||(Object.hasOwn(value,'composition')&&(typeof value.composition!=='boolean'||value.cumulus!==true))||value.version!==1||
    !Array.isArray(value.layers)||value.layers.length!==2||value.layers.some(l=>!l||Object.getPrototypeOf(l)!==Object.prototype||Object.keys(l).length!==2||!Number.isFinite(l.height)||l.height<20||l.height>120||!Number.isFinite(l.speed)||l.speed<=0||l.speed>2)||value.layers[1].height-value.layers[0].height<15||
    !Number.isFinite(value.edgeCells)||value.edgeCells<1||value.edgeCells>4)throw RangeError('Invalid spatial sky profile')
  return Object.freeze({version:1,layers:Object.freeze(value.layers.map(l=>Object.freeze({...l}))),edgeCells:value.edgeCells,...(Object.hasOwn(value,'cumulus')?{cumulus:value.cumulus}:{}),...(Object.hasOwn(value,'composition')?{composition:value.composition}:{})})
}
function sampleEnvelope(humidity,cloud,envelope){
 const [rain,fog,storm,weight]=envelope,wet=smooth((humidity-.40)/.28),veil=smooth((humidity-.22)/.55)
 const r=rain*mix(1,wet,weight),f=fog*mix(1,veil,weight),s=storm*mix(1,wet,weight)
 return {rain:r,fog:f,storm:s,cloud:clamp(r*.69+f*.48+s*.15+weight*.18*cloud)}
}
export function sampleDirectionalWeather(humidity,cloud,source){
 const a=sampleEnvelope(humidity,cloud,source.from),b=sampleEnvelope(humidity,cloud,source.to),k=source.mix
 return Object.fromEntries(Object.keys(a).map(key=>[key,mix(a[key],b[key],k)]))
}
// At the resident map edge we fade to the base authored envelope, never
// claim or invent a storm front in unsampled distant sky.
export function projectCloudRay(origin,direction,height,field,edgeCells){
 const [x,y,z]=origin,[dx,dy,dz]=direction
 if(![x,y,z,dx,dy,dz,height].every(Number.isFinite)||dy<=0||height<=y)return {position:[x,z],weight:0}
 const t=(height-y)/dy,px=x+dx*t,pz=z+dz*t,edge=Math.min(px-field.min,field.max-px,pz-field.min,field.max-pz)
 return {position:[px,pz],weight:smooth(edge/(field.cell*edgeCells))}
}
export function blendSkyFields(from,to,field,fraction){
 if(!from||!to||!field?.skyImage||!Number.isFinite(fraction)||fraction<0||fraction>1)return null
 return {field,from:from.from,to:to.from,mix:fraction}
}
export function createSpatialSkyMap(size=32){
 if(!Number.isInteger(size)||size<4||size>64)throw RangeError('Invalid spatial sky field dimensions')
 const data=new Uint8Array(size*size*4),texture=new T.DataTexture(data,size,size,T.RGBAFormat)
 texture.minFilter=texture.magFilter=T.LinearFilter;texture.generateMipmaps=false;texture.needsUpdate=true
 const enabled={value:0},bounds={value:new T.Vector3()},blend={value:0},envelopeA={value:new T.Vector4()},envelopeB={value:new T.Vector4()},envelopeMix={value:0},advection={value:new T.Vector2()},origin={value:new T.Vector2()},noiseOffset={value:0},time={value:0}
 let previous,revision=-1,disposed=false
 const validEnvelope=value=>value?.length===4&&Number.isFinite(value[0])&&value[0]>=0&&value[0]<=1&&Number.isFinite(value[1])&&value[1]>=0&&value[1]<=1&&Number.isFinite(value[2])&&value[2]>=0&&value[2]<=1&&Number.isFinite(value[3])&&value[3]>=0&&value[3]<=1
 const uniforms={spatialSkyField:{value:texture},spatialSkyEnabled:enabled,spatialSkyBounds:bounds,spatialSkyBlend:blend,spatialSkyEnvelopeA:envelopeA,spatialSkyEnvelopeB:envelopeB,spatialSkyEnvelopeMix:envelopeMix,spatialSkyAdvection:advection,spatialSkyOrigin:origin,spatialSkyNoiseOffset:noiseOffset,spatialSkyTime:time}
 return Object.freeze({uniforms,update(source){
  if(disposed)throw Error('Disposed spatial sky field')
  if(!source){enabled.value=0;return}
  const f=source.field;if(f.size!==size||f.skyImage?.length!==data.length||!validEnvelope(source.from)||!validEnvelope(source.to)||!Number.isFinite(source.mix)||source.mix<0||source.mix>1)throw RangeError('Invalid spatial sky source')
  if(previous!==f||revision!==f.revision){data.set(f.skyImage);texture.needsUpdate=true;previous=f;revision=f.revision;bounds.value.set(f.min,1/(f.cell*f.size),.5/f.size);origin.value.set(f.originX,f.originZ);noiseOffset.value=f.skyNoiseOffset}
  blend.value=f.blend;envelopeA.value.fromArray(source.from);envelopeB.value.fromArray(source.to);envelopeMix.value=source.mix;advection.value.fromArray(f.advection);time.value=f.fieldTime
  // Forced modes retain the same two world-space layers; their zero
  // envelope weights make formation uniform instead of snapping geometry.
  enabled.value=1
 },dispose(){if(disposed)return;disposed=true;enabled.value=0;texture.dispose()}})
}
