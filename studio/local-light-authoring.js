// Optional v1 authored local lights. World positions use the existing terrain
// field; anchor IDs refer to an existing static visual entity, not a collider.
import {defineLocalLights} from '@travessia/engine/local-lights'
export function validateStudioLocalLights(doc,extent){
 const value=doc?.localLights
 if(value===undefined)return undefined
 if(!Number.isFinite(extent)||extent<=0||!Array.isArray(doc.entities))throw Error('Invalid light authoring world')
 const profile=defineLocalLights(value),entities=new Map(doc.entities.map(e=>[String(e.id),e]))
 for(const light of profile.lights){
  const {x,y,z}=light.position
  if(light.anchor===undefined){
   if(Math.abs(x)>extent||Math.abs(z)>extent||y<0||y>16)throw Error('Luz fora do terreno jogável ou altura permitida.')
  }else{
   const e=entities.get(light.anchor)
   if(!e||!['block','glb','platform'].includes(e.kind)||(e.dynamic===true||e.wind===true)||[x,y,z].some(v=>Math.abs(v)>12))throw Error('Luz exige um objeto visual estático existente e deslocamento local limitado.')
  }
 }
 return profile
}
// No host-specific shader or physics. Free-standing y is terrain-relative;
// anchored translation/rotation/scale are the actual visual parent's local
// transform, resolved by the existing scene graph after its objects mount.
export function compileStudioLocalLights(doc,extent,field){
 const profile=validateStudioLocalLights(doc,extent)
 if(profile===undefined)return undefined
 if(typeof field?.height!=='function')throw TypeError('Missing authored terrain field')
 return defineLocalLights({version:1,lights:profile.lights.map(l=>l.anchor!==undefined?l:{...l,position:{...l.position,y:l.position.y+field.height(l.position.x,l.position.z)}})})
}
