import {domains} from '../training/domains.js'
import {trainingStudyStorage} from '../training/storage.js'
import {trainerClient,trainable,approvedReviews} from './trainer-client.js'
import {makeTrainerRequest,trainerRequestReceipt,readTrainerResult} from './trainer-exchange.js'
import {initialMotor} from '@travessia/engine/motor-learning'
import {readMotorPolicy,recoveryContract,rescueContract} from '@travessia/engine/articulated-research-v1'
import {npcDocument,compileNpc} from '../body-npc.js'
import {condition,benchmark} from './conditions.js'
import {replayPair} from './replay.js'
import {openRound,nextRollout,closeRound,qualify,restoreExperiment,newExperiment,fingerprint,evidence,suggestedEpisode,resumeMotorStudy,requireMotorSelection} from './experiment.js'

const fmt=(n,i=1)=>n==null?'—':Number(n).toFixed(i).replace('.',',')
const names={walk:'Queda em marcha',oblique:'Impacto oblíquo',rear:'De costas',side:'Lateral',slope:'Rampa',
  steps:'Degraus',double:'Impactos seguidos',barrier:'Obstáculo',balance:'Marcha livre',shoulder:'Ombro',brake:'Frenagem',turn:'Mudança de direção'}
const phases={brace:'Preparação',press:'Apoio',gather:'Flexão',transfer:'Transferência',extend:'Extensão','settle-up':'Estabilização',
  balance:'Equilíbrio',settle:'Acomodação',yield:'Absorção',protect:'Proteção',rest:'Repouso',falling:'Queda',rising:'Retomada',controlled:'Estável',
  resting:'Repouso',handoff:'Transição',supported:'Apoio',balancing:'Equilíbrio',stepping:'Passo'}
const votes={A:'Prefiro A',B:'Prefiro B',approve:'Aprovar B',reject:'Reprovar B',unsure:'Inconclusivo'}
const reasons=['Movimento convincente','Perda de equilíbrio','Pé deslizando','Mão sem apoio','Rigidez','Postura estranha','Interpenetração','Retomada pouco natural','Outro']
const download=(file,data)=>{
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}))
  link.download=file;link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),10000)
}
const number=(k,label,min,max,value,step=1)=>`<label>${label}<input data-m="${k}" type="number" min="${min}" max="${max}" value="${value}" step="${step}"></label>`
const isRescue=p=>p?.contract?.schema===rescueContract.schema
const isRecovery=p=>isRescue(p)||p?.contract?.schema===recoveryContract.schema
const labelFor=p=>p?'v'+p.generation+' · '+fingerprint(p)+' · R'+p.contract.schema.split('/').at(-1):'Físico de pesquisa · sem rede'
const path=(values,max)=>values.map((n,i)=>(i?'L':'M')+(i*600/Math.max(1,values.length-1)).toFixed(1)+' '+(60-Math.min(1,n/max)*54).toFixed(1)).join(' ')
const tag=(title,body)=>`<div class="section">${title}</div>${body}`

