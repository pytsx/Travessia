import * as T from 'three'
import {configureHDRFogComposition} from './layered-fog.js'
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
  if(density!=null){if(!finite(density)||density<=0)throw new RangeError('Invalid exponential atmosphere');scene.fog=new T.FogExp2(spec.color,density)}
  else{if(!finite(near)||near<0||!finite(far)||far<=near)throw new RangeError('Invalid linear atmosphere');scene.fog=new T.Fog(spec.color,near,far)}
  if(layer){
    const {height,variation=.08,frequency=.05,strength=.75,clear=0}=layer
    if(!finite(height)||height<=0||!finite(variation)||variation<0||variation>.45||!finite(frequency)||frequency<=0||!finite(strength)||strength<0||strength>1||!finite(clear)||clear<0)throw new RangeError('Invalid atmosphere layer policy')
    enableLayeredAtmosphere(scene)
    scenes.set(scene,{policy:Object.freeze({height,variation,frequency,strength,clear}),heightOrigin:0,time:0,worldOffset:[0,0,0],envelope:null})
  }else scenes.delete(scene)
  configureHDRFogComposition(scene,hdrFogComposition)
  return scene.fog
}
export function updateSceneAtmosphere(scene,{color,density,near,far,heightOrigin,time,worldOffset}={}){
  const fog=scene.fog,state=scenes.get(scene)
  if(!fog)return
  if(color!==undefined)fog.color.set(color)
  if(density!==undefined){if(!fog.isFogExp2||!finite(density)||density<=0)throw new RangeError('Invalid atmosphere density');fog.density=density}
  if(near!==undefined||far!==undefined){
    const n=near??fog.near,f=far??fog.far
    if(!fog.isFog||!finite(n)||n<0||!finite(f)||f<=n)throw new RangeError('Invalid atmosphere range')
    fog.near=n;fog.far=f
  }
  if(state){if(heightOrigin!==undefined&&finite(heightOrigin))state.heightOrigin=heightOrigin;if(time!==undefined&&finite(time))state.time=time;if(worldOffset!==undefined){if(worldOffset.length!==3||!worldOffset.every(finite))throw new RangeError('Invalid atmosphere world offset');state.worldOffset=[...worldOffset]}}
}
// Optional temporary context (bridge, cinematic, etc.), never stored in save.
export function setSceneAtmosphereEnvelope(scene,profile,amount,options={}){
  const state=scenes.get(scene)
  if(!state)return
  if(!finite(amount)||(amount>0&&!profile?.layer))throw new RangeError('Invalid atmosphere envelope')
  state.envelope=amount>0?{profile,amount:clamp(amount),options}:null
}
function baseProfile(fog,policy){
  // Exponential weather retains its calibrated 1.5% optical distance; linear
  // scenes preserve the native clear band and end of their visibility range.
  const isExp=fog.isFogExp2,transmittance=isExp?.015:.216
  const near=isExp?Math.min(policy.clear,.25/fog.density):fog.near
  const distance=isExp?Math.sqrt(-Math.log(transmittance))/fog.density:near+.70*(fog.far-near)
  return atmosphereVisibilityProfile({distance,transmittance,color:fog.color.getHex(),horizon:0,
    layer:{near,height:policy.height,variation:policy.variation,frequency:policy.frequency,far:isExp?distance*1.35:fog.far}})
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
export function renderSceneAtmosphere(scene,render){
  const state=scenes.get(scene)
  if(!state||atmosphereScoped(scene)||!scene.fog)return render()
  const {policy,envelope:e,heightOrigin,time,worldOffset}=state,base=baseProfile(scene.fog,policy)
  if(!e)return withAtmosphereVisibility(scene,base,policy.strength,render,{heightOrigin,time,worldOffset,keepFogColor:true})
  const profile=blend(base,e.profile,e.amount),strength=T.MathUtils.lerp(policy.strength,1,e.amount)
  return withAtmosphereVisibility(scene,profile,strength,render,{heightOrigin,time,worldOffset,...e.options})
}
