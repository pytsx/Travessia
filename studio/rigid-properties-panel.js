// Modular inspector. The existing Studio host owns selection and history;
// no second document, simulation state or animation loop is introduced.
import {rigidPropertyFields,supportsRigidProperties,supportsRigidMass,validateRigidProperties,withRigidProperty} from './rigid-properties.js'
export function createRigidPropertyAuthor({document:readDocument,selection,edit,canEdit=()=>true}){
 if(![readDocument,selection,edit,canEdit].every(f=>typeof f==='function'))throw TypeError('Invalid rigid property authoring ports')
 const selected=()=>readDocument().entities.find(e=>e.id===selection())
 const read=()=>{const entity=selected();return {entity,eligible:supportsRigidProperties(entity),mass:supportsRigidMass(entity),profile:validateRigidProperties(entity)}}
 function replace(before,next){
  if(!canEdit())throw Error('Saia do modo de jogo antes de editar a física.')
  if(!before||!supportsRigidProperties(before))throw Error('Selecione uma esfera ou bloco sólido.')
  if(JSON.stringify(before.rigidProperties)===JSON.stringify(next.rigidProperties))return false
  // Validate before entering existing history. Selection is stable identity,
  // not display order. No edit occurs when an invalid field is supplied.
  validateRigidProperties(next)
  edit(doc=>{const i=doc.entities.findIndex(e=>e.id===before.id);if(i<0)throw Error('Objeto não está mais presente.');doc.entities[i]=structuredClone(next)})
  return true
 }
 function update(key,value){const before=selected();return replace(before,withRigidProperty(before,key,value))}
 function reset(){const before=selected();if(!before)return false;const next={...before};delete next.rigidProperties;return replace(before,next)}
 return {read,update,reset}
}
export function mountRigidPropertyPanel(container,ports){
 if(!container?.ownerDocument)throw TypeError('Invalid rigid property panel')
 const author=createRigidPropertyAuthor(ports),dom=container.ownerDocument,node=(tag,text)=>{const el=dom.createElement(tag);if(text)el.textContent=text;return el}
 const details=node('details'),summary=node('summary','Propriedades físicas'),field=node('fieldset'),status=node('output'),error=node('output'),reset=node('button','Restaurar padrão')
 status.id='lab-rigid-properties-status';error.id='lab-rigid-properties-error';error.setAttribute('aria-live','polite');reset.id='lab-rigid-properties-reset';reset.type='button'
 details.append(summary,field,reset,status,error,node('small','Vazio usa o padrão. Massa somente dinâmica; a restituição do contato usa a menor das duas superfícies (solo sem rebote).'))
 const inputs=new Map();let disposed=false
 for(const {key,label,min,max} of rigidPropertyFields){
  const input=node('input'),wrap=node('label',label);input.id='lab-rigid-'+key;input.type='number';input.min=String(min);input.max=String(max);input.step='any';input.placeholder='Padrão';wrap.append(input);field.append(wrap);inputs.set(key,input)
  input.onchange=()=>attempt(()=>author.update(key,input.value===''?null:input.valueAsNumber))
 }
 reset.onclick=()=>attempt(author.reset)
 function sync(){
  if(disposed)return
  const s=author.read(),editable=ports.canEdit?.()??true
  details.hidden=!s.eligible;field.disabled=!editable||!s.eligible
  for(const [key,input] of inputs){input.value=s.profile?.[key]===undefined?'':String(s.profile[key]);input.disabled=key==='mass'&&!s.mass}
  reset.disabled=!editable||!s.profile
  status.value=s.profile?'Propriedades personalizadas.':'Padrão do corpo nativo.'
 }
 function attempt(action){if(disposed)return;try{action();error.value=''}catch(e){error.value=e.message}sync()}
 container.append(details);sync()
 return {element:details,sync,dispose(){if(disposed)return;disposed=true;details.remove()}}
}
