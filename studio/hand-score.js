// Form adapter only. Pose data, masks, timing and sampling belong to the engine.
import { createNativeHandCatalog, handChannels } from '@travessia/engine/hand-poses'

const profiles = {man:createNativeHandCatalog('man'),woman:createNativeHandCatalog('woman')}
export const library = profiles.man
export const initial = {model:'man', primary:'join-palms', next:'', layer:'', joint:'',
  duration:1.6, transition:.35, speed:1, amplitude:1, priority:2, start:.5}
const bounds = {duration:[.3,10], transition:[.1,3], speed:[.25,3], amplitude:[0,1],
  priority:[1,10], start:[0,.85]}
export function compatible(name) {
  const signature=gesture=>JSON.stringify(gesture.mask)
  const mask=signature(library.gestures[name])
  return Object.keys(library.gestures).filter(key=>signature(library.gestures[key])===mask)
}
export function score(doc) {
  if (!doc || typeof doc!=='object'||Object.keys(doc).length!==Object.keys(initial).length||
      Object.keys(initial).some(k=>!Object.hasOwn(doc,k)||typeof doc[k]!==typeof initial[k])||
      !Object.hasOwn(profiles,doc.model)||!Object.hasOwn(library.gestures,doc.primary)||
      (doc.next&&!compatible(doc.primary).includes(doc.next))||
      (doc.layer&&!Object.hasOwn(library.gestures,doc.layer))||
      (doc.joint&&(!doc.layer||!handChannels.digits.includes(doc.joint)))||
      !Number.isInteger(doc.priority)||
      Object.entries(bounds).some(([k,[lo,hi]])=>!Number.isFinite(doc[k])||doc[k]<lo||doc[k]>hi))
    throw Error('Configuração de gestos inválida.')
  const {primary, next, layer, joint, duration, transition, priority, speed, amplitude}=doc
  const catalog=profiles[doc.model]
  const base=catalog.gestures[primary]
  const segments=[{gesture:primary,duration}]
  if(next)segments.push({gesture:next,duration,transition})
  const total=next?duration*2+transition:duration
  const tracks=[{id:'base',priority:0,segments}]
  // Frame otherwise invisible digit-only poses in front of the 1P camera.
  // These support tracks are explicit in the export, with lower priority.
  const sides=new Set(base.hands)
  if(layer){
    const overlay=catalog.gestures[layer]
    const offset=total*doc.start, length=total-offset
    overlay.hands.forEach(s=>sides.add(s))
    let gesture=layer
    if(joint){
      if(overlay.hands.some(s=>!overlay.mask[s].includes(joint)))throw Error('Junta fora da máscara.')
      gesture={...overlay,mask:Object.fromEntries(overlay.hands.map(s=>[s,[joint]])),
        phases:overlay.phases.map(f=>({at:f.at,hands:Object.fromEntries(
          overlay.hands.map(s=>[s,{pose:f.hands[s].pose}]))}))}
    }
    tracks.push({id:'detail',priority,offset,fadeIn:Math.min(.25,length*.3),
      segments:[{gesture,duration:length}]})
  }
  for(const side of sides){
    const mask=base.mask[side]??[]
    if(!mask.includes('wrist'))tracks.push({id:'support-'+side,priority:-2,
      segments:[{gesture:'present-'+side,duration:total}]})
    if(!handChannels.digits.every(j=>mask.includes(j))){
      const rest = (primary.startsWith('extend-')&&!primary.startsWith('extend-thumb'))||primary==='raise-indices'?'fist':'relaxed'
      // For isolated curls, support the resting thumb outside the index path.
      const gesture=primary.startsWith('curl-index-')||primary.startsWith('curl-pinky-')?{
        hands:[side],phases:[0,1].map(at=>({at,hands:{[side]:{pose:'flat'}}})),
      }:rest+'-'+side
      tracks.push({id:'rest-'+side,priority:-1,segments:[{gesture,duration:total}]})
    }
  }
  const focus=sides.size===2?0:sides.has('l')?.155:-.155
  return {catalog,config:{speed,amplitude,tracks},focus}
}
export const codec={load(doc){score(doc);return structuredClone(doc)},validate:score}
