import {actors} from '@travessia/engine/humans'
import {prepareCharacters} from '@travessia/engine/character-controller'
import {bodyCatalog} from '@travessia/engine/body-catalog'
import {examples,previewRecipe} from './body-preview.js'
import {bodyStage} from './body-stage.js'

export function bodyEditor(root,project,item){
const $=id=>root.querySelector('#'+id)
const controller=new AbortController()
const {signal}=controller
let dispose

const names={
  rest:'Repouso',crouch:'Cócoras',sit:'Sentar',seated:'Sentado',stand:'Levantar',kneel:'Ajoelhar',
  kneeling:'De joelhos','rise-knee':'Erguer-se',reach:'Alcançar',pickup:'Pegar',carry:'Carregar',
  brace:'Apoiar',push:'Empurrar',pull:'Puxar',release:'Soltar',wave:'Acenar',beckon:'Chamar',
  point:'Apontar',greet:'Cumprimentar',surprise:'Surpresa',imbalance:'Desequilíbrio',stumble:'Tropeço',recover:'Recuperar',
}
const labels={load:'Transporte',balance:'Equilíbrio',social:'Gestos sociais',posture:'Posturas',force:'Apoio e força'}
root.innerHTML=`
<style>
  #work{display:grid;grid-template-columns:minmax(0,1fr) 336px;max-width:1800px;margin:auto;gap:22px;padding:24px}
  #work h2{margin:0 0 14px}#work aside{padding:20px;border-radius:12px}
  #stage{position:relative;border-radius:12px;overflow:hidden;background:#23333e}
  #screen{width:100%;display:block;aspect-ratio:100/48}
  #stage div{position:absolute;top:14px;background:#101518bd;padding:7px 10px;border-radius:5px;font-size:12px}
  #stage:after{position:absolute;content:"";height:100%;top:0;left:50%;border-left:2px solid #101518}
  .toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:12px 0}
  .toolbar b{margin-right:auto;font-size:19px;font-weight:550}
  #work button[aria-pressed=true]{color:var(--gold);border-color:var(--gold)}
  #cursor{flex:1;padding:0;accent-color:var(--gold)}
  #tracks{display:flex;flex-wrap:wrap;gap:6px}
  #tracks button{font-size:12px;padding:8px;text-align:left}
  #tracks small{display:block;font-variant-numeric:tabular-nums}
  #measure{color:#9ddacb;min-height:22px;margin:15px 0}
  #clock{font-variant-numeric:tabular-nums}
  #json{width:100%;resize:vertical;min-height:240px;background:#0e1519;color:#dbe7e9;padding:10px;border:1px solid #394247;border-radius:6px;font:13px/1.55 monospace}
  #message{color:#eec790;margin:8px 0}#work a,header a{color:var(--gold)}
  @media(max-width:940px){#work{grid-template-columns:1fr;padding:10px}#work aside{padding:12px}}
</style>
<header><strong>Travessia <span>Studio</span></strong><a href="?" id="back">Voltar à cena</a>
<label id="destination" hidden>Nome no projeto <input id="body-key" value="postura" maxlength="48"></label>
<button id="body-store" hidden>Salvar no projeto</button>
<button id="read">Abrir JSON</button><input type="file" id="upload" hidden accept=".json">
<button class="primary" id="download">Salvar JSON</button></header>
<div id="work">
  <div>
    <div class="toolbar"><b>Corpo inteiro</b><select id="preset" aria-label="Ensaio"></select>
    <select id="model" aria-label="Manequim"><option value="man">Masculino</option><option value="woman">Feminino</option></select>
    <button id="native">A · Base</button><button id="layer">B · Ações</button></div>
    <div id="stage"><canvas id="screen"></canvas><div style="left:14px">1P · Jogador</div><div style="left:calc(50% + 14px)">3P · Corpo inteiro</div></div>
    <div class="toolbar"><button id="play" class="primary">Reproduzir</button><button id="home">Início</button>
    <input id="cursor" type="range" aria-label="Tempo" min="0" step=".001"><span id="clock"></span></div>
    <div id="measure" aria-live="off">Preparando os dois manequins…</div>
    <h2>Sequência</h2><div id="tracks"></div>
    <p><small>Selecione uma etapa para ver a pose. A e B repetem a mesma simulação física. A mantém os clipes nativos. B combina tronco, braços, IK e gestos.</small></p>
  </div>
  <aside>
    <h2>Receita · v1.0.0</h2>
    <label>Adicionar ação<select id="action"></select></label>
    <div class="row"><label>Duração (s)<input id="duration" type="number" min=".12" max="30" step=".05"></label>
    <label>Intensidade<input id="gain" type="number" min="0" max="1" step=".05" value="1"></label></div>
    <div class="row"><button id="add">Adicionar</button><button id="apply" class="primary">Aplicar JSON</button></div>
    <details id="body-physical" hidden open><summary>Corpo físico</summary>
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
    </details>
    <div id="message" role="status"></div>
    <details><summary>JSON avançado</summary><textarea id="json" spellcheck="false" rows="16" aria-label="Receita JSON"></textarea></details>
    <small>Use at para sobrepor etapas, priority para escolher a prioridade e side para o lado (l ou r). Os alvos desta prévia são seat e case. O transporte exige que a mesma mão tenha pegado a maleta.</small>
  </aside>
</div>`

const json=$('json'), cursor=$('cursor'), message=$('message')
if(!project)json.parentElement.open=true
for(const [id,label] of Object.entries(labels))$('preset').add(new Option(label,id))
$('preset').add(new Option('Queda e retomada','recovery'))
$('preset').add(new Option('Impacto físico','impulse'))
for(const [id,label] of Object.entries(names))$('action').add(new Option(label,id))
function edit(){ $('duration').value=bodyCatalog.actions[$('action').value].duration }
$('action').onchange=edit
edit()
async function start(){
  const [library]=await Promise.all([actors(),prepareCharacters()])
  if(signal.aborted)return
  const stage=bodyStage($('screen'),library)
  let spec,base=false,playing=false,elapsed=0,last
  let request
  function pause(){cancelAnimationFrame(request);playing=false;$('play').textContent='Reproduzir'}
  function draw(){
    const state=stage.render()
    elapsed=state.elapsed
    cursor.value=elapsed
    $('clock').textContent=elapsed.toFixed(2)+' / '+spec.recipe.duration.toFixed(2)+' s'
    const row=state.rows[0]
    const physical=state.articulation
    const parts=[base?'A · Base nativa':'B · '+(names[row?.action]??'Fim')]
    if(row?.fallback)parts.push('Pose base ('+row.fallback+')')
    if(row?.palm)parts.push('Distância à alça '+(row.palm.error*1000).toFixed(1)+' mm')
    if(state.object)parts.push(state.held?'Maleta na mão':'Maleta livre')
    if(physical){
      const states={supported:'Apoiado',balancing:'Equilibrando',stepping:'Passo de recuperação',controlled:'Estável',falling:'Queda',resting:'Repouso',rising:'Levantando'}
      parts.push(states[physical.state]??physical.state,physical.contacts+' contatos',
        physical.mass.toFixed(1)+' kg',physical.axes+' eixos ativos','Penetração '+(physical.depth*1000).toFixed(1)+' mm',
        'Erro '+(physical.gap*1000).toFixed(1)+' mm','Centro de massa '+physical.height.toFixed(2)+' m')
    }
    $('measure').textContent=parts.join('   ·   ')
    for(const [i,b] of [...$('tracks').children].entries()){
      const s=spec.recipe.steps[i]
      b.setAttribute('aria-pressed',elapsed>=s.at&&elapsed<s.end)
    }
    if(state.done)pause()
    if(__TEST__){
      $('screen').proof=JSON.parse(JSON.stringify(state))
      $('screen').advanceBody=dt=>{pause();stage.advance(dt);draw()}
    }
  }
  function seek(t){
    pause()
    stage.reset(spec,$('model').value,base)
    stage.advance(t)
    draw()
  }
  function load(doc){
    const next=previewRecipe(doc)
    if(next.impulse){
      next.articulation=stage.anatomy($('model').value,next.articulation)
      if(next.stand&&!doc.articulation){
        next.articulation.recovery={strength:1,seconds:8,slope:.8}
        next.articulation.segments[1].joint.swing=[[-.45,.45],[-.4,.4]]
      }
      if(next.stand&&!next.articulation.recovery)throw Error('Configure a recuperação')
      doc={...doc,articulation:next.articulation}
    }
    $('body-physical').hidden=!next.impulse
    if(next.impulse){
      const choice=$('body-segment'), previous=choice.value
      choice.replaceChildren(...next.articulation.segments.map(s=>new Option(s.id,s.id)))
      if(next.articulation.segments.some(s=>s.id===previous))choice.value=previous
    }
    spec=next
    if(next.impulse)segmentFields()
    json.value=JSON.stringify(doc,null,2)
    cursor.max=spec.recipe.duration
    $('tracks').replaceChildren()
    for(const s of spec.recipe.steps){
      const button=document.createElement('button'),time=document.createElement('small')
      button.textContent=names[s.action]
      time.textContent=s.at.toFixed(2)+' s'
      button.append(time)
      button.onclick=()=>seek(s.at+s.duration*.5)
      $('tracks').append(button)
    }
    seek(0)
    message.textContent='Receita carregada.'
    const store=$('body-store')
    if(store)store.disabled=!!next.impulse
    if(next.impulse)message.textContent='Ensaio físico experimental. Use Salvar JSON para guardar a anatomia e o impulso.'
  }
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
  $('body-apply').onclick=safely(()=>{
    const doc=JSON.parse(json.value),r=doc.articulation
    const s=r.segments.find(s=>s.id===$('body-segment').value)
    r.control=$('body-control').valueAsNumber
    s.mass=$('body-mass').valueAsNumber
    s.radius=$('body-radius').valueAsNumber
    if(s.joint)for(const name of ['min','max'])s.joint[name]=$('body-'+name).valueAsNumber
    load(doc)
  })
  function safely(fn){
    return async()=>{try{await fn()}catch(err){message.textContent='Receita inválida · '+err.message}}
  }
  function compare(a){
    base=a
    $('native').setAttribute('aria-pressed',a)
    $('layer').setAttribute('aria-pressed',!a)
    if(spec)seek(elapsed)
  }
  function play(now){
    if(!playing)return
    stage.advance(Math.min(.12,Math.max(0,(now-last)/1000)))
    last=now
    draw()
    if(playing)request=requestAnimationFrame(play)
  }
  $('play').onclick=()=>{
    if(playing)return pause()
    if(elapsed>=spec.recipe.duration)seek(0)
    playing=true
    $('play').textContent='Pausar'
    last=performance.now()
    request=requestAnimationFrame(play)
  }
  $('home').onclick=()=>seek(0)
  cursor.onchange=()=>seek(+cursor.value)
  $('model').onchange=()=>seek(elapsed)
  $('preset').onchange=()=>load(examples[$('preset').value])
  $('native').onclick=()=>compare(true)
  $('layer').onclick=()=>compare(false)
  $('apply').onclick=safely(()=>load(JSON.parse(json.value)))
  $('add').onclick=safely(()=>{
    const doc=JSON.parse(json.value),action=$('action').value,def=bodyCatalog.actions[action]
    const step={action,duration:+$('duration').value,intensity:+$('gain').value}
    if(def.target==='required')step.target=def.ik==='seat'?'seat':'case'
    doc.steps.push(step)
    load(doc)
    $('tracks').lastChild.click()
  })
  if(project){
    $('destination').hidden=$('body-store').hidden=false
    $('body-key').value=item?.key??'postura'
    $('body-store').onclick=safely(()=>{
      const data=JSON.parse(json.value)
      previewRecipe(data)
      project.save('body',$('body-key').value,data)
      message.textContent='Salva no projeto. Vincule a um humano no inspetor.'
    })
  }
  $('download').onclick=safely(()=>{
    const doc=JSON.parse(json.value)
    previewRecipe(doc)
    if(doc.impulse)stage.anatomy($('model').value,doc.articulation)
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}))
    link.download='travessia-corpo.json'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),1000)
  })
  $('read').onclick=()=>$('upload').click()
  $('upload').onchange=safely(async()=>{
    const file=$('upload').files[0]
    if(!file)return
    $('upload').value=''
    if(file.size>65536)throw Error('Limite de 64 KiB')
    load(JSON.parse(await file.text()))
  })
  dispose=()=>{pause();stage.dispose()}
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()},{signal})
  window.addEventListener('keydown',e=>{if(e.key==='Escape')pause()},{signal})
  window.addEventListener('resize',draw,{signal})
  window.addEventListener('pagehide',e=>{pause();if(!e.persisted)dispose()},{signal})
  compare(false)
  const initial=project?'social':'load'
  $('preset').value=initial
  load(item?.data??examples[initial])
}
start().catch(err=>{message.textContent=err.message;console.error(err)})
return ()=>{controller.abort();dispose?.()}
}

export function bodyDialog(project,item){
  const dialog=document.createElement('dialog')
  dialog.id='body-space'
  dialog.setAttribute('aria-label','Composição de corpo inteiro')
  const host=document.createElement('div')
  dialog.append(host)
  const root=host.attachShadow({mode:'open'})
  document.body.append(dialog)
  const close=bodyEditor(root,project,item)
  for(const style of document.head.querySelectorAll('style'))root.prepend(style.cloneNode(true))
  root.querySelector('#back').onclick=e=>{e.preventDefault();dialog.close()}
  dialog.onclose=()=>{close();dialog.remove()}
  dialog.showModal()
}
