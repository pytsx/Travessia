// Ordinary authored braziers: remove the marked camera billboard without
// changing its source life/visibility lease. Existing native light alone
// illuminates the scene through the bounded, smooth spatial slot allocator.
import {PointLight} from '@travessia/engine/three'
const original=Object.freeze({id:'original',halo:true,range:8,decay:1.7,gain:1})
const clear=Object.freeze({...original,id:'clear',halo:false})
// Match #411 direct-light energy at 3m; extend only the smooth range.
const range=14,gain=.92*((1-(3/10)**4)/(1-(3/range)**4))**2
const diffuse=Object.freeze({id:'diffuse',halo:false,range,decay:1.7,gain})
export function authoredTorchPresentation(search,test=typeof __TEST__!=='undefined'&&__TEST__){
 if(test){const value=new URLSearchParams(search??globalThis.location?.search).get('torchPresentation');if(value==='original')return original;if(value==='clear')return clear}
 return diffuse
}
export function applyAuthoredTorchHalo(halo,profile=diffuse){
 // Keep the object visible and parented for authored weather and smoke
 // visibility ownership. Three skips only the transparent Sprite draw.
 if(!halo?.isSprite||!halo.material?.isSpriteMaterial)throw TypeError('Authored torch halo')
 halo.material.visible=profile.halo;return halo
}
export function authoredTorchIntensity(value,profile=diffuse,sourceGain=1){return value*profile.gain*sourceGain}
export function createAuthoredTorchLight(color,profile=diffuse){return new PointLight(color,authoredTorchIntensity(13,profile),profile.range,profile.decay)}
