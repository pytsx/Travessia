import {trainerClient,trainable,approvedReviews} from './trainer-client.js'
import {readMotorPolicy} from '@travessia/engine/articulated-body'
import {npcDocument,compileNpc} from '../body-npc.js'
import {condition} from './conditions.js'
import {replayPair} from './replay.js'
import {nextRollout,qualify,restoreExperiment,newExperiment,fingerprint,evidence} from './experiment.js'

const fmt=(n,i=1)=>n==null?'—':Number(n).toFixed(i).replace('.',',')
const names={walk:'Queda em marcha',oblique:'Impacto oblíquo',rear:'De costas',side:'Lateral',slope:'Rampa',
  steps:'Degraus',double:'Impactos seguidos',barrier:'Obstáculo',balance:'Marcha livre',shoulder:'Ombro',brake:'Frenagem',turn:'Mudança de direção'}
const phases={brace:'Preparação',press:'Apoio',gather:'Flexão',transfer:'Transferência',extend:'Extensão','settle-up':'Estabilização',
  balance:'Equilíbrio',settle:'Acomodação',yield:'Absorção',protect:'Proteção',rest:'Repouso',falling:'Queda',rising:'Retomada',controlled:'Estável',
  unsupported:'Sem apoio',unbalanced:'Fora da base',resting:'Repouso',handoff:'Transição',supported:'Apoio',balancing:'Equilíbrio',stepping:'Passo'}
const votes={approve:'Aprovar B',reject:'Reprovar B',A:'Prefiro A',B:'Prefiro B',unsure:'Inconclusivo'}
const reasons=['Movimento convincente','Perda de equilíbrio','Pé deslizando','Mão sem apoio','Rigidez','Postura estranha','Interpenetração','Retomada pouco natural','Outro']
const download=(file,data)=>{
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}))
  link.download=file;link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),10000)
}
const number=(k,label,min,max,value,step=1)=>`<label>${label}<input data-m="${k}" type="number" min="${min}" max="${max}" value="${value}" step="${step}"></label>`
const labelFor=p=>p?'v'+p.generation+' · '+fingerprint(p).slice(0,5)+(trainable(p)?' · R4':''):'Físico atual'
const path=(values,max)=>values.map((n,i)=>(i?'L':'M')+(i*600/Math.max(1,values.length-1)).toFixed(1)+' '+(60-Math.min(1,n/max)*54).toFixed(1)).join(' ')
const tag=(title,body)=>`<div class="section">${title}</div>${body}`

