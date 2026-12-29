// Authoring only. The host owns document/history and actual player lifetime.
// All values use the same strict schema as the actual camera/input adapters.
import {validatePlayProfile,resolvePlayFeedback,resolvePlayOptics} from './play-profile.js'

export const playProfileFields=Object.freeze([
  ['camera','startPOV','Perspectiva inicial','select',Object.freeze([['first','Primeira pessoa'],['third','Terceira pessoa']].map(Object.freeze))],
  ['camera','fov','Campo de visão (°)','number',35,105,'any'],
  ['camera','distance','Distância da câmera (m)','number',.6,12,'any'],
  ['camera','shoulder','Deslocamento de ombro (m)','number',-1.2,1.2,'any'],
  ['camera','response','Resposta da câmera','number',1,30,'any'],
  ['feedback','motion','Movimento da câmera','checkbox'],
  ['feedback','contact','Reação a contato','checkbox'],
  ['feedback','focusDistance','Distância de foco (m; 0 desativa)','number',0,200,'any'],
  ['input','lookSensitivity','Sensibilidade do olhar','number',.0005,.01,'any'],
  ['input','doubleTapMs','Janela de toque duplo (ms)','number',120,500,1],
].map(Object.freeze))

// A single validated history edit per change. Reset removes the optional field,
// restoring legacy behavior. Never materialize defaults merely by opening UI.
export function createPlayProfileAuthor({document:readDocument,edit,canEdit=()=>true}){
  if(![readDocument,edit,canEdit].every(f=>typeof f==='function'))throw TypeError('Invalid play profile authoring ports')
  function read(){return validatePlayProfile(readDocument().playProfile)}
  function update(group,key,value){
    if(!canEdit())throw Error('Saia do modo de jogo antes de editar o perfil.')
    if(!playProfileFields.some(([g,k])=>g===group&&k===key))throw RangeError('Campo de perfil desconhecido.')
    const before=read()
    const next=validatePlayProfile({...before,[group]:{...before[group],[key]:value}})
    if(Object.is(key==='focusDistance'?before[group][key]??0:before[group][key],next[group][key]))return false
    // Validate before entering existing history; use a plain transferable record.
    edit(doc=>{doc.playProfile=structuredClone(next)})
    return true
  }
  function reset(){
    if(!canEdit())throw Error('Saia do modo de jogo antes de editar o perfil.')
    if(readDocument().playProfile===undefined)return false
    edit(doc=>{delete doc.playProfile})
    return true
  }
  return {read,update,reset,get authored(){return readDocument().playProfile!==undefined}}
}

export function mountPlayProfilePanel(container,{document:readDocument,edit,canEdit=()=>true,hardware=()=>({})}){
  if(!container?.ownerDocument||typeof hardware!=='function')throw TypeError('Invalid play profile panel ports')
  const author=createPlayProfileAuthor({document:readDocument,edit,canEdit})
  const dom=container.ownerDocument
  const node=(tag,text)=>{const el=dom.createElement(tag);if(text)el.textContent=text;return el}
  const details=node('details'),summary=node('summary','Perfil de jogador e câmera')
  const state=node('output');state.id='lab-play-profile-state';state.setAttribute('aria-live','polite')
  const device=node('output');device.id='lab-play-profile-device'
  const error=node('output');error.setAttribute('aria-live','polite');error.id='lab-play-profile-error'
  details.append(summary,state)
  const groups=new Map(),fields=new Map()
  for(const [id,title] of [['camera','Câmera'],['feedback','Feedback visual'],['input','Controles']]){
    const fs=node('fieldset');fs.append(node('legend',title));groups.set(id,fs);details.append(fs)
  }
  for(const [group,key,title,type,min,max,step] of playProfileFields){
    const input=node(type==='select'?'select':'input');input.id='lab-play-profile-'+key
    if(type==='select'){
      for(const [value,label] of min){const option=node('option',label);option.value=value;input.append(option)}
    }else{
      input.type=type
      if(type==='number'){input.min=String(min);input.max=String(max);input.step=String(step)}
    }
    const label=node('label',title)
    if(type==='checkbox'){label.className='studio-inline';label.prepend(input)}else label.append(input)
    groups.get(group).append(label);fields.set(key,input)
    input.onchange=()=>attempt(()=>author.update(group,key,type==='number'?input.valueAsNumber:type==='checkbox'?input.checked:input.value))
  }
  const reset=node('button','Restaurar padrão');reset.type='button';reset.id='lab-play-profile-reset'
  reset.onclick=()=>attempt(author.reset)
  const note=node('small','Configuração do mundo. V muda a perspectiva somente no jogo. Foco manual exige ambiente exterior com HDR suportado (0 desativa; 0,2–200 m). Preferências do dispositivo não são salvas.')
  details.append(reset,note,device,error);container.append(details)
  let disposed=false
  function sync(){
    if(disposed)return
    const profile=author.read(),editable=canEdit()
    for(const [group,key,,type] of playProfileFields){
      const input=fields.get(key),value=key==='focusDistance'?profile[group][key]??0:profile[group][key]
      if(type==='checkbox')input.checked=value;else input.value=String(value)
    }
    for(const fs of groups.values())fs.disabled=!editable
    reset.disabled=!editable||!author.authored
    state.value=author.authored?'Perfil personalizado.':'Padrão da engine.'
    syncHardware()
  }
  function syncHardware(){
    if(disposed)return
    const profile=author.read(),deviceState=hardware()
    const resolved=resolvePlayFeedback(profile,deviceState),optics=resolvePlayOptics(profile,deviceState)
    const focus={off:'desativado',hdr:'indisponível sem HDR ativo',motion:'bloqueado por redução de movimento',active:'disponível ao jogar'}[optics.reason]
    device.value='Dispositivo · movimento '+(resolved.motion?'ativo':'reduzido')+' · reação a contato '+(resolved.contact?'ativa':'desativada')+' · foco '+focus
  }
  function attempt(action){
    if(disposed)return
    try{action();error.value=''}catch(e){error.value=e.message}
    sync()
  }
  sync()
  // Host invokes sync after edit/undo/redo/load or a hardware-mode change.
  return {element:details,sync,syncHardware,dispose(){if(disposed)return;disposed=true;details.remove()}}
}
