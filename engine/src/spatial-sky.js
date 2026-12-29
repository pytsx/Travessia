// Read-only presentation of the actual meteorological field. No climate
// clock, weather selection, advection, physics or per-ray CPU simulation.
import * as T from 'three'
const clamp=x=>Math.max(0,Math.min(1,x)),mix=(a,b,t)=>a+(b-a)*t
const smooth=x=>{const t=clamp(x);return t*t*(3-2*t)}
export function defineSpatialSky(value){
  if(!value||Object.getPrototypeOf(value)!==Object.prototype||Object.keys(value).length!==3||value.version!==1||
    !Array.isArray(value.layers)||value.layers.length!==2||value.layers.some(l=>!l||Object.getPrototypeOf(l)!==Object.prototype||Object.keys(l).length!==2||!Number.isFinite(l.height)||l.height<20||l.height>120||!Number.isFinite(l.speed)||l.speed<=0||l.speed>2)||value.layers[1].height-value.layers[0].height<15||
    !Number.isFinite(value.edgeCells)||value.edgeCells<1||value.edgeCells>4)throw RangeError('Invalid spatial sky profile')
  return Object.freeze({version:1,layers:Object.freeze(value.layers.map(l=>Object.freeze({...l}))),edgeCells:value.edgeCells})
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
