import {validateStudioHud,editStudioHud,hudAnchors,hudWidgetKinds,hudSources,widgetSources} from './hud-profile.js'

export function createHudAuthor({document:readDocument,edit,canEdit=()=>true}){
  if(![readDocument,edit,canEdit].every(f=>typeof f==='function'))throw TypeError('Invalid HUD authoring ports')
  const read=()=>validateStudioHud(readDocument().hud)
  function apply(command){
    if(!canEdit())throw Error('Saia do modo de jogo antes de editar o HUD.')
    const doc=readDocument(),next=editStudioHud(doc,command)
    if(JSON.stringify(next)===JSON.stringify(validateStudioHud(doc.hud)))return false
    edit(draft=>{if(next)draft.hud=structuredClone(next);else delete draft.hud})
    return true
  }
  return Object.freeze({read,apply})
}
export function mountStudioHudPanel(container,ports){
  if(!container?.ownerDocument)throw TypeError('Invalid HUD panel root')
  const author=createHudAuthor(ports),dom=container.ownerDocument
  const node=(tag,text)=>{const el=dom.createElement(tag);if(text!==undefined)el.textContent=text;return el}
  const details=node('details'),summary=node('summary','HUD do jogador')
  details.id='lab-hud-authoring';details.append(summary)
  const note=node('small','Escolha campos reais e posições na tela. Objetivos e velocidade aparecem somente quando a cena está em jogo.')
  const controls=node('div');controls.className='studio-actions'
  const list=node('div'),error=node('output');error.id='lab-hud-error';error.setAttribute('aria-live','polite')
  const state=node('output');state.id='lab-hud-state'
  const add=new Map()
  for(const [kind,name] of Object.entries(hudWidgetKinds)){
    const button=node('button','+ '+name);button.type='button';button.id='lab-hud-add-'+kind
    button.onclick=()=>attempt({type:'add',kind});add.set(kind,button);controls.append(button)
  }
  const reset=node('button','Remover HUD');reset.type='button';reset.id='lab-hud-reset'
  reset.onclick=()=>attempt({type:'reset'})
  details.append(note,state,controls,list,reset,error);container.append(details)
  let disposed=false,signature=null
  const editable=()=>ports.canEdit?.()!==false
  function select(options,value,id){
    const el=node('select');el.id=id
    for(const key of options){const opt=node('option',hudSources[key]??hudAnchors[key]);opt.value=key;el.append(opt)}
    el.value=value;return el
  }
  function field(text,el){const label=node('label',text);label.append(el);return label}
  function sync(force=false){
    if(disposed)return
    const widgets=author.read()?.widgets??[],canEdit=editable(),next=JSON.stringify({widgets,canEdit})
    if(!force&&next===signature)return
    signature=next
    state.value=widgets.length?widgets.length+' de 8 elementos.':'Sem HUD autorado.'
    for(const button of add.values())button.disabled=!canEdit||widgets.length===8
    reset.disabled=!canEdit||!widgets.length
    list.replaceChildren()
    for(const w of widgets){
      const row=node('fieldset');row.disabled=!canEdit;row.append(node('legend',hudWidgetKinds[w.kind]+' · '+w.id))
      const label=node('input');label.type='text';label.maxLength=64;label.value=w.label;label.id='lab-hud-'+w.id+'-label'
      const source=select(widgetSources(w.kind),w.source,'lab-hud-'+w.id+'-source')
      const anchor=select(Object.keys(hudAnchors),w.anchor,'lab-hud-'+w.id+'-anchor')
      for(const [key,el] of [['label',label],['source',source],['anchor',anchor]])el.onchange=()=>attempt({type:'update',id:w.id,patch:{[key]:el.value}})
      const remove=node('button','Remover elemento');remove.type='button';remove.id='lab-hud-'+w.id+'-remove'
      remove.onclick=()=>attempt({type:'remove',id:w.id})
      row.append(field('Rótulo',label),field('Fonte',source),field('Posição',anchor),remove);list.append(row)
    }
  }
  function attempt(command){
    if(disposed)return
    try{author.apply(command);error.value='';sync()}catch(e){error.value=e.message;sync(true)}
  }
  sync()
  return Object.freeze({element:details,sync,dispose(){if(disposed)return;disposed=true;details.remove()}})
}
