import {authorChapter} from './authoring/chapters.js'
import {campaignData,sceneDoc,entrance,checkCampaign} from './campaign.js'

export function chapterPanel({commit,point}){
  const panel=document.createElement('div'),tree=document.createElement('div')
  tree.id='lab-chapters';panel.id='lab-story'
  panel.innerHTML=`<div class="studio-compose">
    <button id="story-back">← Voltar à cena</button><b>Campanha</b>
    <label>Projeto<input id="story-title" maxlength="80" value="Minha jornada"></label>
    <label>Capítulo atual<input id="story-chapter" maxlength="80" value="Capítulo 1"></label>
    <button id="story-start">Iniciar com esta cena</button>
    <div id="story-edit">
      <b>Missão e saída</b>
      <label>Objetivo<input id="story-quest" maxlength="80"></label>
      <label>Para liberar a passagem<select id="story-when">
        <option value="reach">Chegar à saída</option><option value="talk">Aceitar um diálogo</option>
        <option value="defeat">Vencer um inimigo</option><option value="operation">Concluir interações</option></select></label>
      <label>Personagem<select id="story-actor"></select></label>
      <label>Saída X (m)<input type="number" step="any" id="story-x"></label>
      <label>Saída Z (m)<input type="number" step="any" id="story-z"></label>
      <label>Raio (m)<input type="number" min=".5" max="10" step=".25" id="story-radius"></label>
      <button id="story-pick">Marcar no mapa</button>
      <label>Recompensa<input id="story-reward" maxlength="50" placeholder="Objeto recebido"></label>
      <button id="story-save">Aplicar missão</button>
      <b>Continuidade</b>
      <small id="story-link"></small>
      <label>Próximo capítulo<input id="story-next" maxlength="80"></label>
      <button id="story-append">Criar e ligar ao final</button>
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
  let current,stamp
  const run=fn=>()=>{try{get('error').value='';fn()}catch(e){get('error').value=e.message}}
  const edit=cmd=>commit(d=>authorChapter(d,{title:get('title').value.trim(),chapter:get('chapter').value.trim(),...cmd}))
  get('start').onclick=run(()=>edit({type:'start',id:crypto.randomUUID()}))
  get('append').onclick=run(()=>edit({type:'append',chapter:get('next').value.trim()}))
  get('save').onclick=run(()=>edit({type:'mission',mission:{
    title:get('quest').value.trim(),when:get('when').value,actor:Number(get('actor').value),
    x:get('x').valueAsNumber,z:get('z').valueAsNumber,radius:get('radius').valueAsNumber,reward:get('reward').value.trim()
  }}))
  get('when').onchange=()=>get('actor').parentElement.hidden=!['talk','defeat'].includes(get('when').value)
  get('pick').onclick=run(()=>point(({x,z})=>{get('x').value=x;get('z').value=z}))
  get('menu').onclick=run(()=>edit({type:'menu',subtitle:get('subtitle').value,still:get('still').checked,hud:get('hud').value}))
  get('check').onclick=run(()=>{
    get('report').value=''
    checkCampaign(current)
    const docs=current.document.documents
    get('report').value=docs.length+' capítulos · '+docs.reduce((n,d)=>n+d.world.entities.length,0)+' objetos · '+Math.ceil(new Blob([JSON.stringify(current.document)]).size/1024)+' KiB de cenas. Entradas e saídas com apoio. Troca de mapa por corte.'
  })
  return {panel,tree,sync(world,revision){
    if(stamp===revision)return
    stamp=revision
    current=campaignData(world)
    tree.replaceChildren()
    get('error').value=get('report').value=''
    get('start').hidden=!!current;get('edit').hidden=!current
    if(!current){get('title').value='Minha jornada';get('chapter').value='Capítulo 1';return}
    const {collection,document:raw,active}=current,item=sceneDoc(raw,active)
    for(const [i,id] of collection.order.entries()){
      const row=document.createElement('button'),chapter=sceneDoc(raw,id)
      row.dataset.chapter=id
      row.textContent=(i+1)+'  '+chapter.title
      row.title=chapter.world.mission?.title??'Defina a missão'
      if(id===active)row.setAttribute('aria-current','true')
      row.onclick=run(()=>{if(id!==active)edit({type:'open',scene:id})})
      tree.append(row)
    }
    const start=sceneDoc(raw,raw.entry).world
    get('still').checked=start.playProfile?.feedback?.motion===false
    get('subtitle').value=start.sessionMenu?.subtitle??''
    get('title').value=current.title;get('chapter').value=item.title
    const m=world.mission,p=entrance(world)
    get('quest').value=m?.title??'Encontre a passagem'
    get('when').value=m?.when??'reach'
    get('actor').replaceChildren(...world.entities.filter(e=>e.character).map(e=>new Option(e.character.name,e.id)))
    if(m?.actor)get('actor').value=m.actor
    get('when').onchange()
    get('x').value=m?.x??p.x
    get('z').value=m?.z??p.z-(world.riverCrossing?20:5)
    get('radius').value=m?.radius??1.5
    get('reward').value=m?.reward??''
    get('next').value='Capítulo '+(collection.order.length+1)
    const target=collection.successor(active)?.to.scene
    const dest=target&&sceneDoc(raw,target)
    get('link').textContent='Entrada ('+p.x+', '+p.z+') → '+(dest?dest.title+' ('+entrance(dest.world).x+', '+entrance(dest.world).z+')':'fim da campanha')
    get('append').disabled=!m||!!target||collection.order.length>=8
    get('append').title=target?'Abra o último capítulo para continuar':!m?'Aplique a missão deste capítulo primeiro':'Adicionar cena vazia'
  }}
}
