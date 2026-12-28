import {fixedStep} from '@travessia/engine'
import {supportsOperations,entityOperationActions,operationActionLabels,operationSteps,editStudioOperations,operationTrace} from './operations-authoring.js'

// Autonomous panel, mounted by the Studio host on its existing inspector.
// No global selectors, history instance, runtime, world renderer, or storage.
const markup=`
  <summary>Interações e objetivos</summary>
  <small id="ops-limit">Ações reais e objetivos em sequência. A prévia não altera o mundo autorado.</small>
  <fieldset id="ops-fields">
    <label>Etapa<select id="ops-step"></select></label>
    <div class="studio-actions">
      <button id="ops-up" type="button" aria-label="Subir etapa">↑</button>
      <button id="ops-down" type="button" aria-label="Descer etapa">↓</button>
      <button id="ops-remove" type="button">Remover etapa</button>
    </div>
    <label>Tipo<select id="ops-kind">
      <option value="interaction">Interação com objeto</option>
      <option value="reach">Alcançar marcador</option>
      <option value="hold">Permanecer na área</option>
    </select></label>
    <label id="ops-entity-row">Objeto<select id="ops-entity"></select></label>
    <label id="ops-action-row">Ação<select id="ops-action"></select></label>
    <div id="ops-marker-row" hidden>
      <div class="studio-coordinate">
        <label>X (m)<input type="number" id="ops-x" step=".5" min="-31.75" max="31.75" value="0"/></label>
        <label>Z (m)<input type="number" id="ops-z" step=".5" min="-31.75" max="31.75" value="0"/></label>
      </div>
      <label>Raio (m)<input type="number" id="ops-radius" step=".25" min=".25" max="16" value="1"/></label>
      <label id="ops-duration-row" hidden>Duração (s)<input type="number" id="ops-duration" step="any" min=".016666" max="600" value="2"/></label>
      <small id="ops-hold-help" hidden>Tempo de simulação, arredondado ao tick mais próximo. Sair ou perder apoio reinicia.</small>
    </div>
    <label>Rótulo<input id="ops-label" maxlength="80" autocomplete="off" value="Ativar checkpoint"/></label>
    <div class="studio-actions">
      <button type="button" id="ops-add">Adicionar etapa</button>
      <button type="button" id="ops-update">Atualizar etapa</button>
    </div>
  </fieldset>
  <output id="ops-status" role="status"></output>
`
const option=(doc,label,value)=>{const o=doc.createElement('option');o.textContent=label;o.value=String(value);return o}
export function mountOperationsPanel({mount,readDocument,commit,resolveAsset}){
  const dom=mount.ownerDocument,panel=dom.createElement('details')
  panel.id='ops-panel';panel.innerHTML=markup;mount.append(panel)
  const el=id=>panel.querySelector('#ops-'+id)
  let selected=null,selectedKind=null,length=0
  const status=message=>{el('status').textContent=message}
  function choices(doc,entityId,actionId){
    const entities=doc.entities.filter(e=>entityOperationActions(doc,e,resolveAsset).length)
    el('entity').replaceChildren(...entities.map(e=>option(dom,'#'+e.id+' · '+e.kind,e.id)))
    if(entities.some(e=>e.id===entityId))el('entity').value=String(entityId)
    const entity=entities.find(e=>e.id===Number(el('entity').value))
    const actions=entityOperationActions(doc,entity,resolveAsset)
    el('action').replaceChildren(...actions.map(a=>option(dom,operationActionLabels[a],a)))
    if(actions.includes(actionId))el('action').value=actionId
  }
  function layout(){
    const interaction=el('kind').value==='interaction'
    el('entity-row').hidden=el('action-row').hidden=!interaction
    el('marker-row').hidden=interaction
    const hold=el('kind').value==='hold'
    el('duration-row').hidden=el('hold-help').hidden=!hold
    el('add').disabled=length>=128||interaction&&!el('entity').value
    el('update').disabled=!selected||selectedKind!==el('kind').value||(interaction&&!el('entity').value)
  }
  function show(doc=readDocument(),preserveDraft=false){
    const supported=supportsOperations(doc)
    el('fields').disabled=!supported
    el('limit').textContent=supported?'Ações reais e objetivos em sequência. A prévia não altera o mundo autorado.':
      'Dimensão de mundo inválida para operações autoradas.'
    const limit=doc.worldSize===256?127.75:31.75
    for(const key of ['x','z']){el(key).min=String(-limit);el(key).max=String(limit)}
    const list=operationSteps(doc);length=list.length
    if(!list.some(o=>o.id===selected))selected=list[0]?.id??null
    el('step').replaceChildren(...list.map((o,i)=>option(dom,(i+1)+' · '+(o.target??o.marker).label,o.id)))
    if(selected)el('step').value=selected
    const i=list.findIndex(o=>o.id===selected),step=list[i];selectedKind=step?.kind??null
    el('remove').disabled=i<0;el('up').disabled=i<=0;el('down').disabled=i<0||i>=list.length-1
    choices(doc,preserveDraft?Number(el('entity').value):step?.target?.entityId,preserveDraft?el('action').value:step?.target?.actionId)
    if(step&&!preserveDraft){
      el('kind').value=step.kind;el('label').value=(step.target??step.marker).label
      if(step.marker){el('x').value=step.marker.x;el('z').value=step.marker.z;el('radius').value=step.marker.radius}
      if(step.kind==='hold')el('duration').value=String(Number((step.durationTicks*fixedStep).toFixed(6)))
    }
    layout()
  }
  const durationTicks=()=>{
    const seconds=el('duration').valueAsNumber
    if(!Number.isFinite(seconds)||seconds<fixedStep||seconds>36000*fixedStep)throw Error('Duração deve estar entre um tick (1/60 s) e 600 s.')
    return Math.round(seconds/fixedStep)
  }
  const draft=()=>el('kind').value==='interaction'?{kind:'interaction',entityId:Number(el('entity').value),actionId:el('action').value,label:el('label').value.trim()}:
    {kind:el('kind').value,x:el('x').valueAsNumber,z:el('z').valueAsNumber,radius:el('radius').valueAsNumber,label:el('label').value.trim(),
      ...(el('kind').value==='hold'?{durationTicks:durationTicks()}:{})}
  function command(type,direction){
    try{
      const next=editStudioOperations(readDocument(),{type,id:selected,direction,step:type==='add'||type==='update'?draft():undefined},resolveAsset)
      // The editor host commits via its existing validated history, not this
      // panel. If it rejects, selection/fields remain as they were.
      if(commit(next.recipe)===false)throw Error('O documento recusou a edição.')
      selected=next.selection
      show()
      status('Etapas salvas no documento.')
    }catch(error){status(error.message)}
  }
  el('step').onchange=()=>{selected=el('step').value;show()}
  el('kind').onchange=()=>{
    el('label').value=el('kind').value==='reach'?'Chegar ao marco':el('kind').value==='hold'?'Permanecer na área':operationActionLabels[el('action').value]??'Interagir'
    show(readDocument(),true)
  }
  el('entity').onchange=()=>{choices(readDocument(),Number(el('entity').value));layout()}
  el('action').onchange=()=>{el('label').value=operationActionLabels[el('action').value]??'Interagir'}
  el('add').onclick=()=>command('add')
  el('update').onclick=()=>command('update')
  el('remove').onclick=()=>command('remove')
  el('up').onclick=()=>command('move',-1)
  el('down').onclick=()=>command('move',1)
  show()
  return Object.freeze({refresh(){try{show()}catch(error){status(error.message)}},dispose(){panel.remove()}})
}

