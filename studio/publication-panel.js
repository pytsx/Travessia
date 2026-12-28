// Reuse the existing document/history port. This isolated control never
// changes editor visibility; its policy is only applied by the published host.
import {createStudioPublicationAuthor,defaultStudioPublicationProfile} from './publication-profile.js'
export function mountStudioPublicationPanel(container,ports){
  if(!container?.ownerDocument)throw TypeError('Invalid publication panel root')
  const dom=container.ownerDocument,author=createStudioPublicationAuthor(ports)
  const node=(tag,text)=>{const el=dom.createElement(tag);if(text!==undefined)el.textContent=text;return el}
  const details=node('details');details.id='lab-publication-authoring'
  const summary=node('summary','Apresentação do jogo')
  const note=node('small','Somente no HTML exportado. Modo limpo oculta dados técnicos, mas preserva objetivos, interações, HUD, erros e ativação de áudio. Sem perfil, a publicação continua como antes.')
  const enable=node('button','Configurar apresentação');enable.type='button';enable.id='lab-publication-enable'
  const reset=node('button','Remover perfil');reset.type='button';reset.id='lab-publication-reset'
  const fields=node('fieldset'),error=node('output');error.id='lab-publication-error';error.setAttribute('aria-live','polite')
  const title=node('input');title.id='lab-publication-title';title.type='text';title.maxLength=80
  const mode=node('select');mode.id='lab-publication-mode'
  for(const [value,label] of [['clean','Jogo (limpo)'],['diagnostic','Diagnóstico']]){
    const option=node('option',label);option.value=value;mode.append(option)
  }
  const controls=node('input');controls.id='lab-publication-controls';controls.type='checkbox'
  for(const [label,input] of [['Título na janela e no cabeçalho',title],['Apresentação',mode],['Mostrar legenda de controles',controls]]){
    const row=node('label',label);row.append(input);fields.append(row)
  }
  details.append(summary,note,enable,fields,reset,error);container.append(details)
  let disposed=false,signature=null
  function sync(force=false){
    if(disposed)return
    const p=author.read(),canEdit=ports.canEdit?.()!==false,next=JSON.stringify({p,canEdit})
    if(!force&&next===signature)return
    signature=next;enable.hidden=!!p;enable.disabled=!canEdit
    reset.hidden=!p;reset.disabled=!canEdit;fields.hidden=!p;fields.disabled=!canEdit
    title.value=p?.title??'';mode.value=p?.mode??'clean';controls.checked=p?.showControls??true
  }
  function attempt(command){
    if(disposed)return
    try{author.apply(command);error.value='';sync()}catch(e){error.value=e.message;sync(true)}
  }
  function modify(patch){
    if(disposed)return
    const p=author.read();if(!p)return
    attempt({type:'set',profile:{...p,...patch}})
  }
  enable.onclick=()=>attempt({type:'set',profile:{...defaultStudioPublicationProfile,
    title:ports.document().sessionMenu?.title??defaultStudioPublicationProfile.title}})
  reset.onclick=()=>attempt({type:'reset'})
  title.onchange=()=>modify({title:title.value});mode.onchange=()=>modify({mode:mode.value})
  controls.onchange=()=>modify({showControls:controls.checked})
  sync()
  return Object.freeze({element:details,sync,dispose(){if(disposed)return;disposed=true;details.remove()}})
}
