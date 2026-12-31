import * as T from 'three'
import {withLayeredFog,enableLayeredAtmosphere,layeredAtmosphereEnabled,usesAngularAirlight} from './layered-fog.js'
export {enableLayeredAtmosphere} from './layered-fog.js'

// Beer-Lambert-style visibility for the engine's existing exponential
// squared distance fog. This is optical depth fog, not a fluid volume.
const participants = new WeakMap(), scopes=new WeakMap()
export const atmosphereScoped=scene=>(scopes.get(scene)??0)>0
const finite = Number.isFinite
const clamp = x=>Math.max(0,Math.min(1,x))
export function atmosphereVisibilityProfile({distance,transmittance=.02,color,horizon=1,layer=null}={}){
  if(!finite(distance)||distance<=0||!finite(transmittance)||transmittance<=0||transmittance>=1||
     !finite(horizon)||horizon<0||horizon>1||!Number.isInteger(color)||color<0||color>0xffffff)throw new RangeError('Invalid atmosphere visibility profile')
  if(layer){
    const {near,height,variation=.2,frequency=.4,far=distance*1.35,optics}=layer
    if((optics!==undefined&&!['legacy-v1','column-v1'].includes(optics))||!finite(near)||near<0||near>=distance||!finite(height)||height<=0||!finite(variation)||variation<0||variation>.45||!finite(frequency)||frequency<=0||!finite(far)||far<distance)throw new RangeError('Invalid optical fog layer')
    layer=Object.freeze({near,height,variation,frequency,far,...(optics===undefined?{}:{optics})})
  }
  return Object.freeze({distance,transmittance,color,horizon,layer,density:Math.sqrt(-Math.log(transmittance))/distance})
}
export function atmosphereTransmittance(density,distance){
  if(!finite(density)||density<0||!finite(distance)||distance<0)throw new RangeError('Invalid optical distance')
  return Math.exp(-((density*distance)**2))
}
// Register only opt-in nonstandard atmosphere participants at construction;
// no scene-wide traversal, new buffers or rendering passes each frame.
export function registerAtmosphereParticipant(owner,apply){
  if(!owner?.isObject3D||typeof apply!=='function')throw new TypeError('Invalid atmosphere participant')
  let set=null,ancestors=[]
  function detach(){
    set?.delete(apply);set=null
    for(const node of ancestors){node.removeEventListener('added',bind);node.removeEventListener('removed',bind)}
    ancestors=[]
  }
  function bind(){
    detach()
    // Streamed groups may be built before their scene exists or moved into
    // another scene. Rebind only on hierarchy changes, never on render.
    for(let node=owner;node;node=node.parent){
      if(node.isScene){
        set=participants.get(node)
        if(!set)participants.set(node,set=new Set())
        set.add(apply)
        break
      }
      ancestors.push(node)
      node.addEventListener('added',bind);node.addEventListener('removed',bind)
    }
  }
  bind()
  return detach
}
export function registerAtmosphereUniforms(scene,{mist,tint,density}){
  return registerAtmosphereParticipant(scene,state=>{
    const oldMist=mist?.value,oldDensity=density?.value,oldTint=tint?.value.clone()
    if(mist)mist.value=1-(1-oldMist)*(1-state.horizon)
    if(tint)tint.value.copy(state.color)
    if(density)density.value=Math.max(oldDensity,state.density)
    return ()=>{
      if(mist)mist.value=oldMist
      if(tint)tint.value.copy(oldTint)
      if(density)density.value=oldDensity
    }
  })
}
// Fog-independent distant silhouettes are authored as such by the game.
// Hide them only as the horizon becomes optically opaque, restoring exactly.
export function registerAtmosphereHorizon(scene,object){
  return registerAtmosphereParticipant(scene,state=>{
    const visible=object.visible,materials=Array.isArray(object.material)?object.material:[object.material]
    const opacity=materials.map(m=>m.opacity)
    for(let i=0;i<materials.length;i++)if(materials[i].transparent)materials[i].opacity=opacity[i]*(1-state.horizon)
    if(state.horizon>=.995)object.visible=false
    return ()=>{object.visible=visible;materials.forEach((m,i)=>{m.opacity=opacity[i]})}
  })
}
// Render-scoped state. Explicitly support the existing FogExp2 pipeline;
// ordinary weather and nested/transient render scopes are never persisted.
export function withAtmosphereVisibility(scene,profile,amount,render,options={}){
  if(!finite(amount)||typeof render!=='function')throw new TypeError('Invalid atmosphere render scope')
  amount=clamp(amount)
  const fog=scene.fog
  if(amount>0&&profile.layer?.optics==='column-v1'&&!usesAngularAirlight(scene))throw new RangeError('Physical atmosphere requires scene optical opt-in')
  if(!amount||!fog||(!fog.isFogExp2&&!(fog.isFog&&profile.layer)))return render({density:fog?.density??0,horizon:0,color:fog?.color})
  if(profile.layer&&!layeredAtmosphereEnabled(scene))enableLayeredAtmosphere(scene)
  const originalDensity=fog.density,originalColor=fog.color.clone(),restores=[]
  const originalFog=fog.isFogExp2?{density:originalDensity}:{near:fog.near,far:fog.far}
  const previousScope=scopes.get(scene)??0
  const density=fog.isFogExp2?T.MathUtils.lerp(originalDensity,Math.max(originalDensity,profile.density),amount):profile.density*amount
  const color=options.keepFogColor?originalColor.clone():originalColor.clone().lerp(new T.Color(profile.color),amount)
  const state={density,color,horizon:amount*profile.horizon,amount}
  try{
    scopes.set(scene,previousScope+1)
    if(fog.isFogExp2)fog.density=density
    fog.color.copy(color)
    for(const apply of participants.get(scene)??[]){
      const restore=apply(state)
      if(typeof restore==='function')restores.push(restore)
    }
    return withLayeredFog(profile,amount,originalFog,{...options,angularAirlight:options.angularAirlight??(usesAngularAirlight(scene)||profile.layer?.optics==='column-v1')},()=>render(state))
  }finally{
    try{for(let i=restores.length-1;i>=0;i--)restores[i]()}
    finally{if(fog.isFogExp2)fog.density=originalDensity;fog.color.copy(originalColor);if(previousScope)scopes.set(scene,previousScope);else scopes.delete(scene)}
  }
}
