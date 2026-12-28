// DOM adapter only. The Lab owns the single audio context/mixer, world history,
// accepted physics events, pause/visibility lifecycle and export.
import {emptyStudioAudio} from './audio-scene.js'
import {audioAssetLabels,editStudioAudio,validateStudioAudioBindings} from './audio-panel.js'
const cueNumbers=[
  ['gain','Volume',0,1,.05],['priority','Prioridade',0,9,1],['rate','Velocidade',.25,2,.05],
  ['reference','Distância de referência (m)',.5,32,.5],['cutoff','Filtro passa-baixas (Hz)',100,16000,100],
  ['offset','Início do trecho (s)',0,8,.01],['duration','Duração do trecho (s)',.03,8,.01]
]
const acceptedLabels=Object.freeze({push:'Empurrão aceito',contact:'Contato aceito',operation:'Operação autorada aceita'})
const statuses={played:'Som emitido.',updated:'Zona ativa.',muted:'Áudio silenciado.',suspended:'Áudio suspenso.',
  missing:'Som indisponível.',failed:'Falha no áudio.',budget:'Limite de vozes atingido.',duplicate:'Evento já consumido.',
  stale:'Evento antigo descartado.',disposed:'Áudio encerrado.',ready:'Escuta ativa.',stopped:'Escuta interrompida.'}

