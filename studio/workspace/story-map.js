import {$,lab} from './adapter.js'
import {icon} from './icons.js'

// Layout is derived from the ordered engine visit and its legal objectives.
// Edges do not store a competing copy of the campaign.
export function events(chapters){
  const nodes=[],edges=[],references=[],sceneNodes=new Map(),pendingLinks=[]
  const graph=chapters.some(ch=>ch.links!==undefined)
  let previous
  for(const [index,ch] of chapters.entries()){
    const m=ch.mission,base=index*236
    const add=(column,row,kind,title,text,action,actor)=>{
      const n={x:24+column*196,y:base+92+row*47,kind,title,text,action,actor,ch}
      nodes.push(n)
      return n
    }
    const link=(a,b)=>{if(a&&b)edges.push([a,b]);return b}
    const scene=add(0,0,'scene','Cena '+String(index+1).padStart(2,'0'),ch.title,'chapter')
    sceneNodes.set(ch.id,scene)
    if(!graph)link(previous,scene)
    let cursor=link(scene,add(1,0,'goal','Objetivo',m?.title||'Definir missão','quest'))
    let col=2,alternative
    if(m?.when==='talk'){
      cursor=link(cursor,add(col++,0,'speech',ch.speaker,ch.line,'speaker',m.actor))
      if(m.echo){
        const rule=add(col-1,-1.65,'condition','Se tem '+m.echo.item,m.echo.line,'item')
        rule.sources=ch.rewardSources
        rule.missing=!rule.sources.length
        for(const source of rule.sources){
          const producer=nodes.find(n=>n.ch.id===source.id&&n.kind==='reward'&&n.action===source.choice)
          if(producer)references.push([producer,rule])
        }
        link(rule,cursor)
      }
      const first=link(cursor,add(col,-1,'choice','1 · Resposta',m.reply?.first??'Aceitar','branch'))
      const second=link(cursor,add(col++,1,'choice','2 · Resposta',m.reply?.second??'Adiar e voltar','branch'))
      if(m.reply)alternative=second
      else link(second,cursor)
      cursor=first
    }
    if(m?.opponent||m?.when==='defeat')
      cursor=link(cursor,add(col++,alternative?-1:0,'combat','Vencer',ch.enemy??ch.speaker,'speaker',m.opponent??m.actor))
    if(m?.when==='operation')cursor=link(cursor,add(col++,0,'condition','Condição','Concluir interações','operations'))
    if(m?.beats){
      for(const [index,beat] of m.beats.entries()){
        const addStep=(from,row)=>{
          const n=add(col,row,'beat',(index+1)+' · '+(beat.kind==='visit'?'Ponto':beat.kind==='fight'?'Combate':ch.performers?.[beat.actor]??'Fala'),beat.title,'beat',beat.actor)
          n.beat=beat
          return link(from,n)
        }
        if(beat.on!=='second')cursor=addStep(cursor,alternative?-1:0)
        if(alternative&&beat.on!=='first')alternative=addStep(alternative,1)
        col++
      }
    }
    if(graph&&m?.routes){
      // Same physical exit, distinct accepted rewards and destination links.
      // No fictitious edge between the two alternatives after the dialogue.
      const exit=(row,from)=>link(from,add(col,row,'exit','Saída '+(row<0?'1':'2'),
        'X '+(+m.x.toFixed(2))+'   Z '+(+m.z.toFixed(2))+' · '+m.radius+' m','x'))
      for(const [row,from,choice,item] of [[-1,cursor,'reward',m.reward],[1,alternative,'alternative',m.reply.reward]]){
        const reward=link(exit(row,from),add(col+1,row,'reward',row<0?'Se escolheu 1':'Se escolheu 2',item||'Sem objeto',choice))
        const selected=ch.links.find(l=>l.id===m.routes[row<0?'first':'second'])
        const destination=chapters.find(c=>c.id===selected.to)
        const end=link(reward,add(col+2,row,'next','Destino '+(row<0?'1':'2'),destination.title,'nextScene'))
        end.destination=selected.to;pendingLinks.push([end,selected.to])
      }
      if(ch.cues.length)add(0,1.7,'time','Linha do tempo',ch.cues.map(c=>c.label).join(' · '),'time')
      continue
    }
    if(m){
      const exit=add(col++,0,'exit',ch.mode==='continuous'?'Cruzar a ponte':'Alcançar a saída',
        'X '+(+m.x.toFixed(2))+'   Z '+(+m.z.toFixed(2))+'   ·   '+m.radius+' m','x')
      link(cursor,exit);link(alternative,exit)
      cursor=exit
      if(m.reward||m.reply){
        const primary=link(cursor,add(col,m.reply?-1:0,'reward',m.reply?'Se escolheu 1':'Receber',m.reward||'Sem objeto','reward'))
        alternative=m.reply?link(cursor,add(col,1,'reward','Se escolheu 2',m.reply.reward||'Sem objeto','alternative')):null
        cursor=primary;col++
      }else alternative=null
    }
    const destination=graph?ch.links[0]?.to:null
    if(!ch.mode&&m?.ending)cursor=link(cursor,add(col++,0,'ending','Epílogo',m.ending,'ending'))
    const end=add(col,0,'next',ch.mode==='continuous'?'Ponte contínua':ch.mode?'Transição':'Final',
      ch.mode?(graph?chapters.find(c=>c.id===destination)?.title:chapters[index+1]?.title):'Ligar nova cena',ch.mode?'nextScene':'next')
    if(destination){end.destination=destination;pendingLinks.push([end,destination])}
    link(cursor,end);if(m)link(alternative,!ch.mode&&m.ending?cursor:end)
    previous=end
    if(ch.cues.length)add(0,1.7,'time','Linha do tempo',ch.cues.map(c=>c.label).join(' · '),'time')
  }
  for(const [a,id] of pendingLinks)edges.push([a,sceneNodes.get(id)])
  return {nodes,edges,references}
}