// Mount in the existing play HUD, separate from editor controls. The host
// supplies its actual accepted trace (never inferred from animation/focus).
export function mountOperationsTrace(mount){
  const dom=mount.ownerDocument,output=dom.createElement('output')
  output.id='ops-runtime';output.setAttribute('aria-label','Objetivo autorado');output.hidden=true
  const holdProgress=dom.createElement('progress')
  holdProgress.id='ops-hold-progress';holdProgress.hidden=true
  holdProgress.setAttribute('aria-label','Permanência contínua na área')
  mount.append(output,holdProgress)
  let lastText='',lastTitle=''
  return Object.freeze({
    update(authoring,state,accepted){
      const trace=operationTrace(authoring,state,accepted)
      output.hidden=!state
      holdProgress.hidden=!trace.hold
      if(trace.hold){
        holdProgress.max=trace.hold.durationTicks;holdProgress.value=trace.hold.elapsedTicks
      }
      const title=trace.trace.map(e=>'Tick '+e.tick+' · '+e.text).join('\n')
      const text=trace.title+(trace.progress?' · '+trace.progress:'')+
        (trace.hold?' · '+(trace.hold.elapsedTicks*fixedStep).toFixed(1)+' / '+(trace.hold.durationTicks*fixedStep).toFixed(1)+' s':'')+
        (trace.trace.length?' · '+trace.trace.at(-1).text+' (tick '+trace.trace.at(-1).tick+')':'')
      if(title!==lastTitle){output.title=lastTitle=title}
      if(text!==lastText){output.textContent=lastText=text}
    },
    clear(){output.hidden=holdProgress.hidden=true;holdProgress.value=0;output.textContent=lastText='';output.title=lastTitle=''},
    dispose(){output.remove();holdProgress.remove()}
  })
}
