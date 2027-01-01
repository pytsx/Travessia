// Authoring only. The host supplies existing document/history/extent and
// selection; this panel does not own a scene, renderer, simulation or clock.
import {validateStudioLocalLights} from './local-light-authoring.js'
import {localLightBudget} from '@travessia/engine/local-lights'
// The already mounted native panel owns its existing document/history ports.
// The canvas can request one precise placement, never create another author.
const placementOwners=new WeakMap()
function precisePoint(at){
 if(!at||Object.getPrototypeOf(at)!==Object.prototype||!Object.hasOwn(at,'x')||!Object.hasOwn(at,'z')||
   Object.keys(at).length!==2||!Number.isFinite(at.x)||!Number.isFinite(at.z))throw Error('Escolha um ponto válido no terreno.')
 return {x:at.x,y:1.5,z:at.z}
}
export function canPlaceLocalLight(container){return placementOwners.get(container)?.available()===true}
export function placeLocalLight(container,kind,at){
 const owner=placementOwners.get(container)
 if(!owner)throw Error('Editor de luz indisponível.')
 return owner.place(kind,at)
}
const empty=Object.freeze({version:1,lights:Object.freeze([])})
const anchorable=e=>['block','glb','platform'].includes(e.kind)&&e.dynamic!==true&&e.wind!==true
const fields=Object.freeze([
 ['intensity','Intensidade (cd)',0,50],['range','Alcance (m)',.5,12],
 ['position.x','X (m)',-128,128],['position.y','Altura (m)',-12,16],['position.z','Z (m)',-128,128],
 ['spot.yaw','Direção (°)',-360,360],['spot.pitch','Inclinação (°)',-90,90],['spot.halfAngle','Meio-ângulo (°)',5,75],['spot.penumbra','Penumbra',0,1],
].map(Object.freeze))
export function createLocalLightAuthor({document:readDocument,extent,edit,canEdit=()=>true}){
 if(![readDocument,extent,edit,canEdit].every(f=>typeof f==='function'))throw TypeError('Invalid local light authoring ports')
 function read(){return validateStudioLocalLights(readDocument(),extent())??empty}
 const anchors=()=>readDocument().entities.filter(anchorable).map(e=>({id:String(e.id),label:e.kind+' #'+e.id}))
 function commit(lights){
  if(!canEdit())throw Error('Saia do modo de jogo antes de editar a luz.')
  const value=lights.length?{version:1,lights}:undefined
  const normalized=validateStudioLocalLights({...readDocument(),localLights:value},extent())
  if(JSON.stringify(readDocument().localLights)===JSON.stringify(normalized))return false
  edit(doc=>{if(normalized===undefined)delete doc.localLights;else doc.localLights=structuredClone(normalized)})
  return true
 }
 function add(kind,at){
  if(!['point','spot'].includes(kind))throw Error('Tipo de luz desconhecido.')
  const position=at===undefined?{x:0,y:1.5,z:0}:precisePoint(at)
  const before=read().lights,ids=new Set(before.map(l=>l.id));let n=1;while(ids.has('light-'+n))n++
  const item={id:'light-'+n,kind,color:0xffad52,intensity:8,range:4,position,...(kind==='spot'?{spot:{yaw:0,pitch:-45,halfAngle:30,penumbra:.3}}:{})}
  commit([...before,item]);return item.id
 }
 function set(id,key,value){
  const before=read().lights,item=before.find(l=>l.id===id);if(!item)throw Error('Luz não encontrada.')
  if(!fields.some(([name])=>name===key)&&!['color','anchor'].includes(key))throw Error('Campo de luz desconhecido.')
  const next=structuredClone(item)
  if(key==='anchor'){if(value==='')delete next.anchor;else next.anchor=value}
  else if(key.includes('.')){const [group,field]=key.split('.');if(!next[group])throw Error('Campo incompatível com o tipo de luz.');next[group][field]=value}
  else next[key]=value
  return commit(before.map(l=>l.id===id?next:l))
 }
 // A free light moves in the horizontal world plane as one authored
 // operation. Keep its terrain-relative height and every other property;
 // an anchored position is local to the object, never reinterpret it.
 function move(id,at){
  if(!canEdit())throw Error('Saia do modo de jogo antes de editar a luz.')
  const before=read().lights,item=before.find(l=>l.id===id)
  if(!item)throw Error('Luz não encontrada.')
  if(item.anchor!==undefined)throw Error('Luz ancorada: ajuste a posição local no objeto.')
  const {x,z}=precisePoint(at)
  if(item.position.x===x&&item.position.z===z)return false
  const next={...item,position:{...item.position,x,z}}
  return commit(before.map(l=>l.id===id?next:l))
 }
 function remove(id){const before=read().lights;if(!before.some(l=>l.id===id))return false;return commit(before.filter(l=>l.id!==id))}
 return {read,anchors,add,set,move,remove}
}
export function mountLocalLightPanel(container,ports){
 if(!container?.ownerDocument)throw TypeError('Invalid local light panel')
 const author=createLocalLightAuthor(ports),dom=container.ownerDocument,node=(tag,text)=>{const el=dom.createElement(tag);if(text)el.textContent=text;return el}
 const details=node('details'),summary=node('summary','Luzes locais'),selector=node('select'),field=node('fieldset'),error=node('output'),status=node('output'),anchor=node('select'),color=node('input')
 selector.id='lab-light-select';anchor.id='lab-light-anchor';color.id='lab-light-color';color.type='color';error.id='lab-light-error';error.setAttribute('aria-live','polite');status.id='lab-light-status'
 const button=(id,text)=>{const el=node('button',text);el.id='lab-light-'+id;el.type='button';return el}
 const addPoint=button('add-point','Adicionar ponto de luz'),addSpot=button('add-spot','Adicionar foco'),remove=button('remove','Remover luz')
 const label=(text,input)=>{const el=node('label',text);el.append(input);return el}
 details.append(summary,addPoint,addSpot,label('Luz',selector),field,remove,status,error,node('small','A luz é direta. Sem sombras locais; a grade técnica não recebe iluminação. Exterior e materiais iluminados recebem a luz. Posição livre é relativa ao terreno; ancorada é local ao objeto.'))
 field.append(label('Âncora visual (posição local, se selecionada)',anchor),label('Cor',color))
 const inputs=new Map(),labels=new Map();let selected='',disposed=false
 for(const [key,text,min,max] of fields){const input=node('input');input.type='number';input.min=String(min);input.max=String(max);input.step='any';input.id='lab-light-'+key.replace('.','-');const el=label(text,input);field.append(el);inputs.set(key,input);labels.set(key,el);input.onchange=()=>attempt(()=>author.set(selected,key,input.valueAsNumber))}
 addPoint.onclick=()=>attempt(()=>{selected=author.add('point')});addSpot.onclick=()=>attempt(()=>{selected=author.add('spot')});remove.onclick=()=>attempt(()=>author.remove(selected))
 selector.onchange=()=>{selected=selector.value;sync()};anchor.onchange=()=>attempt(()=>author.set(selected,'anchor',anchor.value));color.onchange=()=>attempt(()=>author.set(selected,'color',Number.parseInt(color.value.slice(1),16)))
 function options(select,items,value){select.replaceChildren(...items.map(({id,label})=>{const el=node('option',label);el.value=id;return el}));select.value=value}
 function sync(){
  if(disposed)return
  const profile=author.read(),editable=ports.canEdit?.()??true,lights=profile.lights
  if(!lights.some(l=>l.id===selected))selected=lights[0]?.id??''
  const light=lights.find(l=>l.id===selected),bound=!!light?.anchor,extent=ports.extent()
  options(selector,lights.map(l=>({id:l.id,label:(l.kind==='point'?'Ponto':'Foco')+' · '+l.id})),selected)
  options(anchor,[{id:'',label:'Mundo (relativo ao terreno)'},...author.anchors()],light?.anchor??'')
  field.disabled=!editable||!light;field.hidden=!light;remove.disabled=!editable||!light;selector.disabled=!light;addPoint.disabled=addSpot.disabled=!editable||lights.length>=localLightBudget
  color.value='#'+(light?.color??0xffad52).toString(16).padStart(6,'0')
  for(const [key,input] of inputs){const [group,prop]=key.split('.'),v=prop?light?.[group]?.[prop]:light?.[key];input.value=v===undefined?'':String(v);labels.get(key).hidden=group==='spot'&&light?.kind!=='spot';if(group==='position'){input.min=String(bound?-12:prop==='y'?0:-extent);input.max=String(bound?12:prop==='y'?16:extent)}}
  status.value=lights.length+' / '+localLightBudget+' luzes autoradas'
 }
 function attempt(action){if(disposed)return;try{action();error.value=''}catch(e){error.value=e.message}sync()}
 // An explicit canvas request without a point must not silently add at origin.
 const ownsPlacement=()=>!disposed&&placementOwners.get(container)===placement
 const placement=Object.freeze({
  available:()=>ownsPlacement()&&(ports.canEdit?.()??true)&&author.read().lights.length<localLightBudget,
  place(kind,at){
   if(!ownsPlacement())throw Error('Editor de luz indisponível.')
   try{
    precisePoint(at)
    const id=author.add(kind,at)
    selected=id;error.value='';return id
   }catch(e){error.value=e.message;throw e}
   finally{sync()}
  }
 })
 // A second narrow capability on the same owner, not another author.
 // Moving does not consume a slot and is valid at the four-light budget.
 const movement=Object.freeze({
  describe:()=>Object.freeze(ownsPlacement()?author.read().lights.map(l=>Object.freeze({id:l.id,kind:l.kind,color:l.color,anchored:l.anchor!==undefined})):[]),
  available:id=>ownsPlacement()&&(ports.canEdit?.()??true)&&author.read().lights.some(l=>l.id===id&&l.anchor===undefined),
  move(id,at){
   if(!ownsPlacement())throw Error('Editor de luz indisponível.')
   const before=author.read().lights.find(l=>l.id===id)
   try{
    const changed=author.move(id,at)
    if(changed)selected=id
    error.value='';return changed
   }catch(e){
    const after=author.read().lights.find(l=>l.id===id)
    // The host can commit the history and then fail refreshing the preview.
    // Do not report that committed edit as a rollback.
    if(before&&after&&before.anchor===undefined&&after.anchor===undefined&&at&&
       (before.position.x!==after.position.x||before.position.z!==after.position.z)&&after.position.x===at.x&&after.position.z===at.z){
      selected=id;error.value='Luz movida; prévia falhou. '+e.message;throw Error(error.value,{cause:e})
    }
    error.value=e.message;throw e
   }finally{sync()}
  }
 })
 container.append(details);sync();placementOwners.set(container,placement)
 // The separately built workspace consumes only a ready native host port.
 // It must never import the panel or engine into its shell bundle.
 Object.defineProperty(container,'localLightPlacement',{value:placement,configurable:true})
 Object.defineProperty(container,'localLightMovement',{value:movement,configurable:true})
 return {element:details,sync,dispose(){
  if(disposed)return;disposed=true
  if(placementOwners.get(container)===placement){placementOwners.delete(container);if(container.localLightPlacement===placement)delete container.localLightPlacement;if(container.localLightMovement===movement)delete container.localLightMovement}
  details.remove()
 }}

}