function curve(a,b){
  const right=a.x+166,mid=a.y+32,end=b.y+32
  if(b.x<a.x&&a.ch!==b.ch){
    const y=a.y+150
    return 'M'+(right-83)+' '+(mid+32)+' V'+y+' H'+(b.x+83)+' V'+b.y
  }
  if(a.x===b.x)return 'M'+(a.x+83)+' '+(a.y+64)+' V'+b.y
  if(b.x<a.x)return 'M'+(a.x+83)+' '+(mid+32)+' v12 H'+(b.x+83)+' V'+(end+32)
  const half=(right+b.x)/2
  return 'M'+right+' '+mid+' C'+half+' '+mid+' '+half+' '+end+' '+b.x+' '+end
}

export function storyMap({api,ui,storyMode,inspect,clear,editBeat}){
  const view=$('ws-view'),toggle=$('ws-graph'),panel=document.createElement('div')
  panel.id='ws-map';panel.hidden=true
  panel.setAttribute('aria-label','Mapa de acontecimentos')
  panel.innerHTML='<header><b></b><small></small><em></em><button id="map-overview" aria-pressed="false">Rotas</button><button id="map-details">Editar missão</button><button id="map-append">'+icon('plus')+'Cena</button><button id="map-play">'+icon('play')+'Jogar daqui</button><button id="map-back">'+icon('cube')+'Voltar ao mundo</button></header><div id="map-test"><button id="map-start-play">Jogar do início</button><label for="map-route">Chegar por</label><select id="map-route"></select><span id="map-items"></span><button id="map-rehearse">Ensaiar chegada</button></div><div id="map-scroll"><div id="map-track"></div></div>'
  view.append(panel)
  const track=$('map-track'),scroller=$('map-scroll')
  let chapters=[],pending,restoreRight=false
  let overview=false
  const route=$('map-route'),test=$('map-test')
  function updateTest(current){
    const previous=route.value,paths=current?api.command('approaches'):[]
    test.hidden=!current||chapters.length<2
    $('map-start-play').disabled=$('map-play').disabled
    for(const node of [...test.children].slice(1))node.hidden=!paths[0]?.path.length
    route.replaceChildren()
    for(const r of paths){
      const label=r.path.map(step=>step.reply??step.title).join(' → ')
      route.add(new Option(label,r.key))
    }
    if(paths.some(p=>p.key===previous))route.value=previous
    route.onchange=()=>{
      const chosen=paths[route.selectedIndex]
      const label=chosen?.items.join(' · ')||'Sem itens'
      $('map-items').textContent=label
      $('map-items').title=label
      route.title=route.selectedOptions[0]?.textContent??''
      $('map-rehearse').disabled=$('map-play').disabled||!chosen
      const ids=new Set(chosen?.path.map(p=>p.id))
      for(const n of track.querySelectorAll('[data-route-scene]'))
        n.toggleAttribute('data-via',ids.has(n.dataset.routeScene))
    }
    route.onchange()
  }
  function preview(key){
    const rev=api.state.revision
    close()
    api.command('rehearse',rev,key)
  }
  $('map-start-play').onclick=()=>preview('start')
  $('map-rehearse').onclick=()=>preview(route.value)
  $('map-overview').onclick=()=>{
    overview=!overview;draw()
    scroller.scrollLeft=0
  }
  const nav=document.createElement('nav')
  nav.id='map-sections'
  const parts=[['mission','Acontecimento'],['link','Passagem'],['style','Publicação']]
  for(const [key,title] of parts){
    const tab=document.createElement('button')
    tab.textContent=title;tab.dataset.part=key
    tab.onclick=()=>section(({mission:'quest',link:'next',style:'subtitle'})[key])
    nav.append(tab)
  }
  $('story-flow').before(nav)
  let part='mission'
  for(const el of $('story-edit').children){
    if(el.tagName==='B'&&el.textContent==='Continuidade')part='link'
    if(el.tagName==='B'&&el.textContent==='Arte da campanha')part='style'
    if(el!==nav&&el.id!=='story-error')el.dataset.section=part
  }
  function present(key){
    lab('story').dataset.part=key
    for(const tab of nav.children)tab.setAttribute('aria-pressed',String(key===tab.dataset.part))
  }
  function close(returnToScene=true){
    if(panel.hidden)return
    pending=null
    panel.hidden=true;toggle.setAttribute('aria-expanded','false')
    lab('canvas').inert=false
    delete lab('story').dataset.part
    if(restoreRight&&returnToScene)ui.reveal('right',false)
    if(returnToScene){storyMode(false);clear();lab('canvas').focus()}
  }
  function section(id){
    storyMode(true)
    const field=$('story-'+id)
    present(field?.closest('[data-section]')?.dataset.section??'mission')
    if(id==='branch'&&$('story-when').value!=='talk')id='when'
    const control=field?.getClientRects().length?field:$('story-'+id)
    control?.scrollIntoView({block:'center'});control?.focus({preventScroll:true})
  }
  function activate(ch,fn){
    if(!api.state.canEdit)return
    if(ch.active)return fn()
    const button=[...lab('chapters').children].find(b=>b.dataset.chapter===ch.id)
    if(!button)return
    pending={id:ch.id,fn}
    button.click()
    if($('story-error').value)pending=null
  }
  function jump({ch,action,actor,destination,beat}){
    if(action==='nextScene')return activate(destination?chapters.find(c=>c.id===destination):chapters[chapters.indexOf(ch)+1],()=>section('chapter'))
    activate(ch,()=>{
      if(action==='beat'){
        editBeat({kind:beat.kind,beat})
      }else if(action==='speaker'){
        close()
        api.choose(String(actor));api.focus()
        queueMicrotask(()=>inspect('cast-line','Diálogo e reação'))
      }else if(action==='time'){close();ui.open('timeline')}
      else if(action==='operations'){close();inspect('ops-panel','Interações')}
      else section(action)
    })
  }
  function overviewMap(){
    const ranks=new Map(),layers=[],links=[]
    for(const [i,ch] of chapters.entries()){
      const level=ranks.get(ch.id)??0
      ;(layers[level]??=[]).push(ch)
      const outgoing=ch.links??(chapters[i+1]?[{to:chapters[i+1].id,mode:ch.mode}]:[])
      for(const link of outgoing){
        ranks.set(link.to,Math.max(level+1,ranks.get(link.to)??0))
        const m=ch.mission
        const branch=m?.routes?(link.id===m.routes.first?1:2):0
        links.push({from:ch.id,to:link.to,branch,mode:link.mode})
      }
    }
    const height=Math.max(...layers.map(l=>l.length))*152+64,width=layers.length*246+24
    track.style.width=width+'px';track.style.height=height+'px'
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
    svg.innerHTML='<defs><marker id="route-tip" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0 0L6 3 0 6Z" fill="#c7dcdc" stroke="none"/></marker></defs>'
    track.append(svg)
    const points=new Map()
    for(const [i,rows] of layers.entries())for(const [j,ch] of rows.entries()){
      const node=document.createElement('button'),x=22+i*246,y=height/2-52+(j-(rows.length-1)/2)*152
      node.dataset.routeScene=ch.id
      node.style.left=x+'px';node.style.top=y+'px'
      if(ch.active)node.setAttribute('aria-current','step')
      const choice=ch.mission?.reply
      node.innerHTML='<small></small><b></b><span></span><span></span>'
      node.firstChild.textContent=ch.mode==='continuous'?'Ponte contínua':ch.mission?.routes?'Dois destinos':!links.some(l=>l.from===ch.id)?'Final':'Cena '+(chapters.indexOf(ch)+1)
      node.children[1].textContent=ch.title
      node.children[2].textContent=choice?'1 · '+choice.first:ch.mission?.title??'Definir missão'
      node.children[3].textContent=choice?'2 · '+choice.second:ch.mission?.reward??''
      node.title=ch.title+' · '+(ch.mission?.title??'Definir missão')
      node.onclick=()=>activate(ch,()=>section('quest'))
      points.set(ch.id,{x,y});track.append(node)
    }
    for(const l of links){
      const a=points.get(l.from),b=points.get(l.to)
      const x=a.x+184,y=a.y+(l.branch===1?36:l.branch===2?76:52),mid=(x+b.x)/2
      const path=document.createElementNS(svg.namespaceURI,'path')
      path.setAttribute('d','M'+x+' '+y+' C'+mid+' '+y+' '+mid+' '+(b.y+52)+' '+b.x+' '+(b.y+52))
      path.setAttribute('class',l.mode==='continuous'?'continuous':l.branch===2?'second':'live')
      path.setAttribute('marker-end','url(#route-tip)');svg.append(path)
    }
    track.style.zoom=String(Math.min(1.1,Math.max(.78,(scroller.clientWidth-8)/width)))
    route.onchange()
  }
  function draw(){
    chapters=api.command('outline')
    const current=chapters.find(c=>c.active)
    panel.querySelector('b').textContent=$('story-title').value
    panel.querySelector('small').textContent=current?.title??'Uma história começa na cena atual'
    $('map-append').disabled=!current||chapters.length===8
    $('map-details').disabled=!current
    $('map-play').disabled=!current||chapters.some(c=>!c.mission)
    const missing=chapters.filter(c=>c.mission?.echo&&!c.rewardSources.length)
    panel.querySelector('em').textContent=missing.length?missing.length+' condição(ões) sem origem':''
    $('map-play').disabled||=missing.length>0
    $('map-play').title=missing.length?'Corrija as condições sem origem antes de jogar':''
    track.replaceChildren();track.style.zoom='1'
    if(!current)overview=false
    $('map-overview').disabled=!current
    $('map-overview').textContent=overview?'Acontecimentos':'Rotas'
    $('map-overview').setAttribute('aria-pressed',String(overview))
    updateTest(current)
    if(overview)return overviewMap()
    if(!current){
      track.style.width=track.style.height='100%'
      track.innerHTML='<div id="map-start">'+icon('path')+'<h2>Comece por esta cena</h2><p>Dê um nome à história e ao primeiro capítulo no painel ao lado.</p><button>Nomear a história</button></div>'
      track.querySelector('button').onclick=()=>section('title')
      return
    }
    const {nodes,edges,references}=events(chapters)
    const right=Math.max(...nodes.map(n=>n.x))+190
    track.style.width=right+(references.length||nodes.some(n=>n.destination)?40:0)+'px'
    track.style.height=chapters.length*236+20+'px'
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
    svg.innerHTML='<defs><marker id="map-arrow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0 1L6 4 0 7Z" fill="#8fb5ba" stroke="none"/></marker></defs>'
    svg.setAttribute('aria-hidden','true')
    for(const [edgeIndex,[a,b]] of edges.entries()){
      const path=document.createElementNS(svg.namespaceURI,'path')
      path.setAttribute('marker-end','url(#map-arrow)')
      if(a.destination===b.ch.id){
        const rail=right+8+(edgeIndex%4)*5
        path.setAttribute('d','M'+(a.x+166)+' '+(a.y+32)+' H'+rail+' V'+(b.y+32)+' H'+(b.x+166))
        path.setAttribute('class','route-edge'+(a.ch.active?' live':''))
      }else{path.setAttribute('d',curve(a,b));path.setAttribute('class',a.ch.active?'live':'')}
      svg.append(path)
    }
    for(const [i,[a,b]] of references.entries()){
      const rail=right+6+i%4*8,path=document.createElementNS(svg.namespaceURI,'path')
      path.setAttribute('class','reward-reference')
      path.setAttribute('marker-end','url(#map-arrow)')
      path.setAttribute('d','M'+(a.x+166)+' '+(a.y+32)+' H'+rail+' V'+(b.y+32)+' H'+(b.x+166))
      svg.append(path)
    }
    track.append(svg)
    for(const n of nodes){
      const button=document.createElement('button')
      button.style.left=n.x+'px';button.style.top=n.y+'px'
      button.dataset.node=n.kind;button.dataset.scene=n.ch.id
      button.dataset.jump=n.action
      if(n.beat)button.dataset.beat=n.beat.id
      if(n.ch.active)button.setAttribute('aria-current','step')
      button.innerHTML='<small></small><span></span>'
      button.firstChild.textContent=n.title
      button.lastChild.textContent=n.text
      if(n.missing)button.dataset.missing='true'
      if(n.sources)button.dataset.rewardSources=String(n.sources.length)
      button.title=n.title+' · '+n.text+(n.sources?(n.missing?' · Sem origem anterior':' · Origem: '+n.sources.map(p=>p.title+' · '+p.label).join(' / ')):'')
      if(n.sources)button.setAttribute('aria-label',button.title)
      button.onclick=()=>jump(n)
      track.append(button)
    }
    const zoom=Math.max(.73,Math.min(1,(scroller.clientWidth-4)/parseFloat(track.style.width)))
    track.style.zoom=String(zoom)
    const row=chapters.indexOf(current)*236*zoom
    if(row<scroller.scrollTop||row+206>scroller.scrollTop+scroller.clientHeight)scroller.scrollTop=row
  }
  function open(){
    if(!api.state.canEdit||api.state.voxelWorld)return
    overview=false
    restoreRight=$('ws-right').hidden
    clear();ui.open('');storyMode(true)
    panel.hidden=false;toggle.setAttribute('aria-expanded','true')
    lab('canvas').inert=true
    draw()
    section(chapters.length?'quest':'title')
  }
  $('ws-context').addEventListener('click',e=>{
    if(!panel.hidden&&e.target.closest('button'))close(false)
  },true)
  for(const n of ['ws-list','ws-story','ws-layout'])$(n).addEventListener('click',()=>close(false),true)
  toggle.onclick=()=>panel.hidden?open():close()
  $('map-back').onclick=()=>close()
  $('map-details').onclick=()=>section('quest')
  $('map-append').onclick=()=>{
    const ch=chapters.some(c=>c.links!==undefined)?chapters.find(c=>c.active):chapters.at(-1)
    activate(ch,()=>section(ch.mission?'next':'quest'))
  }
  $('map-play').onclick=()=>{close();lab('play').click()}
  for(const id of ['story-pick','story-origin','story-landing','story-back','ws-inspector','ws-world','ws-hide-right','ws-content','ws-timeline','ws-max','ws-panels','lab-play'])
    $(id).addEventListener('click',()=>close(false),true)
  api.subscribe((a,b)=>{
    toggle.disabled=a.voxelWorld||!a.canEdit
    if(a.playing||a.posing||!a.active){close(false);pending=null}
    if(!panel.hidden&&a.revision!==b.revision){
      const prev=chapters.find(c=>c.active)?.id
      draw()
      if(prev!==chapters.find(c=>c.active)?.id){present('mission');$('ws-scroll').scrollTop=0}
      const task=pending;pending=null
      if(task&&chapters.some(c=>c.active&&c.id===task.id))task.fn()
    }
  })
  return {open,close,visible:()=>!panel.hidden}
}
