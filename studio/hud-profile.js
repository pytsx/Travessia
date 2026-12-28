// Authoring document and read-only projection. The Studio owns its available
// semantic facts; the engine remains unaware of objectives, speed or titles.
import {defineHudBindings} from '@travessia/engine/hud-bindings'
import {operationTrace} from './operations-authoring.js'
const plain=v=>v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype
const idPattern=/^[A-Za-z][A-Za-z0-9_-]{0,31}$/
export const hudAnchors=Object.freeze({'top-left':'Superior esquerda','top-right':'Superior direita','bottom-left':'Inferior esquerda','bottom-right':'Inferior direita'})
export const hudWidgetKinds=Object.freeze({title:'Título',label:'Texto',progress:'Progresso'})
export const hudSources=Object.freeze({
  static:'Texto personalizado','objective-title':'Objetivo atual','objective-count':'Objetivos concluídos',
  'player-speed':'Velocidade real','objective-progress':'Progresso de objetivos'
})
const sources=Object.freeze({title:Object.freeze(['static','objective-title']),
  label:Object.freeze(['static','objective-title','objective-count','player-speed']),
  progress:Object.freeze(['objective-progress'])})
export const widgetSources=kind=>sources[kind]??Object.freeze([])
export function validateStudioHud(value){
  if(value===undefined)return undefined
  if(!plain(value)||value.version!==1||Object.keys(value).length!==2||!Array.isArray(value.widgets)||
    !value.widgets.length||value.widgets.length>8)throw Error('HUD inválido: máximo de oito elementos.')
  const ids=new Set()
  const widgets=Array.from(value.widgets,w=>{
    if(!plain(w)||Object.keys(w).length!==5||typeof w.id!=='string'||!idPattern.test(w.id)||ids.has(w.id)||
      typeof w.kind!=='string'||!Object.hasOwn(hudWidgetKinds,w.kind)||!widgetSources(w.kind).includes(w.source)||
      typeof w.label!=='string'||!w.label.trim()||w.label.length>64||/[\u0000-\u001f]/.test(w.label)||
      typeof w.anchor!=='string'||!Object.hasOwn(hudAnchors,w.anchor))throw Error('Elemento HUD inválido.')
    ids.add(w.id)
    return Object.freeze({id:w.id,kind:w.kind,source:w.source,label:w.label,anchor:w.anchor})
  })
  return Object.freeze({version:1,widgets:Object.freeze(widgets)})
}
export const hudElementId=(id,part)=>'studio-hud-'+id+'-'+part
export function studioHudPlan(profile){
  const valid=validateStudioHud(profile);if(!valid)return null
  return defineHudBindings({version:1,bindings:valid.widgets.flatMap(w=>[
    {id:w.id+'-visible',selector:'#'+hudElementId(w.id,'card'),kind:'visible'},
    {id:w.id+'-text',selector:'#'+hudElementId(w.id,'text'),kind:'text'},
    ...(w.kind==='progress'?[{id:w.id+'-percent',selector:'#'+hudElementId(w.id,'fill'),kind:'percent'}]:[])
  ])})
}
// There is deliberately no synthetic HP, invented goal, or timer here.
// Objective title/count come from the existing accepted runtime port. Missing
// runtime values are unavailable, not authored zero or mock numbers.
function snapshotFor(valid,{body,operations}={}){
  if(!valid)return {}
  const objective=operations?.state?.objective,total=operations?.authoring?.objectives?.length
  const completed=objective?.completed?.length
  const hasObjectives=Number.isInteger(total)&&total>0&&Number.isInteger(completed)&&completed>=0&&completed<=total
  const trace=hasObjectives?operationTrace(operations.authoring,operations.state):null
  const speed=typeof body?.moving==='number'&&Number.isFinite(body.moving)&&body.moving>=0?body.moving:null
  return Object.fromEntries(valid.widgets.flatMap(w=>{
    let text='',shown=true,percent=0
    switch(w.source){
      case 'static':text=w.label;break
      case 'objective-title':shown=!!trace;text=trace?.title??'';break
      case 'objective-count':shown=!!trace;text=trace?.progress??'';break
      case 'player-speed':shown=speed!==null;text=shown?speed.toFixed(1)+' m/s':'';break
      case 'objective-progress':shown=!!trace;text=trace?.progress??'';percent=shown?completed/total*100:0;break
    }
    return [[w.id+'-visible',shown],[w.id+'-text',text],...(w.kind==='progress'?[[w.id+'-percent',percent]]:[])]
  }))
}
export function studioHudProjection(profile){
  const valid=validateStudioHud(profile)
  return state=>snapshotFor(valid,state)
}
export function studioHudSnapshot(profile,state){return studioHudProjection(profile)(state)}
const nextId=widgets=>{
  for(let i=1;i<=8;i++){const id='hud-'+i;if(!widgets.some(w=>w.id===id))return id}
  throw Error('Limite de elementos HUD.')
}
export function editStudioHud(document,command){
  const prior=validateStudioHud(document.hud)
  if(command?.type==='reset')return undefined
  const widgets=structuredClone(prior?.widgets??[])
  if(command?.type==='add'){
    if(!Object.hasOwn(hudWidgetKinds,command.kind))throw Error('Tipo de HUD inválido.')
    const id=nextId(widgets),kind=command.kind
    widgets.push({id,kind,source:kind==='progress'?'objective-progress':'static',
      label:kind==='title'?'Título da cena':kind==='label'?'Texto':'Objetivos',
      anchor:kind==='progress'?'top-right':'top-left'})
  }else{
    const at=widgets.findIndex(w=>w.id===command?.id)
    if(at<0)throw Error('Elemento HUD inexistente.')
    if(command.type==='remove')widgets.splice(at,1)
    else if(command.type==='update'){
      const patch=command.patch
      if(!plain(patch)||Object.keys(patch).some(k=>!['source','label','anchor'].includes(k)))throw Error('Edição HUD inválida.')
      Object.assign(widgets[at],patch)
    }else throw Error('Edição HUD inválida.')
  }
  return widgets.length?validateStudioHud({version:1,widgets}):undefined
}