export function mountStudioAudioPanel(container,{document:readDocument,edit,bindings,position,listen,preview,stop,mute,diagnostics,
  canEdit=()=>true}){
  if(!container?.ownerDocument||![readDocument,edit,bindings,position,listen,preview,stop,mute,diagnostics].every(f=>typeof f==='function'))
    throw TypeError('Portas de áudio do Studio inválidas.')
  const dom=container.ownerDocument
  const node=(tag,text)=>{const n=dom.createElement(tag);if(text)n.textContent=text;return n}
  const details=node('details'),summary=node('summary','Áudio espacial')
  const cueGroup=node('fieldset'),emitterGroup=node('fieldset'),actions=node('div')
  actions.className='studio-actions'
  cueGroup.append(node('legend','Sons'));emitterGroup.append(node('legend','Emissores'))
  const output=node('output','Áudio não iniciado.');output.id='lab-audio-status';output.setAttribute('aria-live','polite')
  const counts=node('output');counts.id='lab-audio-diagnostics'
  const note=node('small','Efeitos locais, separados da fala facial. A escuta exige ativação explícita; eventos físicos só em ações aceitas. Zonas usam a posição real do ouvinte.')
  details.append(summary,cueGroup,emitterGroup,actions,output,counts,note);container.append(details)
  let cueId,emitterId,closed=false,generation=0
  function select(group,label,key){
    const input=node('select');input.id='lab-audio-'+key
    const field=node('label',label);field.append(input);group.append(field);return input
  }
  function number(group,label,key,min,max,step){
    const input=node('input');input.type='number';input.id='lab-audio-'+key
    input.min=String(min);input.max=String(max);input.step=String(step)
    const field=node('label',label);field.append(input);group.append(field);return input
  }
  function button(group,label,key){
    const b=node('button',label);b.type='button';b.id='lab-audio-'+key;group.append(b);return b
  }
  function options(input,entries,selected){input.replaceChildren(...entries.map(([v,label])=>{
    const opt=node('option',label);opt.value=v;return opt
  }));input.value=selected??''}
  const cueSelect=select(cueGroup,'Som','cue'),addCue=button(cueGroup,'Novo som','add-cue'),
    addZoneCue=button(cueGroup,'Novo som de zona','add-zone-cue'),removeCue=button(cueGroup,'Remover som','remove-cue')
  const asset=select(cueGroup,'Fonte local','asset'),category=select(cueGroup,'Categoria','category'),anchor=select(cueGroup,'Âncora','anchor')
  const numbers=new Map(cueNumbers.map(([key,label,min,max,step])=>[key,number(cueGroup,label,key,min,max,step)]))
  const emitterSelect=select(emitterGroup,'Emissor','emitter'),addEmitter=button(emitterGroup,'Criar emissor na posição atual','add-emitter'),
    removeEmitter=button(emitterGroup,'Remover emissor','remove-emitter'),trigger=select(emitterGroup,'Acionamento','trigger'),target=select(emitterGroup,'Alvo autorizado','target')
  const xyz=new Map(['x','y','z'].map(k=>[k,number(emitterGroup,k.toUpperCase()+' (m)','position-'+k,-100000,100000,.25)]))
  const radius=number(emitterGroup,'Raio da zona (m)','radius',.5,64,.5)
  const start=button(actions,'Ativar escuta','listen'),test=button(actions,'Prévia do emissor','preview'),halt=button(actions,'Parar áudio','stop')
  const muted=node('input');muted.type='checkbox';muted.id='lab-audio-mute'
  const muteLabel=node('label','Silenciar efeitos');muteLabel.prepend(muted);actions.append(muteLabel)
  function report(state,message){if(closed)return;output.dataset.state=state;output.value=message??statuses[state]??'Estado de áudio indisponível.'}
  function stats(){
    if(closed)return
    const d=diagnostics()??{}
    const fields=['active','emitted','duplicate','muted','suspended','missing','failed','budget','stale','stopped']
    for(const k of fields)counts.dataset[k]=String(Number.isInteger(d[k])&&d[k]>=0?d[k]:0)
    counts.value='Vozes ativas: '+counts.dataset.active+' · Emissões: '+counts.dataset.emitted+' · Suprimidas: '+
      ['duplicate','muted','suspended','missing','failed','budget','stale'].reduce((n,k)=>n+Number(counts.dataset[k]),0)
    if(typeof d.isMuted==='boolean')muted.checked=d.isMuted
  }
  function sync(){
    if(closed)return
    const data=readDocument().audio??emptyStudioAudio
    const ports=bindings()
    cueId=data.cues.some(c=>c.id===cueId)?cueId:data.cues[0]?.id
    emitterId=data.emitters.some(e=>e.id===emitterId)?emitterId:data.emitters[0]?.id
    const c=data.cues.find(c=>c.id===cueId),e=data.emitters.find(e=>e.id===emitterId),lock=!canEdit()
    options(cueSelect,data.cues.map(c=>[c.id,c.id+' · '+(c.loop?'zona':'evento')]),cueId)
    options(asset,Object.entries(audioAssetLabels),c?.asset)
    options(category,[['effects','Efeitos'],['ambience','Ambiente'],['signal','Sinal']],c?.category)
    options(anchor,[['world','Mundo'],...(c?.loop?[]:[['listener','Ouvinte']])],c?.anchor)
    for(const [key,input] of numbers){input.value=c?.[key]??'';input.disabled=lock||!c||(c.loop&&['offset','duration'].includes(key))}
    for(const input of [asset,category,anchor,removeCue])input.disabled=lock||!c
    addCue.disabled=addZoneCue.disabled=lock||data.cues.length>=24
    addEmitter.disabled=lock||!c||data.emitters.length>=48
    options(emitterSelect,data.emitters.map(e=>[e.id,e.id+' · '+e.cue]),emitterId)
    const allowed=Object.keys(acceptedLabels).filter(k=>(!ports.staticOnly||k==='operation')&&ports.targets?.some(t=>t.triggers.includes(k)))
    const possible=e?.trigger==='zone'?[['zone','Zona']]:[['manual','Manual'],...allowed.map(k=>[k,acceptedLabels[k]])]
    options(trigger,possible,e?.trigger)
    const targets=(ports.targets??[]).filter(t=>t.triggers.includes(e?.trigger)).map(t=>[String(t.id),t.label??String(t.id)])
    options(target,targets,e?.target)
    trigger.disabled=lock||!e||e.trigger==='zone'
    target.disabled=lock||!e||!Object.hasOwn(acceptedLabels,e.trigger)
    radius.value=e?.radius??'';radius.disabled=lock||e?.trigger!=='zone'
    for(const [k,input] of xyz){input.value=e?.position[k]??'';input.disabled=lock||!e}
    removeEmitter.disabled=lock||!e
    start.disabled=!data.emitters.length;test.disabled=!e||e.trigger==='zone'
    stats()
  }
  function invalidate(){generation++;stop();report('stopped');sync()}
  function commit(operation){
    try{
      if(!canEdit())throw Error('Finalize a operação atual antes de editar o áudio.')
      const {recipe,selected}=editStudioAudio(readDocument().audio,operation,bindings())
      edit(doc=>{doc.audio=structuredClone(recipe)})
      if(operation.type==='add-cue'||operation.type==='cue')cueId=selected
      if(operation.type==='add-emitter'||operation.type==='emitter')emitterId=selected
      invalidate()
    }catch(error){sync();report('error',String(error.message))}
  }
  cueSelect.onchange=()=>{cueId=cueSelect.value;sync()}
  emitterSelect.onchange=()=>{emitterId=emitterSelect.value;sync()}
  addCue.onclick=()=>commit({type:'add-cue'});addZoneCue.onclick=()=>commit({type:'add-cue',loop:true})
  removeCue.onclick=()=>commit({type:'remove-cue',id:cueId})
  for(const [field,input] of [['asset',asset],['category',category],['anchor',anchor]])
    input.onchange=()=>commit({type:'cue',id:cueId,field,value:input.value})
  for(const [field,input] of numbers)input.onchange=()=>commit({type:'cue',id:cueId,field,value:input.valueAsNumber})
  addEmitter.onclick=()=>commit({type:'add-emitter',cue:cueId,position:position()})
  removeEmitter.onclick=()=>commit({type:'remove-emitter',id:emitterId})
  for(const [field,input] of [['trigger',trigger],['target',target]])
    input.onchange=()=>commit({type:'emitter',id:emitterId,field,value:input.value})
  for(const [field,input] of [...xyz,['radius',radius]])input.onchange=()=>commit({type:'emitter',id:emitterId,field,value:input.valueAsNumber})
  async function activate(event,play){
    if(!event.isTrusted||closed)return
    const token=++generation
    try{
      const recipe=validateStudioAudioBindings(readDocument().audio,bindings())
      // Invoke directly in the keyboard/click event before first await so
      // the host can resume its existing audio context under user activation.
      const result=await (play?preview({recipe,emitter:emitterId}):listen({recipe}))
      if(closed||token!==generation)return
      report(result?.status??'ready');stats()
    }catch(error){if(!closed&&token===generation)report('error',String(error.message))}
  }
  start.onclick=e=>activate(e,false);test.onclick=e=>activate(e,true)
  halt.onclick=()=>invalidate()
  muted.onchange=()=>{mute(muted.checked);stats()}
  sync()
  return {element:details,sync,invalidate,diagnostics:stats,dispose(){if(closed)return;closed=true;generation++;stop();details.remove()}}
}
