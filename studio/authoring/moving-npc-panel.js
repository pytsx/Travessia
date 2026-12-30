// Authoring-only adapter for the existing actor inspector and history port.
// The patrol runtime and its schema remain the sole owners of execution.
import {validateNpcPatrols} from './moving-npc.js'
const clamp=n=>Math.max(-30,Math.min(30,n))
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const selectedProfile=(doc,id)=>doc.npcPatrols?.actors.find(p=>p.actorId===id)
export function defaultProfile(e){
 const x=clamp(e.x),z=clamp(e.z)
 return {actorId:e.id,points:[{x,z},{x:clamp(x+(x>28?-2:2)),z}],speed:1.4,range:4,halfAngle:1.35,memory:1.2}
}
export function writeProfile(doc,id,profile){
 const actors=doc.npcPatrols?.actors??[],i=actors.findIndex(p=>p.actorId===id)
 const next=actors.map(p=>structuredClone(p))
 if(profile===undefined){if(i!==-1)next.splice(i,1)}
 else if(i===-1)next.push(structuredClone(profile))
 else next[i]=structuredClone(profile)
 if(next.length)doc.npcPatrols={version:1,actors:next}
 else delete doc.npcPatrols
}
export function createNpcPatrolAuthor({document:readDocument,selection,edit,extent,canEdit=()=>true}){
 if(![readDocument,selection,edit,extent,canEdit].every(f=>typeof f==='function'))throw TypeError('Portas de autoria de patrulha inválidas.')
 function read(){
  const doc=readDocument(),id=selection(),entity=doc.entities.find(e=>e.id===id)
  if(entity?.kind!=='actor')return {entity,eligible:false,reason:'Selecione um humano.',profile:undefined}
  const profile=selectedProfile(doc,id),proposed=profile??defaultProfile(entity)
  try{
   const candidate=structuredClone(doc)
   writeProfile(candidate,id,proposed)
   validateNpcPatrols(candidate,extent(candidate))
   return {entity,eligible:true,profile,proposed}
  }catch(error){return {entity,eligible:false,reason:error.message,profile}}
 }
 function replace(id,expected,profile){
  if(!canEdit())throw Error('Saia do modo de jogo para editar a patrulha.')
  if(selection()!==id)throw Error('A seleção mudou; selecione novamente o humano.')
  const doc=readDocument(),e=doc.entities.find(e=>e.id===id)
  if(e?.kind!=='actor'||!same(selectedProfile(doc,id),expected))throw Error('A patrulha foi modificada; atualize o inspetor.')
  if(profile!==undefined&&profile.actorId!==id)throw Error('Patrulha pertence a outro humano.')
  if(same(expected,profile))return false
  // Reject before entering history, then revalidate the actual draft in the
  // single authoritative history transaction (no partial waypoint changes).
  const proposed=structuredClone(doc)
  writeProfile(proposed,id,profile);validateNpcPatrols(proposed,extent(proposed))
  edit(draft=>{
   if(!same(selectedProfile(draft,id),expected))throw Error('A patrulha foi modificada.')
   writeProfile(draft,id,profile)
   validateNpcPatrols(draft,extent(draft))
  })
  return true
 }
 function enable(){
  const s=read()
  if(!s.eligible)throw Error(s.reason)
  return replace(s.entity.id,s.profile,s.profile??s.proposed)
 }
 return {read,enable,apply:(id,expected,profile)=>replace(id,expected,profile),remove:(id,expected)=>replace(id,expected,undefined)}
}
const DEG=180/Math.PI
const fields=[
 ['speed','Velocidade (m/s)',.3,2,.1,1],
 ['range','Alcance da visão (m)',1,12,.25,1],
 ['halfAngle','Semiângulo da visão (°)',.2*DEG,180,1,DEG],
 ['memory','Memória (s)',.2,6,.1,1],
]
export function mountNpcPatrolPanel(container,ports){
 if(!container?.ownerDocument)throw TypeError('Inspetor de patrulha inválido.')
 const author=createNpcPatrolAuthor(ports),dom=container.ownerDocument
 const node=(tag,text)=>{const el=dom.createElement(tag);if(text)el.textContent=text;return el}
 const details=node('details'),summary=node('summary','Patrulha de NPC'),status=node('output'),error=node('output'),field=node('fieldset'),ways=node('div'),controls=node('div')
 details.id='lab-npc-patrol';status.id='lab-npc-patrol-status';error.id='lab-npc-patrol-error';error.setAttribute('aria-live','polite')
 controls.className='studio-actions'
 const button=(id,text)=>{const b=node('button',text);b.id='lab-npc-patrol-'+id;b.type='button';return b}
 const enable=button('enable','Habilitar patrulha'),add=button('add','Adicionar ponto'),apply=button('apply','Aplicar patrulha'),remove=button('remove','Remover patrulha')
 const inputs=new Map()
 function number(id,label,min,max,step,oninput){
  const wrap=node('label',label),input=node('input');input.id='lab-npc-patrol-'+id;input.type='number';input.min=String(min);input.max=String(max);input.step=String(step);input.oninput=()=>oninput(input.valueAsNumber);wrap.append(input);return {wrap,input}
 }
 let current,original,draft,stamp,disposed=false
 for(const [key,label,min,max,step,weight] of fields){
  const {wrap,input}=number(key,label,min,max,step,value=>{if(draft)draft[key]=value/weight})
  inputs.set(key,{input,weight});field.append(wrap)
 }
 ways.id='lab-npc-patrol-points';controls.append(add,apply,remove);field.append(ways,controls)
 details.append(summary,node('small','Cena residente seca de 64 m; até quatro humanos sólidos, escala 1. Os pontos X/Z são coordenadas do mundo; a rota usa navegação e colisão nativas.'),enable,field,status,error)
 function updateRows(){
  ways.replaceChildren()
  if(!draft)return
  draft.points.forEach((p,i)=>{
   const row=node('div');row.className='studio-coordinate'
   for(const axis of ['x','z']){
    const {wrap,input}=number('point-'+i+'-'+axis,'Ponto '+(i+1)+' '+axis.toUpperCase(),-30,30,.1,v=>{p[axis]=v});input.value=Number.isFinite(p[axis])?String(p[axis]):'';row.append(wrap)
   }
   const del=button('point-'+i+'-remove','Remover ponto '+(i+1));del.disabled=draft.points.length<=2
   del.onclick=()=>attempt(()=>{if(!(ports.canEdit?.()??true))throw Error('Edição indisponível.');if(draft.points.length>2){draft.points.splice(i,1);updateRows()}})
   row.append(del);ways.append(row)
  })
  add.disabled=draft.points.length>=8
 }
 function sync(){
  if(disposed)return
  const s=author.read(),editable=ports.canEdit?.()??true
  const nextStamp=JSON.stringify([s.entity?.id,s.profile])
  if(stamp!==nextStamp){
   stamp=nextStamp;current=s.entity?.id;original=structuredClone(s.profile);draft=structuredClone(s.profile);error.value=''
   for(const [key,{input,weight}] of inputs)input.value=draft?String(Number((draft[key]*weight).toFixed(6))):''
   updateRows()
  }
  details.hidden=s.entity?.kind!=='actor';enable.hidden=!!s.profile;enable.disabled=!editable||!s.eligible
  field.hidden=!s.profile;field.disabled=!editable||!s.eligible
  status.value=s.eligible?s.profile?'Patrulha autorada. Edite e aplique os parâmetros.':'Patrulha desativada.':s.reason
 }
 function attempt(fn){if(disposed)return;try{fn();error.value=''}catch(e){error.value=e.message}sync()}
 enable.onclick=()=>attempt(author.enable)
 apply.onclick=()=>attempt(()=>author.apply(current,original,draft))
 remove.onclick=()=>attempt(()=>author.remove(current,original))
 add.onclick=()=>attempt(()=>{
  if(!(ports.canEdit?.()??true))throw Error('Edição indisponível.')
  if(!draft||draft.points.length>=8)return
  const p=draft.points.at(-1)
  draft.points.push({x:clamp(p.x),z:clamp(p.z+(p.z>28?-2:2))});updateRows()
 })
 container.append(details);sync()
 return {element:details,sync,dispose(){if(disposed)return;disposed=true;details.remove()}}
}