async function makeWorker(){
  const base64=document.getElementById('studio-motor-worker').textContent
  const binary=Uint8Array.from(atob(base64),c=>c.charCodeAt(0))
  const gzip=new Blob([binary]).stream().pipeThrough(new DecompressionStream('gzip'))
  const url=URL.createObjectURL(new Blob([await new Response(gzip).arrayBuffer()],{type:'text/javascript'}))
  try{return new Worker(url)}finally{URL.revokeObjectURL(url)}
}
export function mountMotor(root,{pause,host,commit,library,read,refresh,playGame}){
  const screen=root.querySelector('#body-screen'),canvas=screen.querySelector('canvas')
  const open=document.createElement('button')
  open.id='motor-open';open.textContent='Treinamento neural · motor';open.hidden=true
  root.querySelector('.hs-tools').prepend(open)
  const nodes=[],hide=[]
  function slot(css,kind,html,replace=true){
    const parent=root.querySelector(css),panel=document.createElement('div')
    if(replace)hide.push(...parent.children)
    panel.className='ml ml-'+kind
    panel.hidden=true;panel.innerHTML=html
    parent.append(panel);nodes.push(panel)
    return panel
  }
  slot('.hs-bar','bar',`<div class="line"><strong>Movimento · experimental</strong><button data-m="focus">Avaliar tomada</button>
    <button data-m="exit">Voltar ao NPC</button><button data-m="save">Salvar estudo</button><button data-m="load">Abrir estudo</button>
    <button data-m="export">Política JS · JSON</button><button data-m="import">Importar política</button>
    <button data-m="revert">Reverter B</button>
    <input type="file" accept=".json" data-m="file" hidden><button class="prime" data-m="apply">Testar B no NPC</button><button class="prime" data-m="game">Testar B na Divina</button><button data-m="gameDownload">Baixar teste da Divina</button></div>`)
  slot('.hs-shelf','left',`
    ${tag('01   /   Cenário','<h2>Ensaio físico</h2>')}
    <label>Experiência<select data-m="scenario"><option value="custom">Configurar impacto</option><option value="doc">Tomada deste NPC</option></select></label>
    <div data-m="custom">
      <div class="cols">${number('force','Impulso · N·s',0,180,48,.5)}${number('angle','Direção · °',-180,180,-45)}</div>
      <div class="cols"><label>Terreno<select data-m="terrain"><option value="flat">Plano</option><option value="slope">Rampa</option><option value="steps">Escada</option></select></label>
      <label>Início<select data-m="start"><option value="idle">Em pé</option><option value="walk">Marcha</option><option value="turn">Curva</option></select></label></div>
      <details><summary>Corpo e superfície</summary>
        <label>Alvo<select data-m="site"><option value="pelvis">Pelve</option><option value="chest">Tórax</option><option value="shoulder_r">Ombro direito</option><option value="shoulder_l">Ombro esquerdo</option></select></label>
        <div class="cols">${number('mass','Massa · ×',.6,1.5,1,.05)}${number('friction','Atrito',0,2,.95,.05)}
        ${number('slope','Rampa · °',-25,25,10)}${number('step','Degrau · cm',3,25,10)}
        ${number('block','Barreira · cm',0,120,0)}${number('scale','Escala · ×',.85,1.15,1,.01)}
        ${number('speed','Marcha · m/s',.55,3.15,1.2,.05)}</div>
        <label><input data-m="twice" type="checkbox"> Repetir impacto</label>
        <label><input data-m="internal" type="checkbox"> Só torques internos</label>
        <small>A barreira aparece no plano. A opção interna desliga a assistência angular nos dois corpos.</small>
      </details>
    </div>
    <div class="line"><button data-m="specialist">Recuperação R5</button><button data-m="rescue" class="prime">Apoio R6</button></div>
    <small data-m="skill"></small>
    <button data-m="suggest" class="prime wide">Próximo episódio sugerido</button><small data-m="suggestReason">Sugestões ampliam a cobertura dos comportamentos.</small>
    <button data-m="compare" class="wide">Simular A e B</button>
    <button data-m="pin" class="wide">Guardar caso</button>
    <details><summary>Testes reservados · A/B</summary>
      <label>Conjunto<select data-m="panel"><option value="fresh">Inédito</option><option value="shift">Inédito · extremos</option><option value="historical">Histórico R4</option><option value="outside">Extremos R5</option></select></label>
      <div class="cols">${number('panelNumber','Caso · 1 a 48',1,48,1)}<button data-m="replayTest">Comparar</button></div>
      <small>O Studio guarda a avaliação fora do treino.</small>
    </details>
    <div class="block">${tag('02   /   Aprendizagem','<h2>Treino e qualificação</h2>')}
    <label>Currículo<select data-m="curriculum"><option value="current">Caso em exibição</option><option value="mixed">Variado · 4 situações</option><option value="saved">Casos guardados</option><option value="feedback">Qualificações autorizadas</option></select></label>
    <div class="cols"><label>Objetivo<select data-m="objective"><option value="control">Controle</option><option value="contact">Contato</option><option value="smooth">Suavidade</option></select></label>
    ${number('seed','Seed',1,99999,307)}</div>
    <div class="line"><button data-m="train" class="prime wide">Treinar rodada</button><button data-m="pause">Pausar</button></div><button data-m="cancelRound" class="wide" hidden>Descartar rodada parcial</button>
    <div class="bar"><i data-m="progress"></i></div><p data-m="status" aria-live="polite"></p>
    <button data-m="validate" class="wide">Validar em 4 casos</button>
    <small data-m="validation">Avaliação independente reservada.</small>
    <p data-m="connection" aria-live="polite">Verificando treinador…</p><button data-m="archive" class="wide">Versões locais do treinador</button>
    <details data-m="legacyTools"><summary>Intercâmbio legado R1–R3</summary><button data-m="trainerExport">Exportar lote legado</button><button data-m="trainerImport">Importar candidata legada</button></details></div>
    <details><summary>Histórico de rodadas</summary><div data-m="history"></div></details>`)
  slot('.channel-inspector','right',`
    ${tag('03   /   Supervisão','<h2>Qualidade do movimento</h2>')}
    <div class="verdict" data-m="metrics"></div>
    <p data-m="diagnosis"></p>
    <button class="wide" data-m="intervention" hidden>Marcar trecho de atuação de B</button>
    <button class="wide" data-m="peak">Inspecionar maior pico de B</button>
    <details data-m="motion"><summary>Comparar com captura humana</summary>
      <label>Levantada · CMU<select data-m="take"><option value="0">De bruços · 140_01</option><option value="1">De lado · 140_03</option><option value="2">De costas · 140_08</option></select></label>
      <label>Ângulo<select data-m="measure"><option value="1">Flexão do joelho</option><option value="0">Flexão do quadril</option><option value="2">Flexão do cotovelo</option><option value="3">Inclinação do tronco</option></select></label>
      <svg data-m="angles" viewBox="0 0 300 107" role="img" aria-label="Ângulos de A, B e da captura humana"></svg>
      <small><b class="a">A</b> · <b class="b">B</b> · CMU em tracejado</small>
      <small data-m="durations"></small>
      <small>Do início ao fim da tentativa, inclusive novas perdas de apoio. Os tempos foram normalizados. A semelhança angular não garante equilíbrio.</small>
    </details>
    <div class="block"><h3>Trecho em avaliação</h3>
      <div class="cols"><button data-m="from">Início</button><button data-m="to">Fim</button></div>
      <small data-m="range"></small><div class="ml-span" data-m="span" title="Arraste para marcar os dois limites. Início e Fim fazem o ajuste fino.">Arraste o trecho</div>
      <div class="segment" data-m="votes"></div>
      <label>Motivo<select data-m="reason"></select></label>
      <label><input type="checkbox" data-m="consent"> Usar avaliação no próximo treino</label>
      <button class="wide" data-m="submit">Registrar avaliação</button><button class="prime wide" data-m="teach">Registrar e autorizar treino</button>
      <p data-m="reviewState">Uma avaliação entra no histórico antes de qualquer ajuste dos pesos.</p>
      <div data-m="reviewLog"></div><small data-m="storage">Estudo local: carregando…</small>
    </div>
    <div class="section">Homologação bloqueada</div>
    <small>O limite físico continua em 4 mm. A referência A usa o corpo de pesquisa sem rede, não o controlador de produção. O jogo de teste é descartável; a aprovação visual não libera um modelo.</small>`)
  const top=slot('.hs-center','top',`
    <div class="line spread"><div class="line"><b class="a">A</b><select aria-label="Referência A" data-m="a"></select>
    <b class="b">B</b><select aria-label="Candidata B" data-m="b"></select></div>
    <label><input data-m="overlay" type="checkbox"> Forças e apoios</label>
    <button data-m="camera">Câmera inicial</button></div>
    <div class="ml-review-status" data-m="reviewStatus" hidden></div>`,false)
  screen.before(top)
  hide.push(...root.querySelectorAll('.hs-center > :is(.hs-tools,.hs-note,.hs-views)'))
  slot('#body-screen','hud',`<section><b class="a" data-m="nameA"></b><span data-m="liveA"></span></section><section><b class="b" data-m="nameB"></b><span data-m="liveB"></span></section>`,false)
  slot('.hs-center','info',`<div class="note line spread"><span data-m="info" role="status"></span><span data-m="detail"></span></div>`,false)
  slot('.hs-bottom','bottom',`
    <div><div class="line"><button data-m="restart" title="Reproduzir desde o quadro zero">↺ Do início</button><button data-m="play">Reproduzir</button><button data-m="prev" title="Quadro anterior">−1</button><button data-m="next" title="Próximo quadro">+1</button>
    <input aria-label="Quadro do replay" data-m="tick" type="range" min="0" max="899" value="0"><b data-m="time"></b>
    <select data-m="rate" aria-label="Velocidade" style="width:70px"><option value="1">1×</option><option value=".5">½×</option><option value=".25">¼×</option></select></div>
    <div class="line spread"><small>Penetração por quadro · mm</small><small class="warn">Limite de 4 mm</small></div>
    <svg viewBox="0 0 600 64" preserveAspectRatio="none" data-m="curves"></svg></div>
    <div><div class="line spread"><h3>Aprendizagem</h3><b class="b" data-m="count"></b></div><small data-m="gain"></small>
    <svg data-m="chart" viewBox="0 0 600 64" preserveAspectRatio="none"></svg><small data-m="used"></small></div>`)
  const review=slot('.hs-bottom','review',`
    <div class="line" data-m="cut"></div>
    <div class="line" data-m="judgment"></div>
    <div class="line" data-m="after"></div>
    <div class="line" data-m="receipt" role="status"></div>`,false)
  const ui=Object.fromEntries(nodes.flatMap(node=>Array.from(node.querySelectorAll('[data-m]'),n=>[n.dataset.m,n])))
  // Reparent the actual controls, including consent, replay and the review
  // receipt. Changing views never forks the episode, vote or trainer.
  let focused=false
  const moved=[]
  function focusReview(on){
    for(const [element,marker] of moved.splice(0))marker.replaceWith(element)
    focused=on
    const ws=screen.closest('#ws')
    ws?.toggleAttribute('data-review',on)
    ui.focus.textContent=on?'Acompanhar treino':'Avaliar tomada'
    review.hidden=!on
    ui.reviewStatus.hidden=!on
    if(!on)return
    const receive=(target,...items)=>{
      for(const el of items){
        const marker=document.createComment('review')
        moved.push([el,marker]);el.before(marker);target.append(el)
      }
    }
    receive(ui.reviewStatus,ui.info,ui.connection)
    receive(ui.cut,ui.restart,ui.play,ui.prev,ui.next,ui.tick,ui.time,ui.rate,ui.from,ui.to,ui.range,ui.span)
    receive(ui.judgment,ui.votes,ui.reason.closest('label'),ui.submit,ui.teach)
    receive(ui.after,ui.consent.closest('label'),ui.reviewState,ui.suggest)
    if(!ui.receipt.textContent)ui.receipt.textContent='Arraste para girar · use a roda para aproximar · marque Início e Fim para avaliar um trecho.'
  }
  ui.focus.onclick=()=>focusReview(!focused)
  Object.entries(names).forEach(([k,v],i)=>ui.scenario.add(new Option(v,'preset-'+i)))
  for(const [seed,title] of [[5581,'Oblíquo'],[5918,'Costas'],[14006,'Costas'],[10636,'Rampa']])
    ui.scenario.add(new Option('Recuperação · '+title+' · '+(100000+seed),'rise-'+seed))
  for(const r of reasons)ui.reason.add(new Option(r))
  const models=JSON.parse(document.getElementById('studio-motor-models')?.textContent??'[]')
  let exp=newExperiment(models[0]??initialMotor())
  for(const p of models.slice(1))exp.policies.push(readMotorPolicy(p))
  const trainer=trainerClient()
  let trainerReady=false
  const storage=trainingStudyStorage(domains.get('motor'))
  let loadedLocal=false,storageReading=null,autoSaveDisabled=false,studyOpened=false
  const saveLocal=async()=>{
    if(!loadedLocal||autoSaveDisabled)return
    try{
      exp.display=pair?{scenario:pair.scenario,a:pair.A.doc.npc.motorPolicy??null}:exp.display??null
      await storage.save(exp);ui.storage.textContent='Estudo salvo neste navegador · exportação JSON disponível.';return true
    }catch{ui.storage.textContent='Armazenamento local indisponível · salve o estudo JSON.'}
  }
  async function loadLocal(){
    if(loadedLocal)return
    return storageReading??=storage.load().then(saved=>{
      if(saved){try{exp=restoreExperiment(saved);studyOpened=true}catch(error){autoSaveDisabled=true;ui.storage.textContent="Estudo local inválido; não será sobrescrito. Importe um JSON válido.";return}}
      ui.storage.textContent=saved?'Estudo local reaberto.':'Novo estudo local.'
      saveCases();showValidation(exp.validations.at(-1));reviewLog()
    }).catch(()=>{ui.storage.textContent='Armazenamento local indisponível · salve o estudo JSON.'})
      .finally(()=>{loadedLocal=true})
  }
  let visible=false,busy=false,pair,view,worker,pending,serial=0,playing=false,request,position=0,from=0,to=0,vote='',orbit
  const loadPairPolicy=(k,p)=>{
    if(k==='b')requireMotorSelection(exp,p)
    if(!p){ui[k].value='-1';return}
    let i=exp.policies.findIndex(x=>fingerprint(x)===fingerprint(p))
    if(i<0){i=exp.policies.push(readMotorPolicy(p))-1;refreshPolicies()}
    ui[k].value=String(i)
    if(k==='b')exp.selected=i
  }
  const home=()=>({angle:.91,tilt:.22,radius:3.45,lift:0})
  orbit=home()
  const msg=(s,error=false)=>{ui.info.textContent=s;ui.info.classList.toggle('warn',error)}
  const model=k=>exp.policies[Number(ui[k].value)]??null
  async function checkTrainer(){
    if(!trainer.origin)return
    try{await trainer.history();trainerReady=true}
    catch{trainerReady=false}
    if(visible)controls()
  }
  const num=key=>{
    const el=ui[key]
    if(!el.checkValidity()||!Number.isFinite(el.valueAsNumber))throw Error('Confira os valores do cenário')
    return el.valueAsNumber
  }
  function refreshPolicies(){
    const a=ui.a.value||'-1'
    ui.a.replaceChildren(new Option('Físico de pesquisa · sem rede','-1'))
    ui.b.replaceChildren()
    exp.policies.forEach((p,i)=>{
      const id=fingerprint(p),alternative=exp.rounds.find(r=>r.options?.slice(1).some(q=>fingerprint(q)===id)&&fingerprint(r.policy)!==id)
      for(const k of ['a','b'])ui[k].add(new Option(labelFor(p)+(alternative?' · não escolhida':''),String(i)))
    })
    ui.a.value=exp.policies[a]?a:'-1';ui.b.value=String(exp.selected)
    charts()
  }
  function scenario(){
    const key=ui.scenario.value
    if(key==='display'&&pair)return pair.scenario
    if(key.startsWith('rise-'))return condition('train',Number(key.slice(5)),true)
    if(key.startsWith('preset-'))return condition('train',Number(key.slice(7)),trainable(model('b')))
    if(key.startsWith('saved-'))return exp.saved[Number(key.slice(6))]
    const doc=structuredClone(read())
    delete doc.npc.motorPolicy
    doc.npc.bilateralReplant=true
    if(key==='custom'){
      const terrain=ui.terrain.value,walk=ui.start.value!=='idle',speed=num('speed'),tick=terrain==='steps'?96:speed>1.55&&walk?72:40
      const force=num('force'),angle=num('angle'),mass=num('mass')
      for(const s of doc.articulation.segments){
        s.mass*=mass;s.friction=num('friction')
        if(s.inertia)s.inertia=s.inertia.map(x=>x*mass)
      }
      Object.assign(doc,npcDocument(doc.articulation,{model:doc.npc.model,action:'free',terrain,slope:num('slope'),
        stepHeight:num('step')/100,obstacle:num('block')/100,scale:num('scale'),adaptiveReach:true,
        bilateralReplant:true,internalOnly:ui.internal.checked}))
      const commands=doc.commands=[]
      if(walk)commands.push({tick:1,move:1,turn:ui.start.value==='turn'?1:0,speed})
      if(terrain==='steps'&&walk)commands.push({tick:52,move:0,turn:0})
      if(force)commands.push({tick,move:1,turn:0,force,angle,site:ui.site.value})
      if(force&&ui.twice.checked)commands.push({tick:tick+32,move:1,turn:0,force:force*.65,angle:-70,site:'chest'})
    }
    compileNpc(doc)
    return {split:'train',seed:400000+parseInt(fingerprint(doc),16),kind:key,document:doc}
  }
  function stop(){
    playing=false;cancelAnimationFrame(request);ui.play.textContent='Reproduzir'
  }
  function draw(value){
    if(!pair||!view||!visible)return
    position=Math.max(0,Math.min(pair.A.rows.length-1,Math.round(value)))
    ui.tick.value=position;ui.time.textContent=position+' · '+fmt(position/60,2)+' s'
    view.draw(position,orbit,ui.overlay.checked)
    for(const key of ['A','B']){
      const r=pair[key].rows[position]
      ui['live'+key].textContent=[phases[r.stage]??phases[r.state]??r.state??r.owner,fmt(r.depth,2)+' mm',fmt(60*r.load,0)+' N'].join('  ·  ')
    }
    const row=pair.B.rows[position],axis=row.axis
    ui.detail.textContent=axis?axis.id+'  '+fmt(axis.target,2)+' rad  ['+fmt(axis.min,2)+' … '+fmt(axis.max,2)+']  Δ '+fmt(axis.delta,3):
      'B · '+row.owner.toUpperCase()+' · '+fmt(row.demand,0)+' N·m solicitados'
    const x=position*600/(pair.A.rows.length-1)
    ui.curves.querySelector('line:last-child')?.setAttribute('transform','translate('+x+' 0)')
  }
  function play(){
    if(!pair)return
    if(playing){stop();return}
    playing=true;ui.play.textContent='Pausar'
    const start=performance.now(),first=position>=pair.A.rows.length-1?0:position
    function step(now){
      if(!playing)return
      draw(first+(now-start)*.06*Number(ui.rate.value))
      if(position===pair.A.rows.length-1)stop()
      else request=requestAnimationFrame(step)
    }
    request=requestAnimationFrame(step)
  }
  function mark(){
    ui.range.textContent='Quadros '+from+' a '+to+'  ·  '+fmt((to-from+1)/60,2)+' s'
    ui.submit.disabled=!vote||busy||from>to
    ui.teach.disabled=ui.submit.disabled||pair?.scenario.split!=='train'||vote==='unsure'
    const end=Number(ui.tick.max)||1
    ui.span.style.setProperty('--begin',100*from/end+'%')
    ui.span.style.setProperty('--end',100*to/end+'%')
  }
  for(const [key,name] of Object.entries(votes)){
    const btn=document.createElement('button');btn.textContent=name;btn.dataset.vote=key
    btn.onclick=()=>{
      vote=key
      for(const b of ui.votes.children)b.classList.toggle('ml-on',b===btn)
      mark()
    }
    ui.votes.append(btn)
  }
  function controls(){
    for(const k of ['suggest','compare','train','validate','load','import','trainerExport','trainerImport','revert','archive','cancelRound','apply','game','gameDownload','export','scenario','a','b','pin','submit','save'])ui[k].disabled=busy
    for(const b of ui.reviewLog.children)b.disabled=busy
    ui.pause.disabled=!busy||!exp.running
    ui.train.textContent=exp.running?'Retomar':'Treinar rodada'
    if(exp.running&&busy)ui.train.textContent='Treinando…'
    ui.specialist.disabled=ui.rescue.disabled=ui.replayTest.disabled=busy||!!exp.running
    ui.intervention.hidden=!isRecovery(pair?.B?.doc?.npc?.motorPolicy)||!pair.B.rows.some(r=>r.axis)
    ui.intervention.disabled=busy
    ui.skill.textContent=isRescue(model('b'))?'R6 · CMU 140 · reage à perda de apoio sentado ou à transferência instável.':
      isRecovery(model('b'))?'R5 · CMU 140 · atua após perda de apoio ou demora na subida.':'Experimente as redes de recuperação contra o mesmo corpo sem rede.'
    const local=trainable(model('b'))||exp.running?.version===2
    const ready=trainerReady&&trainer.connected
    ui.train.disabled=busy||!model('b')||(local&&!ready)
    ui.archive.disabled=busy||!trainer.origin
    ui.legacyTools.hidden=local
    ui.connection.textContent=local?(ready?'Python local conectado · CMU/Rapier · 60 Hz':trainer.origin?'Treinador indisponível ou sessão expirada. Reabra pelo Treinar.cmd.':'Modo offline · abra Treinar.cmd para treinar. Comparação e jogo funcionam sem Python.'):'R1–R3: comparação e reprodução histórica · treino JS legado.'
    ui.cancelRound.hidden=!exp.running;ui.cancelRound.disabled=busy
    ui.revert.disabled=busy||!!exp.running||!previousPolicy()
    ui.b.disabled=busy||!!exp.running
    ui.import.disabled=ui.trainerImport.disabled=busy||!!exp.running
    const training=pair?.scenario.split==='train'
    ui.pin.disabled=busy||!training
    ui.apply.disabled=busy||!training||fingerprint(model('b'))!==fingerprint(pair?.B?.doc?.npc?.motorPolicy??null)
    ui.consent.disabled=!training
    if(!training)ui.consent.checked=false
    ui.submit.disabled=busy||!pair||!vote;ui.teach.disabled=ui.submit.disabled||!training||vote==='unsure';ui.restart.disabled=busy||!pair
    for(const k of ['play','peak','next','prev','from','to','tick'])ui[k].disabled=!pair
    mark()
  }
  function previousPolicy(){
    const current=model('b');if(!current)return null
    const id=fingerprint(current)
    const round=exp.rounds.slice().reverse().find(r=>r.change&&fingerprint(r.policy)===id)
    const parent=round?.parent??exp.exchanges?.find(r=>r.result===id)?.parent??exp.lineage?.find(r=>r.child===id)?.parent
    return exp.policies.find(p=>fingerprint(p)===parent)??null
  }
  function charts(){
    const points=exp.rounds.map(r=>r.scores[r.best]),last=exp.rounds.at(-1)
    ui.count.textContent=points.length+' rodadas'
    ui.used.textContent=last?last.preference.ids.length+' avaliações usadas · '+(last.preference.labels??0)+' comandos · '+last.change+' pesos alterados':'Nenhum treino nesta sessão'
    ui.history.replaceChildren()
    for(const [i,r] of exp.rounds.entries()){
      const line=document.createElement('button')
      line.className='wide'
      line.title='Repetir a primeira situação contra o modelo de entrada'
      line.onclick=()=>job(()=>simulate(r.scenarios[0],exp.policies.find(p=>fingerprint(p)===r.parent)??null,r.policy))
      line.textContent='#'+(i+1)+' · v'+r.policy.generation+' · '+r.results[r.best].filter(x=>x.pass).length+'/'+r.scenarios.length+' êxitos · '+fmt(r.scores[r.best],2)
      ui.history.prepend(line)
    }
    ui.chart.replaceChildren()
    if(!last){ui.gain.textContent='A curva aparece após o treino.';return}
    const low=Math.min(...exp.rounds.flatMap(r=>[r.scores[0],r.scores[r.best]]))-1
    const high=Math.max(...points)-low+1
    const values=exp.rounds.flatMap(r=>[r.scores[0]-low,r.scores[r.best]-low])
    ui.gain.textContent='Recompensa de treino   '+fmt(last.scores[0],2)+' → '+fmt(last.scores[last.best],2)
    ui.chart.innerHTML='<path d="'+path(values,high)+'" stroke="#83dbc3" stroke-width="2" vector-effect="non-scaling-stroke" fill="none"/>'
  }
  const capture=JSON.parse(document.getElementById('studio-motor-rise')?.textContent??'null')
  function compareAngles(){
    if(!capture||!pair)return
    const channel=Number(ui.measure.value),take=capture.clips[Number(ui.take.value)]
    const traces=[pair.A.anatomy,pair.B.anatomy].map(frames=>frames.map(f=>f.angles[channel]))
    traces.push(take.frames.map(row=>row[channel]))
    const grid=[0,90,180].map((angle,i)=>{
      const y=91-41*i
      return '<text x="0" y="'+(y+4)+'">'+angle+'°</text><path d="M32 '+y+' H299" stroke="#3a4c56"/>'
    })
    const curves=traces.map((data,index)=>{
      if(data.length<2)return ''
      const d=data.map((a,i)=>(i?'L':'M')+(32+266*i/(data.length-1)).toFixed(1)+' '+(91-82*a/Math.PI).toFixed(1)).join('')
      const color=['#e8bd80','#87e0c6','#e2ebf4'][index]
      return '<path d="'+d+'" stroke="'+color+'" stroke-width="1.8" fill="none"'+(index===2?' stroke-dasharray="4 3"':'')+'/>'
    })
    ui.angles.innerHTML=grid.concat(curves).join('')
    ui.durations.textContent=traces.map((v,i)=>['A','B','CMU'][i]+' '+(v.length<2?'sem subida':fmt((v.length-1)/capture.hz,2)+' s')).join(' · ')
  }
  ui.measure.onchange=ui.take.onchange=compareAngles
  ui.motion.hidden=!capture
  function display(t=0){
    view?.dispose();view=replayPair(host(),library(),pair)
    stop();const a=pair.A.summary,b=pair.B.summary
    from=0;to=a.ticks-1;ui.tick.max=to;vote='';ui.consent.checked=false
    for(const btn of ui.votes.children)btn.classList.remove('ml-on')
    const validation=pair.scenario.split==='validation'&&exp.validations.findLast(v=>
      fingerprint(v.a??null)===fingerprint(pair.A.doc.npc.motorPolicy??null)&&
      fingerprint(v.b)===fingerprint(pair.B.doc.npc.motorPolicy)&&v.rows.some(r=>fingerprint(r.c)===fingerprint(pair.scenario)))
    showValidation(validation)
    ui.nameA.textContent='A   ·   '+labelFor(pair.A.doc.npc.motorPolicy)
    ui.nameB.textContent='B   ·   '+labelFor(pair.B.doc.npc.motorPolicy)
    ui.metrics.replaceChildren()
    for(const [name,fn] of [['Medição',(_,key)=>key],['Pico na subida',r=>fmt(r.mm,2)+' mm'],['Trajeto completo',r=>fmt(r.fullMm,2)+' mm'],
      ['Retorno KCC',r=>r.returnTick==null?'—':r.returnTick],['Marcha / apoio',r=>r.post+' q.'],['Deslize',r=>fmt(r.slip,2)+' m/s'],
      ['Giro médio',r=>fmt(r.spin,1)+' rad/s'],['Custo por passo',r=>fmt(r.ms/r.ticks,2)+' ms'],['Passos de cadência',r=>r.strideTicks??0],['Critério da subida',r=>r.pass?'Passou':'Falhou'],['Critério integral',r=>r.strict?'Passou':'Falhou']]){
      for(const value of [name,fn(a,'A'),fn(b,'B')]){
        const span=document.createElement('span');span.textContent=value;ui.metrics.append(span)
      }
    }
    const peak=pair.B.rows[b.peakTick]?.pair
    ui.diagnosis.textContent=(peak?'Pico em '+b.peakTick+' · '+peak.a+' × '+(peak.b??'superfície')+'. ':'')+
      (b.dynamic&&!b.returnTick?'Sem retorno ao KCC. ':'')+'B atuou em '+b.active+' passos físicos e '+(b.strideTicks??0)+' de marcha. Assistência angular de '+fmt(b.assistance,1)+' N·m·s.'
    if(isRecovery(pair.B.doc.npc.motorPolicy)){
      const first=pair.B.rows.find(r=>r.axis)
      ui.diagnosis.textContent+=first?' Primeira correção no quadro '+first.t+'.':' O critério de intervenção não foi atingido.'
    }
    ui.diagnosis.classList.toggle('warn',!b.pass)
    const max=Math.max(5,a.fullMm,b.fullMm)*1.1,y=60-4/max*54
    ui.curves.innerHTML='<path d="M0 '+y+' H600" stroke="#c9826c" stroke-dasharray="5 5"/>'+
      ['A','B'].map((k,i)=>'<path d="'+path(pair[k].rows.map(r=>r.depth),max)+'" fill="none" stroke="'+(i?'#87e0c6':'#e8bd80')+'" stroke-width="1.6" vector-effect="non-scaling-stroke"/>').join('')+
      '<line x1="0" x2="0" y1="0" y2="64" stroke="white"/>'
    msg((pair.scenario.split==='train'?'Treino':pair.scenario.split==='blind'?'Teste reservado':'Validação')+' · '+pair.scenario.seed+' · '+a.ticks+' passos a 60 Hz')
    compareAngles();controls();draw(t)
  }
  async function execute(scenario,policy,record=false,trace=false){
    if(!worker){
      const created=await makeWorker()
      if(!visible){created.terminate();throw Error('Ensaio fechado')}
      worker=created
    }
    const id=++serial
    return new Promise((resolve,reject)=>{
      pending=reject
      const fail=error=>{pending=null;worker?.terminate();worker=null;reject(error)}
      worker.onerror=e=>fail(Error(e.message||'Falha ao preparar a física local'))
      worker.onmessageerror=()=>fail(Error('Falha na leitura do episódio'))
      worker.onmessage=({data})=>{
        if(data.id!==id)return
        pending=null
        if(data.error)reject(Error(data.error))
        else resolve(data.result)
      }
      worker.postMessage({id,scenario,policy,record,trace})
    })
  }
  async function job(fn){
    if(busy||!visible)return
    busy=true;controls()
    try{await fn()}catch(e){msg(e.message,true);ui.status.textContent=e.message}
    finally{busy=false;controls()}
  }
  async function simulate(c,a,b,t,prior){
    requireMotorSelection(exp,b)
    stop()
    msg('Simulando A no Rapier…')
    const A=await execute(c,a,true)
    msg('Simulando B com as mesmas entradas…')
    const B=await execute(c,b,true)
    if(!visible)return
    loadPairPolicy('a',a);loadPairPolicy('b',b)
    pair={A,B,scenario:c}
    ui.scenario.querySelector('option[value=display]')?.remove()
    const saved=exp.saved.findIndex(s=>s.seed===c.seed)
    if(saved!==-1)ui.scenario.value='saved-'+saved
    else if(c.split==='train'&&c.seed>=100000&&c.seed<100012)ui.scenario.value='preset-'+(c.seed-100000)
    else if(c.kind!=='custom'&&c.kind!=='doc'||prior||ui.scenario.value!==c.kind){
      ui.scenario.add(new Option((names[c.kind]??'Tomada')+' · '+c.seed,'display'))
      ui.scenario.value='display'
    }
    ui.scenario.onchange()
    display(t??Math.max(0,(B.summary.fall??40)-12))
    if(prior){
      from=prior.from;to=prior.to;mark()
      const legacy=prior.examples===undefined
      const original=JSON.stringify(prior.evidence)===JSON.stringify({A:evidence(A,legacy),B:evidence(B,legacy)})
      msg(original?'Replay conferido · '+prior.id:'O replay divergiu da tomada guardada',!original)
    }
  }
  function reviewLog(){
    ui.reviewLog.replaceChildren()
    for(const r of exp.reviews){
      const b=document.createElement('button')
      const used=exp.rounds.filter(x=>x.preference.ids.includes(r.id))
      const status=used.length?'usada em '+used.length+' rodada(s)':r.authorized&&r.vote!=='unsure'?'na fila':'arquivo'
      b.textContent=votes[r.vote]+' · '+r.from+'–'+r.to+' · '+status
      b.title=r.reason+' · '+r.id
      b.onclick=()=>job(()=>simulate(r.scenario,r.a,r.b,r.from,r))
      ui.reviewLog.prepend(b)
    }
  }
  let pauseRequested=false
  async function trainLegacy(){
    if(!exp.running){
      const seed=num('seed'),mode=ui.curriculum.value
      const scenarios=mode==='mixed'?Array.from({length:4},(_,i)=>condition('train',(seed+i)%100000)):
        mode==='feedback'?exp.reviews.filter(x=>x.authorized&&x.vote!=='unsure').map(x=>x.scenario).slice(-8):
        mode==='saved'?exp.saved.slice(-8):[pair?.scenario].filter(Boolean)
      if(!scenarios.length)throw Error('Simule ou guarde um caso de treino primeiro.')
      exp.running=openRound({policy:model('b'),scenarios,seed,reviews:exp.reviews,objective:ui.objective.value});void saveLocal()
    }
    const round=exp.running,total=round.scenarios.length*round.options.length
    pauseRequested=false;controls()
    let item
    while((item=nextRollout(round))){
      const done=round.results.flat().length
      ui.status.textContent='Episódio '+(done+1)+' de '+total+' · '+(names[item.scenario.kind]??'Tomada')+' · '+(item.index?'variação '+item.index:'controle')
      ui.progress.style.width=(100*done/total)+'%'
      const row=await execute(item.scenario,item.policy)
      round.results[item.index].push(row)
      ui.progress.style.width=(100*(done+1)/total)+'%'
      if(pauseRequested||!visible){
        ui.status.textContent='Em pausa · '+(done+1)+' de '+total+' concluídos'
        void saveLocal();return
      }
    }
    const result=closeRound(round)
    exp.rounds.push(result);exp.running=null
    const index=exp.policies.findIndex(p=>fingerprint(p)===fingerprint(result.policy))
    exp.selected=index<0?exp.policies.push(result.policy)-1:index
    ui.seed.value=1+round.seed%99999
    refreshPolicies();reviewLog()
    ui.status.textContent=(result.change?'Novo checkpoint · v'+result.policy.generation:'Mantida a versão anterior')+
      ' · '+total+' episódios · '+result.change+' pesos alterados'
    ui.reviewState.textContent=round.preference.ids.length+' avaliações incorporadas à comparação desta rodada.'
    void saveLocal()
    await simulate(round.scenarios[0],model('a'),result.policy)
  }
  async function trainLocal(){
    if(!exp.running){
      const seed=num('seed'),mode=ui.curriculum.value
      const scenarios=mode==='mixed'?Array.from({length:4},(_,i)=>condition('train',(seed+i)%100000,true)):
        mode==='feedback'?exp.reviews.filter(x=>x.authorized&&x.vote!=='unsure').map(x=>x.scenario).slice(-8):
        mode==='saved'?exp.saved.slice(-8):[pair?.scenario].filter(Boolean)
      if(!scenarios.length)throw Error('Simule ou guarde um caso de treino primeiro.')
      const policy=model('b')
      if(scenarios.some(c=>c.split!=='train'))throw Error('O caso de validação é reservado.')
      exp.running={version:2,policy,scenarios,seed,ids:approvedReviews(exp.reviews).map(r=>r.id),objective:ui.objective.value,episodes:[]};void saveLocal()
    }
    const round=exp.running,total=round.scenarios.length*3
    if(round.version!==2)throw Error('Rodada antiga. Selecione uma versão R4 a R6 em um novo estudo.')
    pauseRequested=false;controls()
    const paused=done=>{
      ui.progress.style.width=(100*done/total)+'%'
      if(!pauseRequested&&visible)return false
      ui.status.textContent='Em pausa · '+done+' de '+total+' concluídos'
      void saveLocal();return true
    }
    while(round.episodes.length<round.scenarios.length){
      const i=round.episodes.length
      ui.status.textContent='Rapier · episódio '+(i+1)+' de '+total+' · entrada'
      round.episodes.push(await execute(round.scenarios[i],round.policy,false,true))
      if(paused(i+1))return
    }
    if(!round.ticket){
      ui.status.textContent='Python · ajustando pesos e conferindo a inferência…'
      Object.assign(round,await trainer.start(round,exp.reviews))
      round.results=[round.episodes.map(({samples,...row})=>row),[],[]]
      if(paused(round.episodes.length))return
    }
    let item
    while((item=nextRollout(round))){
      const done=round.results.flat().length
      ui.status.textContent='Rapier · episódio '+(done+1)+' de '+total+' · variação '+item.index
      round.results[item.index].push(await execute(item.scenario,item.policy))
      if(paused(done+1))return
    }
    let result
    try{result=await trainer.finish(round)}catch(e){delete round.ticket;void saveLocal();throw e}
    result={...result,version:2,options:round.options,comparisons:round.comparisons}
    // Keep unchosen alternatives available for human comparison, never as
    // selected or homologated versions. Their parent stays explicit.
    exp.lineage??=[]
    for(const option of round.options){const child=fingerprint(option)
      if(!exp.policies.some(p=>fingerprint(p)===child))exp.policies.push(option)
      if(child!==result.parent&&!exp.lineage.some(r=>r.child===child))exp.lineage.push({child,parent:result.parent})
    }
    exp.rounds.push(result);exp.running=null
    const index=exp.policies.findIndex(p=>fingerprint(p)===fingerprint(result.policy))
    exp.selected=index<0?exp.policies.push(result.policy)-1:index
    ui.seed.value=1+round.seed%99999
    refreshPolicies();reviewLog()
    ui.status.textContent=(result.change?'Novo checkpoint · v'+result.policy.generation:'Mantida a versão anterior')+
      ' · '+total+' episódios · '+result.change+' pesos alterados'
    ui.reviewState.textContent='Avaliações usadas · '+result.preference.ids.length+'  /  Comandos supervisionados · '+result.preference.labels
    void saveLocal()
    await simulate(round.scenarios[0],model('a'),result.policy)
  }

  async function train(){
    if(exp.running?.version===2||!exp.running&&trainable(model('b'))){
      if(!trainerReady||!trainer.connected)throw Error('Abra o Studio pelo Treinar.cmd para treinar R4 a R6.')
      return trainLocal()
    }
    return trainLegacy()
  }
  async function validate(){
    const rows=[],a=model('a'),b=model('b')
    for(let i=0;i<4;i++){
      const c=condition('validation',i+24,trainable(b))
      ui.status.textContent='Validando A e B · '+(i+1)+' de 4'
      const metrics=[]
      for(const p of [a,b])metrics.push(await execute(c,p))
      rows.push({c,metrics})
      ui.progress.style.width=(i+1)*25+'%'
    }
    exp.validations.push({a,b,rows});void saveLocal()
    showValidation(exp.validations.at(-1))
    ui.status.textContent='Validação concluída · 8 episódios'
    await simulate(rows.find(r=>!r.metrics[1].pass)?.c??rows[0].c,a,b)
  }
  function showValidation(last){
    if(!last){ui.validation.textContent='Sem validação para esta tomada e este par. As rodadas anteriores ficam no estudo.';return}
    const {a,b,rows}=last
    const counts=[0,1].map(k=>rows.filter(r=>r.metrics[k].pass).length)
    ui.validation.textContent='Validação · A '+labelFor(a)+' · '+counts[0]+'/4 · B '+labelFor(b)+' · '+counts[1]+'/4. Sem promoção.'
    for(const r of rows){
      const line=document.createElement('button')
      line.className='wide'
      line.textContent=names[r.c.kind]+' · '+r.c.seed+' · '+r.metrics.map(m=>m.pass?'✓':'×').join(' / ')
      line.title=labelFor(a)+' × '+labelFor(b)
      line.onclick=()=>job(()=>simulate(r.c,a,b))
      ui.validation.append(line)
    }
  }
  function saveCases(){
    for(const o of Array.from(ui.scenario.options))if(o.value.startsWith('saved-'))o.remove()
    exp.saved.forEach((s,i)=>ui.scenario.add(new Option((names[s.kind]??'Caso '+(i+1))+' · '+s.seed,'saved-'+i)))
  }
  ui.replayTest.onclick=()=>job(()=>simulate(benchmark(ui.panel.value,num('panelNumber')-1),model('a'),model('b')))
  function previewSkill(contract,index){
    return job(async()=>{
      const policy=readMotorPolicy(models.find(p=>p.contract.schema===contract.schema))
      await simulate(condition('train',index,true),null,policy)
      if(!visible)return
      const first=pair.B.rows.find(r=>r.axis)
      if(first)draw(Math.max(0,first.t-18))
      void saveLocal()
    })
  }
  ui.specialist.onclick=()=>previewSkill(recoveryContract,5581)
  ui.rescue.onclick=()=>previewSkill(rescueContract,5918)
  ui.intervention.onclick=()=>{
    stop()
    const active=pair.B.rows.filter(r=>r.axis)
    if(!active.length)return
    from=active[0].t;to=active.at(-1).t
    draw(from);mark()
  }
  ui.suggest.onclick=()=>job(()=>{const next=suggestedEpisode(exp);ui.suggestReason.textContent=next.reason+' · '+names[next.scenario.kind];return simulate(next.scenario,model('a'),model('b'))})
  ui.compare.onclick=()=>job(()=>simulate(scenario(),model('a'),model('b')))
  ui.scenario.onchange=()=>{ui.custom.hidden=ui.scenario.value!=='custom'}
  ui.train.onclick=()=>job(train)
  ui.cancelRound.onclick=()=>{if(busy)return;exp.running=null;void saveLocal();controls();ui.status.textContent='Rodada parcial descartada; nenhuma política alterada.'}
  ui.archive.onclick=()=>job(async()=>{
    const versions=await trainer.history();trainerReady=true
    for(const v of versions){if(!exp.policies.some(p=>fingerprint(p)===fingerprint(v.policy)))exp.policies.push(v.policy)}
    exp.lineage??=[]
    for(const v of versions){const child=fingerprint(v.policy);if(child!==v.parent&&exp.policies.some(p=>fingerprint(p)===v.parent)&&!exp.lineage.some(r=>r.child===child))exp.lineage.push({child,parent:v.parent})}
    refreshPolicies();void saveLocal();ui.status.textContent=versions.length+' versões locais recuperadas. Selecione A ou B.'
  })
  ui.revert.onclick=()=>job(async()=>{
    const parent=previousPolicy();if(!parent)throw Error('Antecessora não disponível. Selecione outra versão na lista.')
    loadPairPolicy('b',parent);await simulate(pair?.scenario??scenario(),model('a'),parent);void saveLocal()
    ui.status.textContent='B revertida para '+labelFor(parent)+' · sem promoção no jogo.'
  })
  ui.validate.onclick=()=>job(validate)
  ui.pause.onclick=()=>{pauseRequested=true;ui.status.textContent='Pausa após o episódio atual…';ui.pause.disabled=true}
  ui.a.onchange=ui.b.onchange=()=>{
    showValidation(null);exp.selected=Number(ui.b.value);void saveLocal()
    if(pair)job(()=>simulate(pair.scenario,model('a'),model('b'),position))
  }
  ui.pin.onclick=()=>{
    if(pair.scenario.split!=='train')return
    exp.saved.push(pair.scenario);saveCases();void saveLocal()
    ui.status.textContent='Caso '+exp.saved.length+' guardado para o currículo.'
  }
  ui.from.onclick=()=>{from=position;to=Math.max(from,to);mark()}
  ui.to.onclick=()=>{to=position;from=Math.min(from,to);mark()}
  ui.teach.onclick=()=>{if(!ui.teach.disabled)record(true)}
  ui.submit.onclick=()=>record(ui.consent.checked)
  async function record(consent){
    if(busy||!pair||!vote)return
    const r=qualify(pair,{from,to,vote,reason:ui.reason.value,authorized:consent&&pair.scenario.split==='train'},exp.reviews.length+1)
    exp.reviews.push(r)
    reviewLog();vote='';ui.consent.checked=false
    for(const b of ui.votes.children)b.classList.remove('ml-on')
    mark()
    ui.reviewState.textContent='Registro '+r.id+' · '+(r.examples?.length??0)+' comandos · '+(r.authorized&&r.vote!=='unsure'?'aguardando treino':'somente histórico')+'. Use a próxima rodada para aprender com esta avaliação.'
    const study=exp,episode=pair
    ui.receipt.textContent='Gravando avaliação…'
    const saved=await saveLocal()
    if(study!==exp||!visible)return
    ui.receipt.textContent=saved?'Avaliação '+r.id+' armazenada · '+votes[r.vote]+' · '+r.from+'–'+r.to+' · '+exp.reviews.length+' no estudo.':'Avaliação só em memória. Use Salvar estudo antes de sair.'
    if(saved&&focused&&pair===episode&&!busy)ui.suggest.click()
  }
  ui.save.onclick=()=>{exp.display=pair?{scenario:pair.scenario,a:pair.A.doc.npc.motorPolicy??null}:null;void saveLocal();download('Travessia-Estudo.json',exp);msg('Estudo exportado · '+exp.rounds.length+' rodadas')}
  ui.export.onclick=()=>download('Travessia-Motor-v'+model('b').generation+'.json',model('b'))
  ui.trainerExport.onclick=()=>{
    try{
      if(trainable(model('b')))throw Error('R4 a R6 usam o treinador Python local. Exporte o estudo para transportar.')
      const request=makeTrainerRequest(exp,pair?.scenario,ui.objective.value)
      const receipt=trainerRequestReceipt(request)
      exp.exchanges??=[]
      if(!exp.exchanges.some(r=>r.id===receipt.id))exp.exchanges.push(receipt)
      download('Travessia-Treino-'+request.id+'.json',request);void saveLocal()
      msg('Lote para treinador exportado · '+request.feedback.length+' avaliações autorizadas · '+request.id+' · guarde o estudo para importar o resultado.')
    }catch(error){msg(error.message,true)}
  }
  let importKind
  for(const k of ['load','import','trainerImport'])ui[k].onclick=()=>{importKind=k;ui.file.click()}
  ui.file.onchange=()=>job(async()=>{
    const f=ui.file.files[0];ui.file.value=''
    const study=importKind==='load'
    if(!f)return
    if(!study&&exp.running)throw Error('Rodada em pausa. Conclua ou descarte antes de importar outra política.')
    if(f.size>(study?32*1024*1024:32768))throw Error('Arquivo grande demais')
    const data=JSON.parse(await f.text())
    if(study){
      const loaded=restoreExperiment(data)
      for(const c of loaded.saved)if(c.document)compileNpc(c.document)
      exp=loaded;autoSaveDisabled=false;studyOpened=true;saveCases();showValidation(exp.validations.at(-1));ui.a.value='-1';reviewLog()
      ui.status.textContent=exp.running?'Rodada reaberta · retome para repetir os episódios':'Estudo reaberto · '+exp.rounds.length+' rodadas'
      ui.scenario.value='custom';ui.scenario.onchange()
    }else if(importKind==='trainerImport'){
      const receipt=exp.exchanges?.find(r=>r.id===data?.request)
      const result=readTrainerResult(receipt,data)
      const known=exp.policies.findIndex(p=>fingerprint(p)===result.id)
      exp.selected=known<0?exp.policies.push(result.policy)-1:known
      receipt.result=result.id
      ui.status.textContent='Candidata externa v'+result.policy.generation+' importada · ainda não homologada'
    }else exp.selected=exp.policies.push(readMotorPolicy(data))-1
    refreshPolicies()
    const c=study?(exp.display?.scenario??exp.rounds.at(-1)?.scenarios[0]??exp.saved[0]??scenario()):pair?.scenario??scenario()
    if(study&&exp.display)loadPairPolicy('a',exp.display.a)
    await simulate(c,model('a'),model('b'));void saveLocal()
  })
  ui.game.onclick=async()=>{
    try{const policy=model('b');if(!policy)throw Error('Escolha uma política');await playGame(domains.get('motor').preview(policy))}
    catch(error){msg(error.message,true)}
  }
  ui.gameDownload.onclick=async()=>{
    try{const policy=model('b');if(!policy)throw Error('Escolha uma política');await playGame(domains.get('motor').preview(policy),true)}
    catch(error){msg(error.message,true)}
  }
  ui.apply.onclick=()=>{
    if(!pair||pair.scenario.split!=='train'||fingerprint(model('b'))!==fingerprint(pair.B.doc.npc.motorPolicy))return
    const doc=structuredClone(pair.B.doc)
    close();commit(doc)
  }
  ui.tick.oninput=()=>{stop();draw(ui.tick.valueAsNumber)}
  ui.restart.onclick=()=>{if(pair&&!busy){stop();draw(0);play()}}
  let rangeDrag
  function spanAt(e){
    const r=ui.span.getBoundingClientRect()
    return Math.round(Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*Number(ui.tick.max))
  }
  ui.span.onpointerdown=e=>{
    if(busy||!pair||e.button!==0)return
    stop();ui.span.setPointerCapture(e.pointerId)
    rangeDrag={start:spanAt(e),id:e.pointerId,pair,from,to}
    ui.span.onpointermove(e)
  }
  ui.span.onpointermove=e=>{
    if(rangeDrag?.id!==e.pointerId||rangeDrag.pair!==pair)return
    const t=spanAt(e);from=Math.min(t,rangeDrag.start);to=Math.max(t,rangeDrag.start)
    draw(t);mark()
  }
  ui.span.onpointerup=e=>{ui.span.onpointermove(e);rangeDrag=null}
  ui.span.onpointercancel=()=>{if(rangeDrag?.pair===pair){from=rangeDrag.from;to=rangeDrag.to;mark()}rangeDrag=null}
  ui.play.onclick=play
  ui.prev.onclick=()=>{stop();draw(position-1)}
  ui.next.onclick=()=>{stop();draw(position+1)}
  ui.peak.onclick=()=>{stop();draw(pair.B.rows.reduce((a,r)=>r.depth>a.depth?r:a).t)}
  ui.curves.onclick=e=>{
    if(!pair)return
    const rect=ui.curves.getBoundingClientRect()
    stop();draw((e.clientX-rect.left)/rect.width*(pair.A.rows.length-1))
  }
  ui.camera.onclick=()=>{orbit=home();draw(position)}
  ui.overlay.oninput=()=>draw(position)
  let drag
  screen.addEventListener('pointerdown',e=>{
    if(!visible)return
    screen.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY]
  })
  screen.addEventListener('pointermove',e=>{
    if(!visible||!drag)return
    orbit.angle-=(e.clientX-drag[0])*.009
    const dy=(e.clientY-drag[1])*.008
    if(e.shiftKey)orbit.lift=Math.max(-1,Math.min(1,orbit.lift+dy))
    else orbit.tilt=Math.max(-.28,Math.min(1.5,orbit.tilt+dy))
    drag=[e.clientX,e.clientY];draw(position)
  })
  screen.addEventListener('lostpointercapture',()=>{drag=null})
  screen.addEventListener('wheel',e=>{
    if(!visible)return
    e.preventDefault();orbit.radius=Math.max(.8,Math.min(8,orbit.radius*Math.exp(e.deltaY*.001)));draw(position)
  },{passive:false})
  new ResizeObserver(()=>{if(visible)draw(position)}).observe(screen)
  function toggle(on){
    visible=on
    if(!on)focusReview(false)
    screen.classList.toggle('ml-screen',on)
    for(const el of nodes)el.hidden=!on
    for(const el of hide)el.classList.toggle('ml-hide',on)
    screen.parentElement.querySelector('.npc-drive')?.classList.toggle('ml-hide',on)
  }
  function close(redraw=true){
    if(!visible)return
    void saveLocal();stop();toggle(false)
    pauseRequested=true
    if(pending)pending(Error('Pausado ao sair'))
    pending=null;worker?.terminate();worker=null
    view?.dispose();view=null;pair=null
    if(redraw)refresh()
  }
  async function show(focus=true){
    if(visible||!host())return
    pause();toggle(true);focusReview(focus);await loadLocal();if(!visible)return
    const applied=read().npc.motorPolicy??null
    ui.receipt.textContent='NPC · '+(applied?labelFor(applied):'controlador padrão')+'   /   '+exp.reviews.length+' avaliações no estudo · A e B são ensaios.'
    const selected=resumeMotorStudy(exp,applied,studyOpened);studyOpened=true
    refreshPolicies();reviewLog();controls();void checkTrainer()
    if(applied){ui.scenario.value='doc';ui.scenario.onchange()}
    const note=applied&&fingerprint(applied)!==fingerprint(selected)?' · B do estudo preservada; NPC mantém '+labelFor(applied):''
    ui.status.textContent=(exp.running?'Em pausa · retome a rodada':'Arraste para girar a câmera. Use a roda para aproximar.')+note
    screen.parentElement.closest('#ws')?.querySelector('#ws-scroll')?.scrollTo(0,0)
    if(exp.display){
      loadPairPolicy('a',exp.display.a);job(()=>simulate(exp.display.scenario,model('a'),model('b')))
    }else if(applied)ui.compare.click()
    else ui.suggest.click()
  }
  ui.exit.onclick=()=>close()
  open.onclick=()=>show(true)
  return {close,show,get visible(){return visible},available(value){open.hidden=!value}}
}
