// Independent authoring panel. Only validated document edits cross its
// port; the host owns Undo/Redo and actual session preview/export.
import {createStudioSessionMenuAuthor,defaultStudioSessionMenu} from './session-menu-profile.js'
const initialHelp=Object.freeze({label:'Como jogar',text:'WASD move · Espaço pula · E interage',backLabel:'Voltar'})
export function mountStudioSessionMenuPanel(container,ports){
  if(!container?.ownerDocument)throw TypeError('Invalid session menu panel root')
  const dom=container.ownerDocument,author=createStudioSessionMenuAuthor(ports)
  const node=(tag,text)=>{const el=dom.createElement(tag);if(text!==undefined)el.textContent=text;return el}
  const details=node('details');details.id='lab-session-menu-authoring'
  const summary=node('summary','Menu inicial do jogo')
  const note=node('small','Configure a entrada do HTML exportado. Sem menu autorado, o jogo inicia diretamente como antes. Após sair do mundo, jogar novamente começa uma nova sessão.')
  const enable=node('button','Ativar menu inicial');enable.id='lab-session-menu-enable';enable.type='button'
  const reset=node('button','Remover menu inicial');reset.id='lab-session-menu-reset';reset.type='button'
  const fields=node('fieldset'),error=node('output');error.id='lab-session-menu-error';error.setAttribute('aria-live','polite')
  details.append(summary,note,enable,fields,reset,error);container.append(details)
  const elements=new Map()
  function field(key,label,max,multiline=false){
    const input=node(multiline?'textarea':'input')
    if(!multiline)input.type='text'
    input.id='lab-session-menu-'+key;input.maxLength=max
    const row=node('label',label);row.append(input);fields.append(row)
    elements.set(key,input);return {row,input}
  }
  const title=field('title','Título',80),subtitle=field('subtitle','Subtítulo',160)
  const start=field('startLabel','Rótulo de início',48),replay=field('replayLabel','Rótulo de novo jogo',48)
  const helpToggle=node('input');helpToggle.type='checkbox';helpToggle.id='lab-session-menu-help-enabled'
  const toggleLabel=node('label','Exibir ajuda');toggleLabel.append(helpToggle);fields.append(toggleLabel)
  const helpLabel=field('help-label','Rótulo da ajuda',48),helpText=field('help-text','Texto de ajuda',320),backLabel=field('help-backLabel','Rótulo de voltar',48)
  let disposed=false,signature=null
  const editable=()=>ports.canEdit?.()!==false
  function sync(force=false){
    if(disposed)return
    const p=author.read(),canEdit=editable(),next=JSON.stringify({p,canEdit})
    if(!force&&signature===next)return
    signature=next
    enable.hidden=!!p;enable.disabled=!canEdit
    reset.hidden=!p;reset.disabled=!canEdit
    fields.hidden=!p;fields.disabled=!canEdit
    for(const [key,element] of elements)element.value=key.startsWith('help-')?p?.help?.[key.slice(5)]??'':p?.[key]??''
    helpToggle.checked=!!p?.help
    for(const row of [helpLabel.row,helpText.row,backLabel.row])row.hidden=!p?.help
  }
  function attempt(command){
    if(disposed)return
    try{author.apply(command);error.value='';sync()}catch(e){error.value=e.message;sync(true)}
  }
  function modify(update){
    if(disposed)return
    const p=author.read()
    if(!p)return
    attempt({type:'set',profile:update(structuredClone(p))})
  }
  enable.onclick=()=>attempt({type:'set',profile:structuredClone(defaultStudioSessionMenu)})
  reset.onclick=()=>attempt({type:'reset'})
  for(const [key,input] of elements)input.onchange=()=>modify(p=>{
    if(key.startsWith('help-')){if(p.help)p.help[key.slice(5)]=input.value}
    else p[key]=input.value
    return p
  })
  helpToggle.onchange=()=>modify(p=>{p.help=helpToggle.checked?structuredClone(initialHelp):null;return p})
  sync()
  return Object.freeze({element:details,sync,dispose(){if(disposed)return;disposed=true;details.remove()}})
}
