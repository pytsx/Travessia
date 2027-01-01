import * as T from 'three'
import {configureHDRFogComposition,configureAtmosphereOptics,layerFogUniforms,withLayeredFog} from './layered-fog.js'
import { atmosphereScoped, atmosphereVisibilityProfile, withAtmosphereVisibility, enableLayeredAtmosphere } from './atmosphere-visibility.js'

const scenes=new WeakMap()
const finite=Number.isFinite
const clamp=x=>Math.max(0,Math.min(1,x))
// Native fog remains the canonical weather state. A layer policy adds optical
// height/variation while matching the authored visibility of each scene.
export function configureSceneAtmosphere(scene,spec){
  if(!scene?.isScene||!spec||!Number.isInteger(spec.color)||spec.color<0||spec.color>0xffffff)throw new TypeError('Invalid scene atmosphere')
  const {density,near,far,layer,hdrFogComposition='linear'}=spec
  if(!['linear','display'].includes(hdrFogComposition))throw new TypeError('Invalid HDR fog composition')
  let fog
  if(density!=null){if(!finite(density)||density<=0)throw new RangeError('Invalid exponential atmosphere');fog=new T.FogExp2(spec.color,density)}
  else{if(!finite(near)||near<0||!finite(far)||far<=near)throw new RangeError('Invalid linear atmosphere');fog=new T.Fog(spec.color,near,far)}
  let policy
  if(layer){
    const {height,dryHeight=height,variation=.08,frequency=.05,strength=.75,clear=0,optics='legacy-v1'}=layer
    if(!['legacy-v1','column-v1'].includes(optics)||!finite(height)||height<=0||!finite(dryHeight)||dryHeight<=0||dryHeight>height||!finite(variation)||variation<0||variation>.45||!finite(frequency)||frequency<=0||!finite(strength)||strength<0||strength>1||!finite(clear)||clear<0)throw new RangeError('Invalid atmosphere layer policy')
    policy=Object.freeze({height,dryHeight,variation,frequency,strength,clear,optics})
  }
  // Native fog and its layer policy are admitted as one configuration.
  scene.fog=fog
  if(policy){
    configureAtmosphereOptics(scene,policy.optics)
    enableLayeredAtmosphere(scene)
    scenes.set(scene,{policy,fogAmount:0,heightOrigin:0,time:0,worldOffset:[0,0,0],envelope:null})
  }else{scenes.delete(scene);configureAtmosphereOptics(scene,'legacy-v1')}
  configureHDRFogComposition(scene,hdrFogComposition)
  return fog
}
export function updateSceneAtmosphere(scene,{color,density,near,far,heightOrigin,time,worldOffset,fogAmount}={}){
  const fog=scene.fog,state=scenes.get(scene)
  if(!fog)return
  if(fogAmount!==undefined&&(!finite(fogAmount)||fogAmount<0||fogAmount>1))throw new RangeError('Invalid atmospheric fog amount')
  // Validate the whole observation before changing the native fog or its
  // persistent optical field. Rejected updates must not leave a mixed scene.
  if(density!==undefined&&(!fog.isFogExp2||!finite(density)||density<=0))throw new RangeError('Invalid atmosphere density')
  const n=near??fog.near,f=far??fog.far
  if(near!==undefined||far!==undefined){
    if(!fog.isFog||!finite(n)||n<0||!finite(f)||f<=n)throw new RangeError('Invalid atmosphere range')
  }
  let offset
  if(state&&worldOffset!==undefined){
    if(worldOffset.length!==3||!worldOffset.every(finite))throw new RangeError('Invalid atmosphere world offset')
    offset=[...worldOffset]
  }
  if(color!==undefined)fog.color.set(color)
  if(density!==undefined)fog.density=density
  if(near!==undefined||far!==undefined){fog.near=n;fog.far=f}
  if(state){if(fogAmount!==undefined)state.fogAmount=fogAmount;if(heightOrigin!==undefined&&finite(heightOrigin))state.heightOrigin=heightOrigin;if(time!==undefined&&finite(time))state.time=time;if(offset)state.worldOffset=offset}
}
// Optional temporary context (bridge, cinematic, etc.), never stored in save.
export function setSceneAtmosphereEnvelope(scene,profile,amount,options={}){
  const state=scenes.get(scene)
  if(!state)return
  if(!finite(amount)||(amount>0&&!profile?.layer)||(amount>0&&profile.layer.optics==='column-v1'&&state.policy.optics!=='column-v1'))throw new RangeError('Invalid atmosphere envelope')
  state.envelope=amount>0?{profile,amount:clamp(amount),options}:null
}
// Authored dry aerosol and saturated mist boundary-layer thicknesses.
// The existing spatial weather fog amount is the independent driver;
// do not derive height from view direction, map ID, clock or camera distance.
export function atmosphericLayerHeight(dryHeight,wetHeight,fogAmount){
 if(![dryHeight,wetHeight,fogAmount].every(finite)||dryHeight<=0||wetHeight<dryHeight||fogAmount<0||fogAmount>1)throw new RangeError('Invalid boundary layer profile')
 return T.MathUtils.lerp(dryHeight,wetHeight,T.MathUtils.smoothstep(fogAmount,0,1))
}
function baseProfile(fog,policy,fogAmount){
  // Exponential weather retains its calibrated 1.5% optical distance; linear
  // scenes preserve the native clear band and end of their visibility range.
  const isExp=fog.isFogExp2,transmittance=isExp?.015:.216
  const near=isExp?Math.min(policy.clear,.25/fog.density):fog.near
  const distance=isExp?Math.sqrt(-Math.log(transmittance))/fog.density:near+.70*(fog.far-near)
  return atmosphereVisibilityProfile({distance,transmittance,color:fog.color.getHex(),horizon:0,
    layer:{near,height:atmosphericLayerHeight(policy.dryHeight,policy.height,fogAmount),variation:policy.variation,frequency:policy.frequency,far:isExp?distance*1.35:fog.far,optics:policy.optics}})
}
// Preserve the persistent optical curve at amount=0 and transition density
// rather than metres linearly. No sudden swap to native baseline mid-fade.
function blend(base,target,mix){
  const lerp=T.MathUtils.lerp,near=lerp(base.layer.near,target.layer.near,mix),transmittance=lerp(base.transmittance,target.transmittance,mix)
  const a=Math.sqrt(-Math.log(base.transmittance))/(base.distance-base.layer.near),b=Math.sqrt(-Math.log(target.transmittance))/(target.distance-target.layer.near)
  const distance=near+Math.sqrt(-Math.log(transmittance))/lerp(a,b,mix)
  return atmosphereVisibilityProfile({distance,transmittance,color:new T.Color(base.color).lerp(new T.Color(target.color),mix).getHex(),horizon:target.horizon*mix,
    layer:{near,height:lerp(base.layer.height,target.layer.height,mix),variation:lerp(base.layer.variation,target.layer.variation,mix),frequency:lerp(base.layer.frequency,target.layer.frequency,mix),far:Math.max(distance,lerp(base.layer.far,target.layer.far,mix))}})
}
export function sceneAtmosphereDensity(scene){
  const fog=scene.fog,state=scenes.get(scene),e=state?.envelope
  if(!fog?.isFogExp2)return 0
  return e?T.MathUtils.lerp(fog.density,Math.max(fog.density,e.profile.density),e.amount):fog.density
}
// A native draw nested in a different layered world must not inherit its
// uniforms through material reuse. Ordinary native draws need no scope work.
const nativeLayer=Object.freeze({layer:null})
function nativeAtmosphere(render){
  const shape=layerFogUniforms.layerFogShape.value,optics=layerFogUniforms.layerFogOptics.value
  if(shape.x===0&&optics.x===0&&optics.y===0)return render()
  return withLayeredFog(nativeLayer,0,null,{},render)
}
export function renderSceneAtmosphere(scene,render){
  const state=scenes.get(scene)
  if(atmosphereScoped(scene))return render()
  if(!state||!scene.fog)return nativeAtmosphere(render)
  const {policy,envelope:e,heightOrigin,time,worldOffset,fogAmount}=state,base=baseProfile(scene.fog,policy,fogAmount)
  if(!e){
    const options={heightOrigin,time,worldOffset,keepFogColor:true}
    if(policy.strength===0)return nativeAtmosphere(()=>withAtmosphereVisibility(scene,base,0,render,options))
    return withAtmosphereVisibility(scene,base,policy.strength,render,options)
  }
  const profile=blend(base,e.profile,e.amount),strength=T.MathUtils.lerp(policy.strength,1,e.amount)
  // The legacy local visibility envelope has authority over terminal
  // concealment at full strength. Crossfade optics only while the
  // authored transition itself is partial, not on a map/time switch.
  const from=base.layer.optics==='column-v1'?1:0,to=e.profile.layer.optics==='column-v1'?1:0
  return withAtmosphereVisibility(scene,profile,strength,render,{heightOrigin,time,worldOffset,...e.options,columnMix:T.MathUtils.lerp(from,to,e.amount)})
}
