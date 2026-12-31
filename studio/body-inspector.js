import { actions, terrains, directions, npcDocument } from './body-npc.js'

export const npcFields=`<div class="npc-panel" hidden>
  <h2>NPC físico</h2>
  <label>Ação<select id="npc-action"></select></label>
  <label>Terreno<select id="npc-terrain"></select></label>
  <div class="npc-impact">
    <label>Direção do impulso<select id="npc-direction"></select></label>
    <label>Impulso <output id="npc-value"></output><input id="npc-strength" type="range" min="0" max="180" step="1"></label>
  </div>
  <label><input id="npc-recover" type="checkbox"> Tentar levantar</label>
  <label><input id="npc-reach" type="checkbox"> Proteção lateral dos braços</label>
  <label><input id="npc-replant" type="checkbox"> Recuperação por carga das solas · experimental</label>
  <div id="npc-free" hidden>
    <p>Segure W / S para andar e A / D para virar. Espaço aplica o impulso. O ângulo acompanha o corpo.</p>
    <p>Ao voltar no tempo, o próximo comando substitui os seguintes. Salvar preserva a tomada.</p>
    <button id="npc-clear">Limpar comandos</button>
  </div>
  <label><input id="npc-overlay" type="checkbox"> Mostrar apoios e volumes</label>
  <div id="npc-live" style="font:12px/1.5 system-ui;white-space:pre-line;font-variant-numeric:tabular-nums" hidden></div>
  <label><input id="npc-base" type="checkbox"> Só referência do catálogo</label>
  <button id="npc-export">Exportar NPC em HTML</button>
</div>`

export function npcInspector(panel,{edit,redraw,exportNpc}){
  const get=k=>panel.querySelector('#npc-'+k)
  const fields={terrain:terrains,direction:directions,action:actions}
  for(const [key,choices] of Object.entries(fields)){
    for(const [id,label] of Object.entries(choices))get(key).add(new Option(label,id))
  }
  for(const key of [...Object.keys(fields),'strength','recover']){
    const el=get(key)
    el.onchange=()=>edit(d=>{
      if(key==='terrain')el.blur()
      d.npc[key]=key==='recover'?el.checked:key==='strength'?el.valueAsNumber:el.value
      if(key==='action'){
        delete d.commands
        d.steps=npcDocument(d.articulation,d.npc).steps
        el.blur()
      }
    },0)
  }
  const responses={reach:'adaptiveReach',replant:'bilateralReplant'}
  for(const [control,field] of Object.entries(responses))get(control).onchange=()=>edit(d=>{
    if(get(control).checked)d.npc[field]=true
    else delete d.npc[field]
  },0)
  const value=()=>{get('value').value=get('strength').value+' N·s'}
  get('strength').oninput=value
  get('overlay').onchange=()=>redraw(false)
  get('base').onchange=()=>redraw(true)
  get('export').onclick=exportNpc
  get('clear').onclick=()=>edit(d=>{delete d.commands},0)
  return {
    telemetry(row){
      const output=get('live')
      output.hidden=!get('overlay').checked
      if(output.hidden)return
      if(!row?.control){output.textContent='Sem motores articulares ativos';return}
      const phases={balance:'Equilíbrio',protect:'Proteção',yield:'Absorção',settle:'Acomodação',
        rest:'Repouso',brace:'Preparação',press:'Apoio',gather:'Flexão',transfer:'Transferência',
        extend:'Extensão','settle-up':'Estabilização'}
      const names={shoulder:'Ombro',elbow:'Cotovelo',knee:'Joelho'}
      const gains=row.drives.map(j=>names[j.role]+'   '+j.stiffness.toFixed(1)+'   /   '+j.damping.toFixed(1))
      output.textContent=[phases[row.control.stage]+' · lado esquerdo',
        'Rigidez (N·m/rad) / amortecimento (N·m·s/rad)',...gains,
        'Assistência angular   '+row.control.assistNm.toFixed(1)+' N·m'].join('\n')
    },
    get base(){return get('base').checked},
    get overlay(){return get('overlay').checked},
    reset(){get('base').checked=get('overlay').checked=false},
    refresh(npc,readonly){
      panel.hidden=!npc
      if(!npc)return
      for(const key of [...Object.keys(fields),'strength','recover']){
        get(key).disabled=readonly
        if(key==='recover')get(key).checked=npc[key]
        else get(key).value=npc[key]
      }
      panel.querySelector('.npc-impact').hidden=!['route','push'].includes(npc.action)
      get('recover').parentElement.hidden=!['route','push','free'].includes(npc.action)
      for(const [control,field] of Object.entries(responses)){
        get(control).checked=npc[field]===true
        get(control).disabled=readonly
        get(control).parentElement.hidden=get('recover').parentElement.hidden
      }
      get('free').hidden=npc.action!=='free'
      get('clear').disabled=readonly
      value()
    },
  }
}

