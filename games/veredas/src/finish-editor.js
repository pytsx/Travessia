import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {surfaceRecipe} from '@travessia/engine/pbr-surfaces'
import {catalogueMaterialPreview} from '@travessia/engine/catalogue-preview'

const $=id=>document.getElementById(id)
const kinds={floor:'Piso',wall:'Parede',door:'Porta',window:'Janela',stairs:'Escada',roof:'Telhado'}
const labels={wall:'Parede',stone:'Pedra / base',wood:'Madeira',frame:'Moldura',metal:'Metal',tile:'Telha',glass:'Vidro'}
const fields=['seed','color','roughness','normal','scale']
const byField={seed:'finishSeed',color:'finishColor',roughness:'finishRoughness',normal:'finishNormal',scale:'finishScale'}
const allowed=(slot,r)=>slot==='glass'||r.opacity===1
const option=(value,label)=>{const o=document.createElement('option');o.value=value;o.textContent=label;return o}

// The existing actual PBR preview compiler releases its temporary lease.
// Keep only a bounded small image cache; no second native renderer.
export function finishPreviews(limit=12,render=catalogueMaterialPreview){
 if(!Number.isInteger(limit)||limit<1||limit>32)throw RangeError('Limite de prévias')
 const cache=new Map()
 return recipe=>{
  const canonical=surfaceRecipe(recipe),key=JSON.stringify(canonical)
  if(cache.has(key)){const image=cache.get(key);cache.delete(key);cache.set(key,image);return image}
  const image=render(canonical,{quality:0})
  if(image){if(cache.size===limit)cache.delete(cache.keys().next().value);cache.set(key,image)}
  return image
 }
}

export function finishEditor(game,{preview,commit,isPresented,invalidate,close,message,bakeCache=null}){
 const panel=$('finishPanel'),slotInput=$('finishSlot'),catalogue=$('finishCatalogue'),img=$('finishImage'),apply=$('finishApply')
 const thumbnail=finishPreviews(12,(recipe,options)=>catalogueMaterialPreview(recipe,{...options,bakeCache}))
 let active=false,target=null,base=null,proposal=null,ready=false,imageEpoch=0
 const piece=()=>game.pieces().find(p=>p.key===target?.key&&p.level===target.level)
 function cancel(text='Gere uma prévia para aplicar.'){
  imageEpoch++;proposal=null;ready=false;apply.disabled=true;img.hidden=true
  $('finishStatus').textContent=text;invalidate()
 }
 function paintFields(recipe){
  base=recipe
  for(const f of fields)$(byField[f]).value=recipe?.[f]??''
  for(const f of fields)$(byField[f]).disabled=!recipe
 }
 function selectSlot(){
  const p=piece()
  if(!p)return
  const slot=slotInput.value,existing=p.finishRecipes?.[slot]
  const entries=Object.values(materialCatalogue).filter(e=>allowed(slot,e.recipe))
  catalogue.replaceChildren(...(existing?[option('current','Receita aplicada nesta peça')]:[]),...entries.map(e=>option(e.key,e.label+' · '+e.collectionLabel)))
  const preferred=entries.find(e=>e.recipe.preset===(slot==='glass'?'glass':slot==='wood'||slot==='frame'?'wood':slot==='metal'?'metal':'stone'))??entries[0]
  catalogue.value=existing?'current':preferred?.key??''
  paintFields(existing??preferred?.recipe??null)
  $('finishReset').disabled=!existing
  $('finishGenerate').disabled=!base
  cancel(existing?'Acabamento visual aplicado. Gere uma nova prévia para editar.':'Escolha um material da fábrica e gere a prévia.')
 }
 function select(hit){
  target=hit?.key?{key:hit.key,level:hit.level}:null
  const p=piece()
  $('finishTarget').textContent=p?('Peça · '+(kinds[p.kind]??p.kind)+' · '+(p.level?'Pavimento 2':'Térreo')+' · '+p.x.toFixed(1)+', '+p.z.toFixed(1)):'Clique em uma peça da construção.'
  $('finishControls').hidden=!p
  if(!p){cancel('Selecione uma peça visível.');return}
  slotInput.replaceChildren(...p.finishSlots.map(slot=>option(slot,labels[slot]??slot)))
  slotInput.value=p.finishSlots.includes(hit.slot)?hit.slot:p.finishSlots[0]
  selectSlot()
 }
 function refresh(){
  if(!active)return
  if(target&&piece())select({...target,slot:slotInput.value})
  else select(null)
 }
 function setActive(value){
  if(active===value)return
  active=value;panel.hidden=!active
  if(active)select(null)
  else{target=null;cancel();$('finishControls').hidden=true}
 }
 function makeProposal(recipe){
  const p=piece()
  if(!p)throw Error('Selecione a peça novamente.')
  const command={kind:'finish',key:p.key,level:p.level,slot:slotInput.value,recipe}
  const shown=preview(command)
  if(shown?.reason)throw Error(shown.reason)
  if(!shown?.repainted?.length)throw Error('Este acabamento já está aplicado.')
  return shown
 }
 function generate(){
  cancel()
  try{
   const recipe=surfaceRecipe({...base,...Object.fromEntries(fields.map(f=>[f,f==='color'?$(byField[f]).value:$(byField[f]).valueAsNumber]))})
   if(!allowed(slotInput.value,recipe))throw Error('Este acabamento precisa ser opaco.')
   const image=thumbnail(recipe)
   if(!image)throw Error('Não foi possível gerar a prévia de material.')
   const shown=makeProposal(recipe),epoch=++imageEpoch
   proposal=shown;ready=false
   img.onload=()=>{if(epoch===imageEpoch&&proposal===shown){ready=true;tick()}}
   img.onerror=()=>{if(epoch===imageEpoch)cancel('Prévia indisponível.')}
   img.hidden=false;img.src=image
   img.scrollIntoView({block:'nearest',inline:'nearest'})
   if(img.complete&&img.naturalWidth>0)ready=true
   $('finishStatus').textContent='Albedo real · 128×128 · Acabamento visual, 0 tábuas.'
   tick()
  }catch(e){cancel(e.message);message(e.message)}
 }
 function reset(){
  cancel()
  try{proposal=makeProposal(null);ready=true;$('finishStatus').textContent='Prévia: voltar ao acabamento padrão · 0 tábuas.';tick()}
  catch(e){cancel(e.message);message(e.message)}
 }
 function tick(){
  apply.disabled=!(active&&ready&&proposal&&isPresented(proposal))
 }
 slotInput.onchange=selectSlot
 catalogue.onchange=()=>{
  const p=piece(),entry=materialCatalogue[catalogue.value]
  paintFields(catalogue.value==='current'?p?.finishRecipes?.[slotInput.value]:entry?.recipe)
  $('finishGenerate').disabled=!base
  cancel()
 }
 for(const f of fields)$(byField[f]).oninput=()=>cancel()
 $('finishGenerate').onclick=generate
 $('finishReset').onclick=reset
 $('finishClose').onclick=close
 apply.onclick=()=>{
  if(apply.disabled||!proposal||!isPresented(proposal)){cancel('Gere a prévia novamente.');return}
  const shown=proposal
  // The host revalidates the exact session, recipe and actual native
  // piece key through the same atomic save transaction.
  commit(shown)
  refresh()
 }
 return {setActive,select,refresh,tick}
}
