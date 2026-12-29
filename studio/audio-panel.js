import {terrainDocumentBounds} from './terrain-profile.js'
// Pure authoring operations. A world host supplies current target capabilities;
// no simulated or synthetic contacts originate in this editor.
import {emptyStudioAudio,studioAudioAssetIds,validateStudioAudio} from './audio-scene.js'
import {validateStudioOperations} from './operations-authoring.js'
import {operationPresentationTargets} from './operation-presentation.js'

const fail=message=>{throw RangeError(message)}
const assetSeconds=Object.freeze({noise:3,bell:1.5})
const eventTypes=['push','contact','operation']
export const audioAssetLabels=Object.freeze({noise:'Ruído local',bell:'Sinal sonoro local'})

// Exact current document eligibility: dynamic solid E/push or actual solid
// projectile contact, never inferred from visual geometry or editor proximity.
export function studioAudioBindings(doc){
  const large=doc.terrainProfile===undefined&&doc.worldSize===256,staticOnly=large&&!doc.entities.some(e=>e.kind==='ball'||e.dynamic===true)
  const authoredPushes=doc.operations?new Set(doc.operations.targets.filter(t=>t.actionId==='push').map(t=>t.entityId)):null
  const physical=staticOnly?[]:doc.entities.filter(e=>e.solid).map(e=>({
    id:String(e.id),label:'Objeto #'+e.id, triggers:['contact',...((e.kind==='ball'||e.kind==='block'&&e.dynamic===true)&&
      (!authoredPushes||authoredPushes.has(e.id))?['push']:[])]
  }))
  const operations=operationPresentationTargets(validateStudioOperations(doc))
  return {staticOnly,extent:terrainDocumentBounds(doc).playable,targets:[...physical,...operations]}
}
export function validateStudioAudioBindings(recipe,{targets=[],staticOnly=false,extent}={}){
  const result=validateStudioAudio(recipe??emptyStudioAudio,studioAudioAssetIds)
  const allowed=new Map(targets.map(t=>[String(t.id),new Set(t.triggers)]))
  for(const c of result.cues)if(!c.loop&&c.offset+c.duration>assetSeconds[c.asset]+1e-6)
    fail('O trecho excede a duração do som local.')
  for(const e of result.emitters){
    if(extent!==undefined&&(Math.abs(e.position.x)>extent||Math.abs(e.position.z)>extent))fail('Emissor fora do mundo atual.')
    if(!eventTypes.includes(e.trigger))continue
    if(staticOnly&&e.trigger!=='operation')fail('Esta cena estática não executa eventos físicos.')
    if(!allowed.get(e.target)?.has(e.trigger))fail('O alvo não autoriza este evento aceito.')
  }
  return result
}
function nextId(items,prefix){
  const ids=new Set(items.map(x=>x.id))
  for(let i=1;i<=items.length+1;i++)if(!ids.has(prefix+'-'+i))return prefix+'-'+i
}

// Mutations are transactional, validate before host history commit, never
// silently discard bound emitters or turn a world event into a manual cue.
export function editStudioAudio(recipe,operation,ports={}){
  const data=validateStudioAudio(recipe??emptyStudioAudio,studioAudioAssetIds)
  const cue=id=>data.cues.find(c=>c.id===id)
  const emitter=id=>data.emitters.find(e=>e.id===id)
  let selected
  switch(operation.type){
    case 'add-cue':{
      const loop=operation.loop===true
      selected=nextId(data.cues,'som')
      data.cues.push({id:selected,asset:'noise',category:loop?'ambience':'effects',priority:2,gain:.35,
        rate:1,reference:4,cutoff:loop?700:4000,loop,anchor:'world',...(loop?{}:{offset:0,duration:.25})})
      break
    }
    case 'cue':{
      const c=cue(operation.id)
      if(!c)fail('Som não encontrado.')
      if(!['asset','category','priority','gain','rate','reference','cutoff','anchor','offset','duration'].includes(operation.field))fail('Campo de som inválido.')
      c[operation.field]=operation.value
      if(operation.field==='asset'&&!c.loop&&Object.hasOwn(assetSeconds,c.asset)){
        // Changing asset is an explicit action: fit the existing slice to the
        // shorter trusted asset. Other edits never clamp invalid input.
        c.offset=Math.min(c.offset,assetSeconds[c.asset]-.03)
        c.duration=Math.min(c.duration,assetSeconds[c.asset]-c.offset)
      }
      selected=c.id;break
    }
    case 'remove-cue':
      if(!cue(operation.id))fail('Som não encontrado.')
      if(data.emitters.some(e=>e.cue===operation.id))fail('Remova os emissores vinculados antes de remover o som.')
      data.cues=data.cues.filter(c=>c.id!==operation.id);break
    case 'add-emitter':{
      const c=cue(operation.cue)
      if(!c)fail('Selecione um som.')
      selected=nextId(data.emitters,'emissor')
      const p=operation.position??{x:0,y:0,z:0}
      data.emitters.push({id:selected,cue:c.id,trigger:c.loop?'zone':'manual',position:{x:p.x,y:p.y,z:p.z},...(c.loop?{radius:8}:{})})
      break
    }
    case 'emitter':{
      const e=emitter(operation.id)
      if(!e)fail('Emissor não encontrado.')
      const f=operation.field
      if(f==='trigger'){
        if(cue(e.cue).loop)fail('Uma zona só usa som em repetição.')
        e.trigger=operation.value
        if(eventTypes.includes(e.trigger)){
          const target=ports.targets?.find(t=>t.triggers.includes(e.trigger))
          if(!target)fail('Nenhum alvo autoriza este evento.')
          e.target=String(target.id)
        }else delete e.target
      }else if(f==='target'||f==='radius')e[f]=operation.value
      else if(['x','y','z'].includes(f))e.position[f]=operation.value
      else fail('Campo de emissor inválido.')
      selected=e.id;break
    }
    case 'remove-emitter':
      if(!emitter(operation.id))fail('Emissor não encontrado.')
      data.emitters=data.emitters.filter(e=>e.id!==operation.id);break
    default:fail('Operação de áudio desconhecida.')
  }
  return {recipe:validateStudioAudioBindings(data,ports),selected}
}