// One panel for the Studio document and the native regression fixture.
export const physicalFields=`<details id="body-physical" hidden open><summary>Corpo físico</summary>
      <label>Segmento<select id="body-segment"></select></label>
      <div class="row">
        <label>Massa (kg)<input id="body-mass" type="number" min=".01" max="2000" step=".1"></label>
        <label>Raio (m)<input id="body-radius" type="number" min=".002" max="2" step=".001"></label>
      </div>
      <div class="row">
        <label>Mínimo (rad)<input id="body-min" type="number" step=".01"></label>
        <label>Máximo (rad)<input id="body-max" type="number" step=".01"></label>
      </div>
      <label hidden>Flexão ao levantar (rad)<input id="body-gather" type="number" step=".01"></label>
      <label>Controle físico<input id="body-control" type="number" min="0" max="1" step=".05"></label>
      <button id="body-apply">Aplicar ao corpo</button>
      <small>Azul · volumes aproximados. Dourado · massa e pressão. Verde · apoios e juntas. Vermelho · erro.</small>
    </details>`

export function physicalSummary(physical){
  const parts=[]
    if(physical){
      if(physical.owner){
        const labels={supported:'Apoiado',unbalanced:'Ajustando',unsupported:'Sem apoio',unreachable:'Fora de alcance',
          balancing:'Equilibrando',stepping:'Reagindo',controlled:'Estável',falling:'Queda',resting:'Repouso',
          rising:'Levantando',handoff:'Retomando'}
        const margin=physical.margin==null?'sem base':(1000*physical.margin).toFixed(0)+' mm de margem'
        return [labels[physical.state]??physical.state,physical.pads+(physical.pads===1?' apoio':' apoios'),margin,physical.mass.toFixed(1)+' kg',
          Number(physical.acceptedNs.toFixed(1))+' N·s',physical.owner.toUpperCase()+(physical.recovery==='blocked'?' · Retomada bloqueada':'')].join(' · ')
      }
      const states={supported:'Apoiado',balancing:'Equilibrando',stepping:'Passo de recuperação',controlled:'Estável',falling:'Queda',resting:'Repouso',rising:'Levantando'}
      parts.push(states[physical.state]??physical.state,physical.contacts+' contatos',
        physical.mass.toFixed(1)+' kg',physical.axes+' eixos ativos','Penetração '+(physical.depth*1000).toFixed(1)+' mm',
        'Erro '+(physical.gap*1000).toFixed(1)+' mm','Centro de massa '+physical.height.toFixed(2)+' m')
    }
  return parts.join(' · ')
}

export function fitAnatomy(stage,model,doc,next){
    if(next.impulse){
      next.articulation=stage.anatomy(model,next.articulation)
      if(next.stand&&!doc.articulation){
        next.articulation.recovery={strength:1,seconds:8,slope:.8}
        next.articulation.segments[1].joint.swing=[[-.45,.45],[-.4,.4]]
      }
      if(next.stand&&!next.articulation.recovery)throw Error('Configure a recuperação')
      doc={...doc,articulation:next.articulation}
    }
  return doc
}

export function physicalInspector(panel,commit){
  const $=id=>panel.querySelector("#"+id)
  let spec
  function segmentFields(){
    const s=spec.articulation.segments.find(s=>s.id===$('body-segment').value)
    for(const name of ['min','max']){
      $('body-'+name).disabled=!s.joint
      $('body-'+name).value=s.joint?.[name]??''
    }
    $('body-mass').value=s.mass
    $('body-radius').value=s.radius
    $('body-control').value=spec.articulation.control
    $('body-gather').parentElement.hidden=s.joint?.gather===undefined
    $('body-gather').value=s.joint?.gather??''
  }
  $('body-segment').onchange=segmentFields
  $('body-apply').onclick=()=>commit(doc=>{
    const r=doc.articulation
    const s=r.segments.find(s=>s.id===$('body-segment').value)
    r.control=$('body-control').valueAsNumber
    s.mass=$('body-mass').valueAsNumber
    s.radius=$('body-radius').valueAsNumber
    if(s.joint)for(const name of ['min','max'])s.joint[name]=$('body-'+name).valueAsNumber
    if(s.joint?.gather!==undefined)s.joint.gather=$('body-gather').valueAsNumber
  })
  return (next,readonly=false)=>{
    spec=next
    panel.hidden=!next.impulse&&!next.npc
    if(!panel.hidden){
      const choice=$('body-segment'), previous=choice.value
      choice.replaceChildren(...next.articulation.segments.map(s=>new Option(s.id,s.id)))
      if(next.articulation.segments.some(s=>s.id===previous))choice.value=previous
    }
    if(!panel.hidden)segmentFields()
    $('body-apply').disabled=readonly
  }
}