async function makeWorker(){
  const base64=document.getElementById('studio-motor-worker').textContent
  const binary=Uint8Array.from(atob(base64),c=>c.charCodeAt(0))
  const gzip=new Blob([binary]).stream().pipeThrough(new DecompressionStream('gzip'))
  const url=URL.createObjectURL(new Blob([await new Response(gzip).arrayBuffer()],{type:'text/javascript'}))
  try{return new Worker(url)}finally{URL.revokeObjectURL(url)}
}
export function mountMotor(root,{pause,host,commit,library,read,refresh}){
  const screen=root.querySelector('#body-screen'),canvas=screen.querySelector('canvas')
  const open=document.createElement('button')
  open.id='motor-open';open.textContent='Aprendizado motor';open.hidden=true
  root.querySelector('.npc-panel').prepend(open)
  const nodes=[],hide=[]
  function slot(css,kind,html,replace=true){
    const parent=root.querySelector(css),panel=document.createElement('div')
    if(replace)hide.push(...parent.children)
    panel.className='ml ml-'+kind
    panel.hidden=true;panel.innerHTML=html
    parent.append(panel);nodes.push(panel)
    return panel
  }
  slot('.hs-bar','bar',`<div class="line"><strong>Aprendizado motor</strong>
    <button data-m="exit">Voltar ao NPC</button><button data-m="save">Salvar estudo</button><button data-m="load">Abrir estudo</button>
    <button data-m="export">Exportar política</button><button data-m="import">Importar política</button>
    <input type="file" accept=".json" data-m="file" hidden><button class="prime" data-m="apply">Testar B no NPC</button></div>`)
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
        ${number('speed','Velocidade · m/s',.55,3.6,1.2,.05)}</div>
        <label><input data-m="twice" type="checkbox"> Repetir impacto</label>
        <label><input data-m="internal" type="checkbox"> Só torques internos</label>
        <small>A barreira aparece no plano. A opção interna desliga a assistência angular nos dois corpos.</small>
      </details>
    </div>
    <button data-m="compare" class="prime wide">Simular A e B</button>
    <button data-m="pin" class="wide">Guardar caso</button>
    <div class="block">${tag('02   /   Aprendizagem','<h2>Treino local</h2>')}
    <small data-m="connection"></small>
    <div class="line"><button data-m="undo">Reverter B</button><button data-m="archive">Versões locais</button></div>
    <label>Currículo<select data-m="curriculum"><option value="current">Caso em exibição</option><option value="mixed">Variado · 4 situações</option><option value="saved">Casos guardados</option><option value="feedback">Qualificações autorizadas</option></select></label>
    <div class="cols"><label>Objetivo<select data-m="objective"><option value="control">Controle</option><option value="contact">Contato</option><option value="smooth">Suavidade</option></select></label>
    ${number('seed','Seed',1,99999,307)}</div>
    <div class="line"><button data-m="train" class="prime wide">Treinar rodada</button><button data-m="pause">Pausar</button></div>
    <button data-m="discard" class="wide" hidden>Cancelar rodada pausada</button>
    <div class="bar"><i data-m="progress"></i></div><p data-m="status" aria-live="polite"></p>
    <small data-m="parity"></small>
    <button data-m="validate" class="wide">Validar em 4 casos</button>
    <small data-m="validation">Avaliação independente reservada.</small></div>
    <details><summary>Histórico de rodadas</summary><div data-m="history"></div></details>`)
  slot('.channel-inspector','right',`
    ${tag('03   /   Supervisão','<h2>Qualidade do movimento</h2>')}
    <div class="verdict" data-m="metrics"></div>
    <p data-m="diagnosis"></p>
    <button class="wide" data-m="peak">Inspecionar pico de B</button>
    <div class="block"><h3>Trecho em avaliação</h3>
      <div class="cols"><button data-m="from">Início</button><button data-m="to">Fim</button></div>
      <small data-m="range"></small>
      <div class="segment" data-m="votes"></div>
      <label>Motivo<select data-m="reason"></select></label>
      <label><input type="checkbox" data-m="consent"> Autorizar uso no treino</label>
      <button class="prime wide" data-m="submit">Registrar avaliação</button>
      <p data-m="reviewState">Uma avaliação entra no histórico antes de qualquer ajuste dos pesos.</p>
      <div data-m="reviewLog"></div>
    </div>
    <div class="section">Homologação bloqueada</div>
    <small>O limite físico continua em 4 mm. O jogo mantém a versão escolhida. A aprovação visual não libera um modelo.</small>`)
  const top=slot('.hs-center','top',`
    <div class="line spread"><div class="line"><b class="a">A</b><select aria-label="Referência A" data-m="a"></select>
    <b class="b">B</b><select aria-label="Candidata B" data-m="b"></select></div>
    <label><input data-m="overlay" type="checkbox"> Forças e apoios</label>
    <button data-m="camera">Câmera inicial</button></div>`,false)
  screen.before(top)
  hide.push(...root.querySelectorAll('.hs-center > :is(.hs-tools,.hs-note,.hs-views)'))
  slot('#body-screen','hud',`<section><b class="a" data-m="nameA"></b><span data-m="liveA"></span></section><section><b class="b" data-m="nameB"></b><span data-m="liveB"></span></section>`,false)
  slot('.hs-center','info',`<div class="note line spread"><span data-m="info" role="status"></span><span data-m="detail"></span></div>`,false)
  slot('.hs-bottom','bottom',`
    <div><div class="line"><button data-m="play">Reproduzir</button><button data-m="prev" title="Quadro anterior">−1</button><button data-m="next" title="Próximo quadro">+1</button>
    <input aria-label="Quadro do replay" data-m="tick" type="range" min="0" max="899" value="0"><b data-m="time"></b>
    <select data-m="rate" aria-label="Velocidade" style="width:70px"><option value="1">1×</option><option value=".5">½×</option><option value=".25">¼×</option></select></div>
    <div class="line spread"><small>Penetração por quadro · mm</small><small class="warn">Limite de 4 mm</small></div>
    <svg viewBox="0 0 600 64" preserveAspectRatio="none" data-m="curves"></svg></div>
    <div><div class="line spread"><h3>Aprendizagem</h3><b class="b" data-m="count"></b></div><small data-m="gain"></small>
    <svg data-m="chart" viewBox="0 0 600 64" preserveAspectRatio="none"></svg><small data-m="used"></small></div>`)
  const ui=Object.fromEntries(nodes.flatMap(node=>Array.from(node.querySelectorAll('[data-m]'),n=>[n.dataset.m,n])))
  Object.entries(names).forEach(([k,v],i)=>ui.scenario.add(new Option(v,'preset-'+i)))
  for(const r of reasons)ui.reason.add(new Option(r))
  const models=JSON.parse(document.getElementById('studio-motor-models')?.textContent??'[]')
  const trainer=trainerClient()
  let exp=newExperiment(models[0])
  for(const p of models.slice(1))exp.policies.push(readMotorPolicy(p))
  const parents=new Map()
  const parentIndex=()=>{
    const p=model('b')
    if(!p)return -1
    const key=fingerprint(p)
    const id=exp.rounds.findLast(r=>r.change&&fingerprint(r.policy)===key)?.parent??parents.get(key)
    return exp.policies.findIndex(q=>fingerprint(q)===id)
  }
  function trackParent(child,prior){
    if(prior&&fingerprint(child)!==fingerprint(prior))parents.set(fingerprint(child),fingerprint(prior))
  }
  trackParent(models[0],models[1])
  let visible=false,busy=false,pair,view,worker,pending,serial=0,playing=false,request,position=0,from=0,to=0,vote='',orbit
  const loadPairPolicy=(k,p)=>{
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
  const num=key=>{
    const el=ui[key]
    if(!el.checkValidity()||!Number.isFinite(el.valueAsNumber))throw Error('Confira os valores do cenário')
    return el.valueAsNumber
  }
  function refreshPolicies(){
    const a=ui.a.value||'-1'
    ui.a.replaceChildren(new Option('Físico atual','-1'))
    ui.b.replaceChildren()
    exp.policies.forEach((p,i)=>{for(const k of ['a','b'])ui[k].add(new Option(labelFor(p),String(i)))})
    ui.a.value=exp.policies[a]?a:'-1';ui.b.value=String(exp.selected)
    charts()
  }
  function scenario(){
    const key=ui.scenario.value
    if(key==='display'&&pair)return pair.scenario
    if(key.startsWith('preset-'))return condition('train',Number(key.slice(7)))
    if(key.startsWith('saved-'))return exp.saved[Number(key.slice(6))]
    const doc=structuredClone(read())
    delete doc.npc.motorPolicy
    doc.npc.bilateralReplant=true
    if(key==='custom'){
      const terrain=ui.terrain.value,walk=ui.start.value!=='idle',tick=terrain==='steps'?96:walk&&num('speed')>1.55?72:40
      const force=num('force'),angle=num('angle'),mass=num('mass')
      for(const s of doc.articulation.segments){
        s.mass*=mass;s.friction=num('friction')
        if(s.inertia)s.inertia=s.inertia.map(x=>x*mass)
      }
      Object.assign(doc,npcDocument(doc.articulation,{model:doc.npc.model,action:'free',terrain,slope:num('slope'),
        stepHeight:num('step')/100,obstacle:num('block')/100,scale:num('scale'),adaptiveReach:true,
        bilateralReplant:true,internalOnly:ui.internal.checked}))
      const commands=doc.commands=[]
      if(walk)commands.push({tick:1,move:1,turn:ui.start.value==='turn'?1:0,speed:num('speed')})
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
    ui.detail.textContent=axis?.role==='stride'?'Período do passo · '+fmt(axis.delta*100,2)+' %':axis?axis.id+'  '+fmt(axis.target,2)+' rad  ['+fmt(axis.min,2)+' … '+fmt(axis.max,2)+']  Δ '+fmt(axis.delta,3):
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
    for(const k of ['compare','train','validate','load','import','apply','export','scenario','a','b','pin','submit','save'])ui[k].disabled=busy
    for(const b of ui.reviewLog.children)b.disabled=busy
    ui.pause.disabled=!busy||!exp.running
    ui.discard.hidden=busy||!exp.running
    ui.train.textContent=exp.running?'Retomar':'Treinar rodada'
    if(exp.running&&busy)ui.train.textContent='Treinando…'
    const ready=trainable(model('b'))||exp.running?.version===2
    ui.train.disabled=busy||!ready||!trainer.connected
    ui.undo.disabled=busy||parentIndex()<0
    ui.archive.disabled=busy||!trainer.connected
    ui.connection.textContent=trainer.connected?(ready?'Python local · CMU e Rapier · 60 Hz':'Selecione uma versão R4 para treinar.'):'Modo offline · para treinar, abra Treinar.cmd.'
    const training=pair?.scenario.split==='train'
    ui.pin.disabled=busy||!training
    ui.apply.disabled=busy||!training||fingerprint(model('b'))!==fingerprint(pair.B.doc.npc.motorPolicy)
    ui.consent.disabled=!training
    if(!training)ui.consent.checked=false
    ui.submit.disabled=busy||!pair||!vote
    for(const k of ['play','peak','next','prev','from','to','tick'])ui[k].disabled=!pair
    mark()
  }
  function charts(){
    const points=exp.rounds.map(r=>r.scores[r.best]),last=exp.rounds.at(-1)
    ui.count.textContent=points.length+(points.length===1?' rodada':' rodadas')
    ui.parity.textContent=last?.parity?'Python ↔ JS · '+last.parity.count+' amostras · erro máx. '+last.parity.error+' · '+fmt(last.pythonMs,0)+' ms em Python':''

    ui.used.textContent=last?'Avaliações usadas · '+last.preference.ids.length+'   /   Pesos alterados · '+last.change:'Nenhum treino nesta sessão'
    ui.history.replaceChildren()
    for(const [i,r] of exp.rounds.entries()){
      const line=document.createElement('button')
      line.className='wide'
      line.title='Repetir a primeira situação contra o modelo de entrada'
      line.onclick=()=>job(()=>simulate(r.scenarios[0],exp.policies.find(p=>fingerprint(p)===r.parent)??null,r.policy))
      line.textContent='#'+(i+1)+' · v'+r.policy.generation+' · '+r.results[r.best].filter(x=>x.strict).length+'/'+r.scenarios.length+' integrais · '+fmt(r.scores[r.best],2)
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
  function display(t=0){
    view?.dispose();view=replayPair(host(),library(),pair)
    stop();const a=pair.A.summary,b=pair.B.summary
    from=0;to=a.ticks-1;ui.tick.max=to;vote='';ui.consent.checked=false
    for(const btn of ui.votes.children)btn.classList.remove('ml-on')
    ui.nameA.textContent='A   ·   '+labelFor(pair.A.doc.npc.motorPolicy)
    ui.nameB.textContent='B   ·   '+labelFor(pair.B.doc.npc.motorPolicy)
    ui.metrics.replaceChildren()
    for(const [name,fn] of [['Medição',(_,key)=>key],['Pico na subida',r=>fmt(r.mm,2)+' mm'],['Trajeto completo',r=>fmt(r.fullMm,2)+' mm'],
      ['Retorno KCC',r=>r.returnTick==null?'—':r.returnTick],['Marcha / apoio',r=>r.post+' q.'],['Deslize',r=>fmt(r.slip,2)+' m/s'],
      ['Giro médio',r=>fmt(r.spin,1)+' rad/s'],['Custo por passo',r=>fmt(r.ms/r.ticks,2)+' ms'],['Critério da subida',r=>r.pass?'Passou':'Falhou'],['Êxito integral',r=>r.strict?'Passou':'Falhou']]){
      for(const value of [name,fn(a,'A'),fn(b,'B')]){
        const span=document.createElement('span');span.textContent=value;ui.metrics.append(span)
      }
    }
    const peakFrame=pair.B.rows.reduce((a,r)=>r.depth>a.depth?r:a)
    const peak=peakFrame.pair
    ui.diagnosis.textContent=(peak?'Pico em '+peakFrame.t+' · '+peak.a+' × '+(peak.b??'superfície')+'. ':'')+
      (b.dynamic&&!b.returnTick?'Sem retorno ao KCC. ':'')+'B · '+b.active+' passos físicos e '+b.strideTicks+' de marcha. Assistência angular de '+fmt(b.assistance,1)+' N·m·s.'
    ui.diagnosis.classList.toggle('warn',!b.strict)
    const max=Math.max(5,a.fullMm,b.fullMm)*1.1,y=60-4/max*54
    ui.curves.innerHTML='<path d="M0 '+y+' H600" stroke="#c9826c" stroke-dasharray="5 5"/>'+
      ['A','B'].map((k,i)=>'<path d="'+path(pair[k].rows.map(r=>r.depth),max)+'" fill="none" stroke="'+(i?'#87e0c6':'#e8bd80')+'" stroke-width="1.6" vector-effect="non-scaling-stroke"/>').join('')+
      '<line x1="0" x2="0" y1="0" y2="64" stroke="white"/>'
    msg((pair.scenario.split==='train'?'Treino':'Validação')+' · '+pair.scenario.seed+' · '+a.ticks+' passos a 60 Hz')
    controls();draw(t)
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
      const original=JSON.stringify(prior.evidence)===JSON.stringify({A:evidence(A),B:evidence(B)})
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
  async function train(){
    if(!exp.running){
      const seed=num('seed'),mode=ui.curriculum.value
      const scenarios=mode==='mixed'?Array.from({length:4},(_,i)=>condition('train',(seed+i)%100000,true)):
        mode==='feedback'?exp.reviews.filter(x=>x.authorized&&x.vote!=='unsure').map(x=>x.scenario).slice(-8):
        mode==='saved'?exp.saved.slice(-8):[pair?.scenario].filter(Boolean)
      if(!scenarios.length)throw Error('Simule ou guarde um caso de treino primeiro.')
      const policy=model('b')
      if(scenarios.some(c=>c.split!=='train'))throw Error('O caso de validação é reservado.')
      exp.running={version:2,policy,scenarios,seed,ids:approvedReviews(exp.reviews).map(r=>r.id),objective:ui.objective.value,episodes:[]}
    }
    const round=exp.running,total=round.scenarios.length*3
    if(round.version!==2)throw Error('Rodada antiga. Selecione uma versão R4 em um novo estudo.')
    pauseRequested=false;controls()
    const paused=done=>{
      ui.progress.style.width=(100*done/total)+'%'
      if(!pauseRequested&&visible)return false
      ui.status.textContent='Em pausa · '+done+' de '+total+' concluídos'
      return true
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
    try{result=await trainer.finish(round)}catch(e){delete round.ticket;throw e}
    exp.rounds.push(result);exp.running=null
    const index=exp.policies.findIndex(p=>fingerprint(p)===fingerprint(result.policy))
    exp.selected=index<0?exp.policies.push(result.policy)-1:index
    ui.seed.value=1+round.seed%99999
    refreshPolicies();reviewLog()
    ui.status.textContent=(result.change?'Novo checkpoint · v'+result.policy.generation:'Mantida a versão anterior')+
      ' · '+total+' episódios · '+result.change+' pesos alterados'
    ui.reviewState.textContent='Avaliações usadas · '+result.preference.ids.length+'  /  Comandos supervisionados · '+result.preference.labels
    await simulate(round.scenarios[0],model('a'),result.policy)
  }
  async function validate(){
    const rows=[],a=model('a'),b=model('b')
    for(let i=0;i<4;i++){
      const c=condition('validation',i+24,true)
      ui.status.textContent='Validando A e B · '+(i+1)+' de 4'
      const metrics=[]
      for(const p of [a,b])metrics.push(await execute(c,p))
      rows.push({c,metrics})
      ui.progress.style.width=(i+1)*25+'%'
    }
    exp.validations.push({a,b,rows})
    showValidation(exp.validations.at(-1))
    ui.status.textContent='Validação concluída · 8 episódios'
    await simulate(rows.find(r=>!r.metrics[1].strict)?.c??rows[0].c,a,b)
  }
  function showValidation(last){
    if(!last){ui.validation.textContent='Avaliação independente reservada.';return}
    const {a,b,rows}=last
    const counts=[0,1].map(k=>rows.filter(r=>r.metrics[k].strict).length)
    ui.validation.textContent='Trajeto completo · A '+counts[0]+'/4 · B '+counts[1]+'/4. Sem promoção.'
    for(const r of rows){
      const line=document.createElement('button')
      line.className='wide'
      line.textContent=names[r.c.kind]+' · '+r.metrics.map(m=>m.strict?'✓':'×').join(' / ')
      line.title=labelFor(a)+' × '+labelFor(b)
      line.onclick=()=>job(()=>simulate(r.c,a,b))
      ui.validation.append(line)
    }
  }
  function saveCases(){
    for(const o of Array.from(ui.scenario.options))if(o.value.startsWith('saved-'))o.remove()
    exp.saved.forEach((s,i)=>ui.scenario.add(new Option((names[s.kind]??'Caso '+(i+1))+' · '+s.seed,'saved-'+i)))
  }
  ui.compare.onclick=()=>job(()=>simulate(scenario(),model('a'),model('b')))
  ui.scenario.onchange=()=>{ui.custom.hidden=ui.scenario.value!=='custom'}
  ui.undo.onclick=()=>job(async()=>{
    const index=parentIndex()
    if(index<0)return
    const old=model('b')
    await simulate(pair?.scenario??scenario(),old,exp.policies[index],position)
    ui.status.textContent='B restaurada · a versão anterior está em A.'
  })
  ui.archive.onclick=()=>job(async()=>{
    const versions=await trainer.history()
    for(const {policy,parent} of versions){
      if(!exp.policies.some(p=>fingerprint(p)===fingerprint(policy)))exp.policies.push(policy)
      if(fingerprint(policy)!==parent)parents.set(fingerprint(policy),parent)
    }
    refreshPolicies()
    ui.status.textContent=versions.length+' rodadas locais. Escolha a versão em A ou B.'
  })
  ui.discard.onclick=()=>{
    if(busy)return
    exp.running=null;ui.progress.style.width='0%'
    ui.status.textContent='Rodada cancelada. Versões e avaliações preservadas.'
    controls()
  }
  ui.train.onclick=()=>job(train)
  ui.validate.onclick=()=>job(validate)
  ui.pause.onclick=()=>{pauseRequested=true;ui.status.textContent='Pausa após o episódio atual…';ui.pause.disabled=true}
  ui.a.onchange=ui.b.onchange=()=>{
    trackParent(model('b'),exp.policies[exp.selected])
    exp.selected=Number(ui.b.value)
    if(pair)job(()=>simulate(pair.scenario,model('a'),model('b'),position))
  }
  ui.pin.onclick=()=>{
    if(pair.scenario.split!=='train')return
    exp.saved.push(pair.scenario);saveCases()
    ui.status.textContent='Caso '+exp.saved.length+' guardado para o currículo.'
  }
  ui.from.onclick=()=>{from=position;to=Math.max(from,to);mark()}
  ui.to.onclick=()=>{to=position;from=Math.min(from,to);mark()}
  ui.submit.onclick=()=>{
    if(busy||!pair||!vote)return
    const r=qualify(pair,{from,to,vote,reason:ui.reason.value,authorized:ui.consent.checked},exp.reviews.length+1)
    exp.reviews.push(r)
    reviewLog();vote='';ui.consent.checked=false
    for(const b of ui.votes.children)b.classList.remove('ml-on')
    mark()
    ui.reviewState.textContent='Registro '+r.id+' · '+(r.authorized&&r.vote!=='unsure'?'aguardando treino':'somente histórico')+'. Salve o estudo para conservar.'
  }
  ui.save.onclick=()=>{
    exp.display=pair?{scenario:pair.scenario,a:pair.A.doc.npc.motorPolicy??null}:null
    const r=exp.running
    const running=r?{version:2,policy:r.policy,seed:r.seed,scenarios:r.scenarios,ids:r.ids,objective:r.objective}:null
    download('Travessia-Estudo.json',{...exp,running})
    msg('Estudo exportado · '+exp.rounds.length+' rodadas')
  }
  ui.export.onclick=()=>{
    const p=model('b')
    download('Travessia-R'+p.contract.schema.split('/').at(-1)+'-v'+p.generation+'-'+fingerprint(p)+'.json',p)
  }
  let study
  for(const k of ['load','import'])ui[k].onclick=()=>{study=k==='load';ui.file.click()}
  ui.file.onchange=()=>job(async()=>{
    const f=ui.file.files[0];ui.file.value=''
    if(!f)return
    if(f.size>(study?32*1024*1024:32768))throw Error('Arquivo grande demais')
    const data=JSON.parse(await f.text())
    if(study){
      const loaded=restoreExperiment(data)
      for(const c of loaded.saved)if(c.document)compileNpc(c.document)
      exp=loaded
      if(exp.running?.version===1)exp.running=null
      parents.clear();saveCases();showValidation(exp.validations.at(-1));ui.a.value='-1';reviewLog()
      ui.status.textContent=exp.running?'Rodada reaberta · retome para repetir os episódios':'Estudo reaberto · '+exp.rounds.length+' rodadas'
      ui.scenario.value='custom';ui.scenario.onchange()
    }else{
      const policy=readMotorPolicy(data)
      trackParent(policy,model('b'))
      exp.selected=exp.policies.push(policy)-1
    }
    refreshPolicies()
    const c=study?(exp.display?.scenario??exp.rounds.at(-1)?.scenarios[0]??exp.saved[0]??scenario()):pair?.scenario??scenario()
    if(study&&exp.display)loadPairPolicy('a',exp.display.a)
    await simulate(c,model('a'),model('b'))
  })
  ui.apply.onclick=()=>{
    if(!pair||pair.scenario.split!=='train'||fingerprint(model('b'))!==fingerprint(pair.B.doc.npc.motorPolicy))return
    const doc=structuredClone(pair.B.doc)
    close();commit(doc)
  }
  ui.tick.oninput=()=>{stop();draw(ui.tick.valueAsNumber)}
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
    screen.classList.toggle('ml-screen',on)
    for(const el of nodes)el.hidden=!on
    for(const el of hide)el.classList.toggle('ml-hide',on)
    screen.parentElement.querySelector('.npc-drive')?.classList.toggle('ml-hide',on)
  }
  function close(redraw=true){
    if(!visible)return
    stop();toggle(false)
    pauseRequested=true
    if(pending)pending(Error('Pausado ao sair'))
    pending=null;worker?.terminate();worker=null
    view?.dispose();view=null;pair=null
    if(redraw)refresh()
  }
  function show(){
    if(visible||!host())return
    pause();toggle(true);refreshPolicies();reviewLog();controls()
    if(read().npc.motorPolicy){
      ui.scenario.value='doc';ui.scenario.onchange()
      loadPairPolicy('b',read().npc.motorPolicy)
    }
    ui.status.textContent=exp.running?'Em pausa · retome a rodada':'Arraste para girar a câmera. Use a roda para aproximar.'
    screen.parentElement.closest('#ws')?.querySelector('#ws-scroll')?.scrollTo(0,0)
    ui.compare.click()
  }
  ui.exit.onclick=()=>close()
  open.onclick=show
  return {close,show,get visible(){return visible},available(value){open.hidden=!value}}
}
