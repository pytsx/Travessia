import { defineHandSequence, handChannels, standardHandCatalog } from '@travessia/engine/hand-poses'
import {library} from './hand-score.js'
import example from '../engine/examples/hand-sequence.json'
const names = {
  relaxed:'Repouso',palm:'Palma',grasp:'Segurar',point:'Apontar',fist:'Punho cerrado',
  close:'Fechar',open:'Abrir',grab:'Agarrar',release:'Soltar',pinch:'Pinçar',
  present:'Apresentar a mão',turn:'Girar o punho','palm-up':'Palma para cima','palm-down':'Palma para baixo',
  'palms-apart':'Palmas afastadas','palms-approach':'Palmas próximas','raise-indices':'Estender indicadores',
  'bring-together':'Aproximar','move-apart':'Afastar','join-palms':'Unir palmas',
  'separate-palms':'Separar palmas','touch-indices':'Tocar pontas dos indicadores',
  'cross-indices':'Cruzar indicadores',interlace:'Entrelaçar dedos',disentangle:'Soltar entrelaçamento',
  'lift-woven-indices':'Elevar indicadores entrelaçados',
}
const digits={index:'indicador',middle:'médio',ring:'anelar',pinky:'mínimo',thumb:'polegar'}
function label(id){
  const stem=id.replace(/-[lr]$/,'')
  const [verb,digit]=stem.split('-')
  return (names[stem]??((verb==='extend'?'Esticar ':'Curvar ')+digits[digit]))+
    (stem===id?'':id.endsWith('-l')?' · E':' · D')
}
export {digits, label, example}
export const catalogFor = doc=>doc.catalogVersion===standardHandCatalog.version ? standardHandCatalog : library
export const clipTitle = c => c.pose ?? label(c.gesture).split(' · ')[0]
export const full = (doc,c) => {
  if(c.pose) return handChannels.digits
  const g=catalogFor(doc).gestures[c.gesture]
  return g.mask[g.hands[0]]
}
export const channels = (doc,c)=>c.mask ? handChannels.all.filter(key=>
  c.mask.includes(key)||c.mask.includes(key.split('-')[0])) : full(doc,c)
export const codec = {
  load:defineHandSequence,
  validate(doc) {
    if(doc.clips.length) return defineHandSequence(doc)
    // A blank workspace is an editor state only. It cannot be exported.
    defineHandSequence({...doc,clips:[{...example.clips[0],gesture:'palm-l'}],markers:[]})
  },
}
export function nextId(base,items) {
  let i=1
  while(items.some(c=>c.id===base+'-'+i)) i++
  return base+'-'+i
}
export function addClip(doc,source,start) {
  const catalog=catalogFor(doc)
  const g=catalog.gestures[source.gesture]
  const hand=g?.hands.length===1 ? g.hands[0] : 'both'
  const duration=1.6
  const insert=(ref,hand,priority)=>{
    const clip={id:nextId('clip',doc.clips),...ref,hand,start,duration,priority,
      intensity:1,fadeIn:.32,fadeOut:.32,curve:'smooth',speed:1}
    doc.clips.push(clip)
    return clip
  }
  if(!doc.clips.length && catalog.gestures['present-l'] && !full(doc,source).includes('wrist'))
    insert({gesture:'present-l'},hand,-1)
  const priority=Math.max(-1,...doc.clips.filter(c=>c.start<start+duration&&c.start+c.duration/c.speed>start).map(c=>c.priority))+1
  return insert(source,hand,priority)
}
export function groups(doc) {
  const catalog=catalogFor(doc)
  const sets={'Dupla':[],'Mão':[],'Dedos':[],'Punho':[],'Minhas poses':[]}
  for(const [gesture,g] of Object.entries(catalog.gestures)) {
    const count=g.mask[g.hands[0]].length
    const category=count===1?'Punho':count<15?'Dedos':g.hands.length===2?'Dupla':'Mão'
    sets[category].push({gesture})
  }
  for(const pose of Object.keys(doc.poses)) sets['Minhas poses'].push({pose})
  return sets
}
