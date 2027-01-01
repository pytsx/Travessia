import {vegetationCatalogue} from '@travessia/engine/vegetation-catalogue'
import {locationsList} from './authoring/locations.js'
import {authorChapter} from './authoring/chapters.js'
import {campaignData,sceneDoc,entrance,checkCampaign,campaignRewardChapters} from './campaign.js'
import {rewardSources,projectRewardReferences} from './reward-links.js'
import {campaignOrder,isGraph} from './campaign-graph.js'

export function chapterPanel({commit,point,prepare,crossing}){
  const panel=document.createElement('div'),tree=document.createElement('div')
  tree.id='lab-chapters';panel.id='lab-story'
  panel.innerHTML=`<div class="studio-compose">
    <button id="story-back">← Voltar à cena</button><b>Campanha</b>
    <label>Projeto<input id="story-title" maxlength="80" value="Minha jornada"></label>
    <label>Capítulo atual<input id="story-chapter" maxlength="80" value="Capítulo 1"></label>
    <button id="story-start">Iniciar com esta cena</button>
    <div id="story-edit">
      <nav id="story-flow" aria-label="Etapas da missão"></nav>
      <b>Missão e saída</b>
      <label>Objetivo<input id="story-quest" maxlength="80"></label>
      <label>Para liberar a passagem<select id="story-when">
        <option value="reach">Chegar à saída</option><option value="talk">Aceitar um diálogo</option>
        <option value="defeat">Vencer um inimigo</option><option value="operation">Concluir interações</option></select></label>
      <label>Personagem<select id="story-actor"></select></label>
      <label>Após a conversa<select id="story-opponent"></select></label>
      <div id="story-dialogue" class="studio-compose">
        <label class="studio-inline"><input type="checkbox" id="story-branch">Oferecer dois caminhos</label>
        <div id="story-options" class="studio-compose" hidden>
          <label>1 · Resposta<input id="story-first" maxlength="42"></label>
          <label>2 · Resposta sem combate<input id="story-second" maxlength="42"></label>
          <label>Recompensa da resposta 2<input id="story-alternative" maxlength="50"></label>
          <small id="story-route-description">Os dois caminhos se encontram na saída. Só a resposta 1 exige o combate escolhido acima.</small>
        </div>
        <label>Se já recebeu<select id="story-item"></select></label>
        <small id="story-source" role="status" hidden></small>
        <label>Fala alternativa<input id="story-echo" maxlength="180"></label>
      </div>
      <label>Saída X (m)<input type="number" step="any" id="story-x"></label>
      <label>Saída Z (m)<input type="number" step="any" id="story-z"></label>
      <label>Raio (m)<input type="number" min=".5" max="10" step=".25" id="story-radius"></label>
      <button id="story-pick">Marcar no mapa</button>
      <label>Recompensa<input id="story-reward" maxlength="50" placeholder="Objeto recebido"></label>
      <label id="story-ending-label">Epílogo do final<input id="story-ending" maxlength="200" placeholder="Texto ao concluir o jogo"></label>
      <button id="story-save">Aplicar missão</button>
      <b>Continuidade</b>
      <small id="story-link"></small>
      <small id="story-topology-note" role="status" hidden></small>
      <div id="story-fork-controls" class="studio-compose" hidden>
        <b>Dois destinos</b>
        <small id="story-fork-hint"></small>
        <label id="story-first-destination">Destino da resposta 1<input id="story-first-scene" maxlength="80" value="Primeiro caminho"></label>
        <label>Ambiente do primeiro caminho<select id="story-first-location"></select></label>
        <label>Destino da resposta 2<input id="story-second-scene" maxlength="80" value="Segundo caminho"></label>
        <label>Ambiente do segundo caminho<select id="story-second-location"></select></label>
        <button id="story-fork">Criar e ligar os caminhos</button>
      </div>
      <div id="story-connect-controls" class="studio-compose" hidden>
        <label>Ligar a uma cena existente<select id="story-connect-scene"></select></label>
        <button id="story-connect">Ligar destino</button>
      </div>
      <label>Próximo capítulo<input id="story-next" maxlength="80"></label>
      <label>Ambiente inicial<select id="story-location"><option value="">Cena vazia</option><option value="bridge">Outra margem · ponte contínua</option></select></label>
      <div class="studio-compose" id="story-course" hidden>
        <b>Margens da ponte</b>
        <label>Sentido<select id="story-sign"><option value="-1">Para norte (−Z)</option><option value="1">Para sul (+Z)</option></select></label>
        <small id="story-span"></small>
        <label>Partida X (m)<input id="story-ax" type="number" step="any"></label>
        <label>Partida Z (m)<input id="story-az" type="number" step="any"></label>
        <button id="story-origin">Marcar partida no mapa</button>
        <label>Chegada X (m)<input id="story-bx" type="number" step="any"></label>
        <label>Chegada Z (m)<input id="story-bz" type="number" step="any"></label>
        <button id="story-landing">Marcar chegada no mapa</button>
        <label>Preparar à frente (m)<input id="story-ahead" type="number" min="8" max="48"></label>
        <label>Manter atrás (m)<input id="story-behind" type="number" min="8" max="48"></label>
        <small id="story-members"></small>
        <select id="story-pinned" multiple size="3" aria-label="Decoração compartilhada"></select>
        <button id="story-rebind">Atualizar ponte</button>
        <output id="story-bridge-error" role="alert"></output>
      </div>
      <button id="story-append">Criar e ligar ao final</button>
      <b>Arte da campanha</b>
      <label>Construções sem acabamento<select id="story-finish"><option value="">Preservar</option><option value="local">Pelo bioma e horário</option><option value="stone">Rocha desgastada</option><option value="porcelain">Porcelana esmaltada</option></select></label>
      <label class="studio-inline"><input id="story-light" type="checkbox">Iluminar as saídas</label>
      <button id="story-style">Aplicar a todos</button>
      <b>Publicação</b>
      <label>Texto do menu<input id="story-subtitle" maxlength="160" placeholder="Apresentação do jogo"></label>
      <label>HUD<select id="story-hud"><option value="">Preservar</option><option value="top-left">Velocidade à esquerda</option><option value="top-right">Velocidade à direita</option></select></label>
      <label class="studio-inline"><input id="story-still" type="checkbox">Reduzir movimento</label>
      <button id="story-menu">Aplicar menu e tela</button>
      <button id="story-check">Verificar publicação</button>
      <output id="story-report"></output>
    </div>
    <output role="alert" id="story-error"></output>
  </div>`
  const get=id=>panel.querySelector('#story-'+id)
  let current,stamp,preparing
  const run=fn=>()=>{try{get('error').value='';fn()}catch(e){get('error').value=e.message}}
  const base=()=>({title:get('title').value,chapter:get('chapter').value})
  const command=(cmd,fields=base())=>({title:fields.title.trim(),chapter:fields.chapter.trim(),...cmd})
  const apply=cmd=>commit(d=>authorChapter(d,cmd),!['open','append'].includes(cmd.type))
  const edit=cmd=>apply(command(cmd))
  // Preparation must not mix the click-time location with form values typed
  // later, or move an older command into the newly selected author revision.
  async function preparedEdit(read,needsPack,errorKey='error'){
    if(preparing){get('error').value='Aguarde a preparação atual antes de confirmar outra operação.';return}
    const owner={stamp,current};preparing=owner
    const capture=()=>{const fields=base();return {fields,command:command(read(),fields)}}
    const stale=()=>owner.stamp!==stamp||owner.current!==current
    let intent
    const changed=()=>stale()||intent&&JSON.stringify(capture())!==JSON.stringify(intent)
    try{
      get('error').value='';get(errorKey).value=''
      intent=capture()
      if(needsPack(intent.command))await prepare()
      if(changed()){
        get('error').value='A cena ou os parâmetros mudaram durante a preparação. Confira e confirme novamente.'
        return
      }
      apply(intent.command)
      get('error').value=''
    }catch(e){
      if(changed())get('error').value='A cena ou os parâmetros mudaram durante a preparação. Confira e confirme novamente.'
      else get(errorKey).value=e.message
    }finally{if(preparing===owner)preparing=null}
  }
  get('start').onclick=run(()=>edit({type:'start',id:crypto.randomUUID()}))
  for(const {key,label} of locationsList)get('location').add(new Option(label,key))
  for(const field of ['first-location','second-location']){
    get(field).add(new Option('Cena vazia',''))
    for(const {key,label} of locationsList)get(field).add(new Option(label,key))
  }
  const val=id=>get(id).valueAsNumber
  const options=()=>({sign:Number(get('sign').value),x:val('ax'),targetX:val('bx'),start:val('az'),end:val('bz'),
    ahead:val('ahead'),behind:val('behind'),pinned:Array.from(get('pinned').selectedOptions,o=>Number(o.value))})
  get('location').onchange=()=>{
    get('course').hidden=get('location').value!=='bridge'
    get('append').textContent=get('course').hidden?'Criar e ligar ao final':'Ligar pela ponte'
  }
  get('sign').onchange=()=>{
    for(const suffix of ['x','z']){
      const a=get('a'+suffix),b=get('b'+suffix)
      ;[a.value,b.value]=[b.value,a.value]
    }
  }
  for(const [field,prefix] of [['origin','a'],['landing','b']])get(field).onclick=run(()=>point(({x,z})=>{
    get(prefix+'x').value=+x.toFixed(2);get(prefix+'z').value=+z.toFixed(2)
  }))
  get('rebind').onclick=()=>{try{edit({type:'course',course:options()})}catch(e){get('bridge-error').value=e.message}}
  get('append').onclick=()=>preparedEdit(()=>({type:'append',chapter:get('next').value.trim(),
    location:get('location').value,course:options()}),cmd=>!!cmd.location,
    get('location').value==='bridge'?'bridge-error':'error')
  get('fork').onclick=()=>preparedEdit(()=>({type:'fork',first:get('first-scene').value.trim(),
    second:get('second-scene').value.trim(),firstLocation:get('first-location').value,
    secondLocation:get('second-location').value}),cmd=>!!(cmd.firstLocation||cmd.secondLocation))
  get('connect').onclick=run(()=>edit({type:'connect',scene:get('connect-scene').value}))
  get('save').onclick=run(()=>edit({type:'mission',mission:{
    ...(get('ending').value.trim()?{ending:get('ending').value.trim()}:{}),
    title:get('quest').value.trim(),when:get('when').value,actor:Number(get('actor').value),
    ...(get('when').value==='talk'&&Number(get('opponent').value)?{opponent:Number(get('opponent').value)}:{}),
    ...(get('when').value==='talk'&&get('branch').checked?{reply:{
      first:get('first').value.trim(),second:get('second').value.trim(),reward:get('alternative').value.trim()
    }}:{}),
    ...(get('when').value==='talk'&&get('item').value?{echo:{item:get('item').value,line:get('echo').value.trim()}}:{}),
    x:get('x').valueAsNumber,z:get('z').valueAsNumber,radius:get('radius').valueAsNumber,reward:get('reward').value.trim()
  }}))
  get('item').onchange=()=>{
    const item=get('item').value,source=get('source')
    get('echo').parentElement.hidden=!item
    source.hidden=!item
    const providers=item&&current?rewardSources(campaignRewardChapters(current),current.active,item):[]
    source.toggleAttribute('data-missing',!!item&&!providers.length)
    source.textContent=!item?'':providers.length?'Origem: '+providers.map(p=>p.title+' · '+p.label).join(' / '):'Sem origem nos capítulos anteriores. Escolha outra recompensa.'
  }
  get('branch').onchange=()=>{get('options').hidden=!get('branch').checked}
  get('when').onchange=()=>{
    get('dialogue').hidden=get('when').value!=='talk'
    get('actor').parentElement.hidden=!['talk','defeat'].includes(get('when').value)
    get('opponent').parentElement.hidden=get('when').value!=='talk'
  }
  get('pick').onclick=run(()=>point(({x,z})=>{get('x').value=x;get('z').value=z}))
  get('style').onclick=run(()=>edit({type:'style',finish:get('finish').value,light:get('light').checked}))
  get('menu').onclick=run(()=>edit({type:'menu',subtitle:get('subtitle').value,still:get('still').checked,hud:get('hud').value}))
  get('check').onclick=run(()=>{
    get('report').value=''
    checkCampaign(current)
    const docs=current.document.documents
    const bridges=current.document.transitions.filter(l=>l.mode==='continuous')
    const unique=docs.filter(d=>!bridges.some(l=>sceneDoc(current.document,l.to.scene)===d))
    get('report').value=docs.length+' capítulos · '+unique.reduce((n,d)=>n+d.world.entities.length,0)+' objetos · '+Math.ceil(new Blob([JSON.stringify(current.document)]).size/1024)+' KiB de cenas. Entradas e saídas com apoio. '+bridges.length+' ponte(s) contínua(s) e '+(current.document.transitions.length-bridges.length)+' corte(s).'
  })
  const pins=['Entrada','Saída'].map(label=>{
    const pin=document.createElement('span')
    pin.className='story-pin'
    pin.textContent=label;pin.hidden=true
    return pin
  })
  let spawn,markers=[]
  // Expose a detached, lightweight projection on demand, never the collection or its assets.
  function outline(){
    if(!current)return []
    return projectRewardReferences(campaignOrder(current).map(id=>{
      const {world,title}=sceneDoc(current.document,id),m=world.mission
      const actor=n=>world.entities.find(e=>e.id===n)?.character
      return {id,title,active:id===current.active,mission:m&&structuredClone(m),
        performers:Object.fromEntries((m?.beats??[]).filter(b=>b.actor).map(b=>[b.actor,actor(b.actor)?.name])),
        speaker:actor(m?.actor)?.name,line:actor(m?.actor)?.line,enemy:actor(m?.opponent)?.name,
        mode:current.collection.successor(id)?.mode,
        ...(isGraph(current)?{links:current.collection.outgoing(id).map(l=>({id:l.id,to:l.to.scene,mode:l.mode}))}:{}),
        cues:world.sequence?.cues.map(c=>({at:c.at,label:c.label}))??[]}
    }))
  }
  return {panel,tree,outline,project(canvas,view){
    for(const {pin,point} of markers){
      if(!pin.isConnected)canvas.parentNode.append(pin)
      const pos=view&&!canvas.inert&&view.mapPosition(point.x,point.z)
      if(pin.hidden===!!pos)pin.hidden=!pos
      if(pos){pin.style.left=pos.x.toFixed(2)+'%';pin.style.top=pos.y.toFixed(2)+'%'}
    }
    if(!view||panel.hidden||!current||!panel.getClientRects().length){
      for(const pin of pins)if(!pin.hidden)pin.hidden=true
      return
    }
    const exit={x:get('x').valueAsNumber,z:get('z').valueAsNumber}
    const course=!get('course').hidden&&(!get('rebind').hidden?current.active===sceneDoc(current.document,current.active).world.bridgeCourse?.from:true)
    const positions=course?[{x:val('ax'),z:val('az')},{x:val('bx'),z:val('bz')}]:[spawn,exit]
    positions.forEach(({x,z},i)=>{
      const pin=pins[i]
      if(!pin.isConnected)canvas.parentNode.append(pin)
      const pos=view.mapPosition(x,z)
      if(pin.hidden===!!pos)pin.hidden=!pos
      if(!pos)return
      pin.style.left=pos.x.toFixed(2)+'%'
      pin.style.top=pos.y.toFixed(2)+'%'
    })
  },sync(world,revision){
    if(stamp===revision)return
    stamp=revision
    current=campaignData(world)
    for(const marker of markers)marker.pin.remove()
    markers=[]
    const offsets=new Map()
    for(const [i,b] of (world.mission?.beats??[]).entries()){
      const point=b.kind==='visit'?b:world.entities.find(e=>e.id===b.actor)
      if(!point)continue
      const pin=document.createElement('button')
      pin.type='button';pin.dataset.beatPin=b.id;pin.hidden=true
      pin.textContent=(i+1)+' · '+b.title
      pin.title=b.line??b.title
      const key=point.x+','+point.z
      const offset=offsets.get(key)??0
      pin.style.marginTop=(-34-28*offset)+'px'
      offsets.set(key,offset+1)
      markers.push({pin,point})
    }
    tree.replaceChildren()
    get('error').value=get('report').value=''
    get('start').hidden=!!current;get('edit').hidden=!current
    if(!current){get('title').value='Minha jornada';get('chapter').value='Capítulo 1';return}
    const {collection,document:raw,active}=current,item=sceneDoc(raw,active)
    const order=campaignOrder(current),graph=isGraph(current)
    for(const [i,id] of order.entries()){
      const row=document.createElement('button'),chapter=sceneDoc(raw,id)
      row.dataset.chapter=id
      row.textContent=(i+1)+'  '+chapter.title
      const mission=chapter.world.mission
      row.title=mission?.title??'Defina a missão'
      row.dataset.search=[mission?.reward,...chapter.world.entities.map(e=>e.character?.name)].join(' ')
      if(mission?.reward)row.title+=' → '+mission.reward
      if(id===active)row.setAttribute('aria-current','true')
      row.onclick=run(()=>{if(id!==active)edit({type:'open',scene:id})})
      tree.append(row)
    }
    const start=sceneDoc(raw,raw.entry).world
    get('hud').value=start.hud?.widgets.find(w=>w.id==='journey-speed')?.anchor??''
    get('still').checked=start.playProfile?.feedback?.motion===false
    get('subtitle').value=start.sessionMenu?.subtitle??''
    get('title').value=current.title;get('chapter').value=item.title
    const m=world.mission,p=entrance(world)
    spawn=p
    const arches=world.building?.recipe.elements.filter(e=>e.kind==='arch'&&Math.abs(e.at[0]-p.x)<2)??[]
    const suggested=arches.length?Math.min(p.z-5,...arches.map(e=>e.at[2]-2)):p.z-5
    get('quest').value=m?.title??'Encontre a passagem'
    get('when').value=m?.when??'reach'
    get('actor').replaceChildren(...world.entities.filter(e=>e.character).map(e=>new Option(e.character.name,e.id)))
    if(m?.actor)get('actor').value=m.actor
    get('opponent').replaceChildren(new Option('Seguir até a saída',0),
      ...world.entities.filter(e=>e.character?.role==='enemy').map(e=>new Option('Vencer '+e.character.name,e.id)))
    get('opponent').value=m?.opponent??0
    get('branch').checked=!!m?.reply
    get('first').value=m?.reply?.first??'Aceitar'
    get('second').value=m?.reply?.second??'Seguir em paz'
    get('alternative').value=m?.reply?.reward??'Ramo de paz'
    get('branch').onchange()
    const items=new Set(rewardSources(campaignRewardChapters(current),active).map(p=>p.item))
    get('item').replaceChildren(new Option('Usar a fala do personagem',''),...[...items].map(i=>new Option(i,i)))
    if(m?.echo&&!items.has(m.echo.item))get('item').add(new Option(m.echo.item+' · ausente',m.echo.item))
    get('item').value=m?.echo?.item??''
    get('item').parentElement.hidden=!items.size&&!m?.echo
    get('echo').value=m?.echo?.line??''
    get('item').onchange()
    get('when').onchange()
    get('x').value=m?.x??p.x
    get('z').value=m?.z??(world.riverCrossing?p.z-20:suggested)
    get('radius').value=m?.radius??1.5
    get('reward').value=m?.reward??''
    const c=world.bridgeCourse
    const links=collection.outgoing(active)
    const eligible=!!world.riverCrossing&&!c&&order.length<8&&(graph?!links.length&&!!m:order.at(-1)===active)
    get('location').querySelector('[value=bridge]').disabled=!eligible
    get('location').value=''
    get('location').onchange()
    get('bridge-error').value=''
    get('rebind').hidden=!c
    if(c||eligible){
      const center=c?.center??crossing(),a=c?entrance(sceneDoc(raw,c.from).world):p
      const sign=c?.sign??(a.z>center?-1:1)
      const b=c?entrance(sceneDoc(raw,c.to).world):{x:0,z:center+sign*10}
      get('course').hidden=!c
      get('span').textContent='Tabuleiro em X 0 m, entre Z '+(center-8)+' e '+(center+8)+' m. A chegada define a saída da primeira missão.'
      for(const [k,v] of Object.entries({sign,ax:a.x,az:a.z,bx:b.x,bz:b.z,ahead:c?.ahead??18,behind:c?.behind??16}))get(k).value=v
      const decor=world.entities.filter(e=>!e.solid&&!e.dynamic&&e.kind!=='actor'&&e.kind!=='ball')
      get('members').textContent='Atores e objetos sólidos ficam ativos.'+(decor.length?' Selecione o que deve aparecer nas duas margens.':'')
      get('pinned').replaceChildren(...decor.map(e=>new Option((vegetationCatalogue[e.asset]?.label??e.asset??e.kind)+' · #'+e.id,e.id,false,c?.pinned.includes(e.id))))
      get('pinned').hidden=!decor.length
      if(c&&active===c.to&&!m)get('z').value=b.z+sign*10
    }
    get('next').value='Capítulo '+(order.length+1)
    const target=collection.successor(active)?.to.scene
    const dest=target&&sceneDoc(raw,target)
    get('link').textContent='Entrada ('+p.x+', '+p.z+') → '+(dest?dest.title+' ('+entrance(dest.world).x+', '+entrance(dest.world).z+')':'fim da campanha')
    if(c)get('link').textContent=sceneDoc(raw,c.from).title+' ⇄ '+sceneDoc(raw,c.to).title+' · ponte contínua'
    if(graph&&links.length&&!c)get('link').textContent=m?.routes?
      links.map(l=>(l.id===m.routes.first?'1 · ':'2 · ')+sceneDoc(raw,l.to.scene).title).join(' / '):
      'Destino · '+sceneDoc(raw,links[0].to.scene).title
    get('route-description').textContent=m?.routes?'Cada resposta define seu destino; a chegada à saída confirma a passagem.':'Os dois caminhos se encontram na saída. Só a resposta 1 exige o combate escolhido acima.'
    const continuousExit=links.some(l=>l.mode==='continuous')
    const topologyNote=get('topology-note')
    topologyNote.hidden=!graph&&!continuousExit
    topologyNote.textContent=continuousExit?'A ponte tem uma única saída física. As respostas podem convergir nesta passagem; crie destinos distintos em outra cena.':graph?'Escolhas com destinos diferentes usam passagens discretas. Em uma cena final com rio, uma única ponte contínua pode ligar a outra margem.':''
    const canFork=!!m?.reply&&!m.routes&&links.length<=1&&order.length+(links.length?1:2)<=8&&!continuousExit
    get('fork-controls').hidden=!canFork
    get('first-destination').hidden=links.length===1
    get('first-location').parentElement.hidden=links.length===1
    get('first-location').value=get('second-location').value=''
    get('ending').value=m?.ending??''
    get('ending-label').hidden=!!links.length
    get('fork-hint').textContent=links.length?'A resposta 1 preserva '+sceneDoc(raw,links[0].to.scene).title+'.':'As respostas vão abrir duas cenas novas.'
    get('connect-controls').hidden=!graph||!!links.length||!m||order.length<=1
    get('connect-scene').replaceChildren(...order.filter(id=>id!==active).map(id=>new Option(sceneDoc(raw,id).title,id)))
    const flow=get('flow')
    flow.replaceChildren()
    const jump=(label,id)=>{
      const button=document.createElement('button')
      button.type='button'
      button.textContent=label
      button.onclick=()=>{
        const field=get(id)
        field.scrollIntoView({block:'center'})
        field.focus({preventScroll:true})
      }
      flow.append(button)
    }
    if(m){
      const who=id=>world.entities.find(e=>e.id===id)?.character?.name
      if(m.when==='talk')jump('Falar com '+who(m.actor),'actor')
      if(m.when==='operation')jump('Concluir interações','when')
      if(m.when==='defeat'||m.opponent)jump('Vencer '+who(m.opponent??m.actor),m.opponent?'opponent':'actor')
      jump(c&&c.from===active?'Cruzar até '+dest.title:'Chegar à saída',c&&c.from===active?'sign':'x')
      if(m.reward)jump('Receber '+m.reward,'reward')
    }
    const last=!links.length,atLimit=order.length>=8
    get('next').parentElement.hidden=get('location').parentElement.hidden=get('append').hidden=!last||atLimit
    if(last&&atLimit)get('link').textContent+=' · 8 de 8 capítulos'
    get('append').disabled=!m||!last||atLimit
    get('append').title=!last?'Abra uma cena final para continuar':!m?'Aplique a missão deste capítulo primeiro':'Adicionar cena vazia'
  }}
}
