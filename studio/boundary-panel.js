import {defaultBoundaryTopology,validateStudioBoundaryTopology,studioBoundaryMarkers} from './boundary-authoring.js'
const node=(tag,text)=>{const el=document.createElement(tag);if(text)el.textContent=text;return el}
const boundaries=[['x:1','Leste (+X)'],['x:-1','Oeste (−X)'],['z:-1','Norte (−Z)'],['z:1','Sul (+Z)']]
export function mountBoundaryPanel(container,{document:read,edit,context,canEdit,preview,clear}){
 const panel=node('details'),summary=node('summary','Limites pareados · topologia'),fields=node('fieldset'),state=node('output'),error=node('output')
 state.id='lab-boundary-state';error.id='lab-boundary-error';error.setAttribute('aria-live','polite');panel.append(summary,state,fields,error)
 const inputs=new Map()
 function field(key,title,kind,settings){
  const label=node('label',title),input=node(kind==='select'?'select':'input');input.id='lab-boundary-'+key
  if(kind==='select')for(const [value,name] of settings){const option=node('option',name);option.value=value;input.append(option)}
  else{input.type='number';[input.min,input.max,input.step]=settings}
  label.append(input);fields.append(label);inputs.set(key,input);return input
 }
 for(const end of ['a','b']){
  fields.append(node('strong','Abertura '+end.toUpperCase()))
  field(end+'-side','Limite','select',boundaries);field(end+'-center','Centro no eixo transversal (m)','number',[-56,56,.1]);field(end+'-width','Largura total (m)','number',[1.4,112,.1])
 }
 field('transform','Direção na chegada','select',[['preserve','Preservar rumo (opostas)'],['rotate','Girar com o par']])
 field('rearmDistance','Rearme para retorno (m)','number',[.5,3,.05])
 field('arrivalInset','Recuo de chegada (m)','number',[.03,.4,.01])
 field('mistDistance','Aproximação da névoa (m)','number',[2,10,.1])
 const show=node('button','Prévia das duas aberturas'),hide=node('button','Fechar prévia'),apply=node('button','Aplicar par de limites'),remove=node('button','Desativar par')
 show.type=hide.type=apply.type=remove.type='button';show.id='lab-boundary-preview';hide.id='lab-boundary-preview-close';apply.id='lab-boundary-apply';remove.id='lab-boundary-remove';fields.append(show,hide,apply,remove)
 const value=(key)=>inputs.get(key).valueAsNumber
 function available(){const c=context();return canEdit()&&!c.sector&&c.outdoor&&c.extent<=56}
 function draft(){
  const base=structuredClone(read().boundaryTopology?.pairs[0]??defaultBoundaryTopology.pairs[0])
  for(const end of ['a','b']){
   const [axis,side]=inputs.get(end+'-side').value.split(':')
   Object.assign(base[end],{axis,side:Number(side),center:value(end+'-center'),halfWidth:value(end+'-width')/2})
  }
  Object.assign(base,{transform:inputs.get('transform').value,rearmDistance:value('rearmDistance'),arrivalInset:value('arrivalInset'),mistDistance:value('mistDistance')})
  return validateStudioBoundaryTopology({version:1,pairs:[base]},context())
 }
 function sync(){
  const doc=read(),recipe=doc.boundaryTopology??defaultBoundaryTopology,pair=recipe.pairs[0],c=context()
  state.value=doc.boundaryTopology?'Par autorado · A ciano, B dourado. Entrada após passo físico válido; destino bloqueado impede passagem.':'Opcional · mundo exterior residente. Prévia: A ciano, B dourado; sem alterar terreno ou colisões.'
  fields.disabled=!available();remove.disabled=!canEdit()||!doc.boundaryTopology
  for(const end of ['a','b']){const gate=pair[end];inputs.get(end+'-side').value=gate.axis+':'+gate.side;inputs.get(end+'-center').value=String(gate.center);inputs.get(end+'-width').value=String(gate.halfWidth*2);inputs.get(end+'-center').min=-c.extent;inputs.get(end+'-center').max=c.extent;inputs.get(end+'-width').max=c.extent*2}
  for(const key of ['transform','rearmDistance','arrivalInset','mistDistance'])inputs.get(key).value=String(pair[key])
 }
 function attempt(fn){try{fn();error.value=''}catch(e){error.value=e.message}}
 show.onclick=()=>attempt(()=>{if(!available())throw Error('Pause e selecione mundo exterior residente.');preview(studioBoundaryMarkers(draft(),context().extent))})
 hide.onclick=()=>attempt(()=>clear())
 apply.onclick=()=>attempt(()=>{if(!available())throw Error('Pause antes de editar a topologia.');const recipe=draft();edit(doc=>{doc.boundaryTopology=recipe});sync()})
 remove.onclick=()=>attempt(()=>{if(!canEdit())throw Error('Pause antes de desativar.');edit(doc=>{delete doc.boundaryTopology});clear();sync()})
 container.append(panel);sync();return {sync,dispose(){clear();panel.remove()}}
}
