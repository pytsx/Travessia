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
      <label>Controle físico<input id="body-control" type="number" min="0" max="1" step=".05"></label>
      <button id="body-apply">Aplicar ao corpo</button>
      <small>Azul · volumes aproximados. Dourado · massa e pressão. Verde · apoios e juntas. Vermelho · erro.</small>
    </details>`

export function physicalSummary(physical){
  const parts=[]
    if(physical){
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
  }
  $('body-segment').onchange=segmentFields
  $('body-apply').onclick=()=>commit(doc=>{
    const r=doc.articulation
    const s=r.segments.find(s=>s.id===$('body-segment').value)
    r.control=$('body-control').valueAsNumber
    s.mass=$('body-mass').valueAsNumber
    s.radius=$('body-radius').valueAsNumber
    if(s.joint)for(const name of ['min','max'])s.joint[name]=$('body-'+name).valueAsNumber
  })
  return (next,readonly=false)=>{
    spec=next
    panel.hidden=!next.impulse
    if(next.impulse){
      const choice=$('body-segment'), previous=choice.value
      choice.replaceChildren(...next.articulation.segments.map(s=>new Option(s.id,s.id)))
      if(next.articulation.segments.some(s=>s.id===previous))choice.value=previous
    }
    if(next.impulse)segmentFields()
    $('body-apply').disabled=readonly
  }
}
