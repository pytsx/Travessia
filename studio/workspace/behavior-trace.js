// Inspector of actual native behavior receipts, not a behavior simulation.
// One explicit snapshot, fixed tick and bounded native history; no renderer,
// authored state, raycasting, synthetic observation, or action authority.
const n=v=>Number.isFinite(v)?v.toFixed(2):'—'
const modes={track:'visão atual',investigate:'última pista',idle:'sem pista'}
export function behaviorTraceRows(s){
  if(!s)return []
  const i=s.intent
  return [
    ['Estado / decisão',s.state+' · '+s.status+' · '+s.reason],
    ['Percepção',i?modes[i.mode]??i.mode:'Sem passo executado'],
    ['Evidência / fonte',i?.evidence?i.evidence+' · '+(i.source??'—'):'—'],
    ['Passo / tempo',s.tick+' · '+n(s.time)+' s'],
    ['Comando / capacidade',i?i.kind+' · '+(i.capability??'—'):'—'],
    ['Meta solicitada',i?.goal?'X '+n(i.goal.x)+' / Z '+n(i.goal.z):'—'],
    ...s.memory.map(m=>['Memória · '+m.kind+' / '+m.sourceId,
      'X '+n(m.position.x)+' / Z '+n(m.position.z)+' · idade '+n(Math.max(0,s.time-m.observedAt))+' s · expira em '+n(Math.max(0,m.expires-s.time))+' s']),
    ...[...s.history].reverse().map(h=>['Passo '+h.tick,h.from+' → '+h.to+' · '+h.reason+' · '+h.status]),
  ]
}
export function mountBehaviorTrace(container,read){
  const dom=container.ownerDocument
  const element=(parent,tag,text)=>{const e=dom.createElement(tag);if(text)e.textContent=text;parent.append(e);return e}
  const section=element(container,'details')
  section.id='lab-behavior-trace'
  element(section,'summary','Inspeção de comportamento · NPC')
  const controls=element(section,'div')
  controls.className='behavior-trace-controls'
  const label=element(controls,'label','Ator ')
  const select=element(label,'select')
  select.id='lab-behavior-trace-actor'
  const capture=element(controls,'button','Capturar estado atual')
  capture.type='button';capture.id='lab-behavior-trace-capture'
  const status=element(controls,'output')
  status.id='lab-behavior-trace-status';status.setAttribute('aria-live','polite')
  const rows=element(section,'dl')
  rows.id='lab-behavior-trace-rows'
  element(section,'small','Somente leitura da visita jogável. Capture o passo atual; nenhum novo teste de visão ou comando é executado.')
  function clear(message){rows.replaceChildren();status.value=message}
  function sync(){
    const ids=read()?.actorIds()??[],old=select.value
    select.replaceChildren()
    for(const id of ids){const option=element(select,'option','#'+id);option.value=String(id)}
    if(ids.some(id=>String(id)===old))select.value=old
    select.disabled=capture.disabled=!ids.length
    clear(ids.length?'Selecione um NPC e capture o estado.':'Nenhum NPC com comportamento ativo. Jogue a cena para inspecionar.')
  }
  select.onchange=()=>clear('Capture o passo do NPC selecionado.')
  capture.onclick=()=>{
    const s=read()?.inspect(Number(select.value))
    if(!s){sync();return}
    rows.replaceChildren()
    for(const [name,value] of behaviorTraceRows(s)){element(rows,'dt',name);element(rows,'dd',value)}
    status.value='NPC #'+select.value+' · passo '+s.tick+' · instantâneo'
  }
  sync()
  return {sync}
}
