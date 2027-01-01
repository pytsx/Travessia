import {edition} from './edition.js'
import { architect } from './construction.js'
import { mountGameCursor } from '@travessia/engine/game-cursor'
import { browserShortcut } from '@travessia/engine'
import { sameVoxelSelection } from '@travessia/engine/voxel-world'
import { gameSpec } from '../game.js'
import { isTool,recipes,labels,ingredients } from './recipes.js'
import { riverWetAt,distance,names } from './land.js'
import { stage } from './farming.js'
import { createTreePinTargets } from './tool-contact.js'
import { hudIcon } from './hud-icons.js'
import {paintValleyMap,miniValleyMap,createMapWaterAuthority} from './local-map.js'
import {inventoryPreviews} from './inventory-previews.js'

const tools=[
  ['hand','Coletar'],['axe','Machado'],['pick','Picareta'],['hoe','Cavar'],['place','Depositar'],
  ['till','Canteiro'],['seed','Semear'],['flask','Regar'],['shed','Construir']
]
const $=id=>document.getElementById(id)
const percent=n=>Math.round(n*100)+'%'
const num=n=>String(n).padStart(2,'0')
const building=k=>k==='shed'||k==='fence'
const can=(bag,id)=>Object.entries(recipes[id].cost).every(([k,n])=>bag[k]>=n)
const fieldNames={...labels,tree:'Carvalho'}
const massLabel=n=>n.toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})+' kg'
export function controls(g,view,save,work=null,pickup=null,options={}) {
  const {world}=g,{data,player}=world
  const keys=new Set(),pins=new Map()
  const treePins=createTreePinTargets(world),previews=inventoryPreviews()
  const pointer=mountGameCursor({root:document.body,surface:$('world'),dragButtons:[2],
    theme:{fill:'#f8ecd4',outline:'#26362d',action:'#e5b86d',build:'#b3d39e',invalid:'#e88f78',drag:'#ccd8c9',size:28,pressScale:.88,pulseMs:190,clickEffect:'ring-burst'}})
  let tool='hand',ticket=null,mouse,aim,timeout,previous='',lastMap=-1,lastMini=-1,vesselUI=null
  const liquidMap=options.vessel?.network?options.vessel:null
  const drawMini=miniValleyMap($('miniChart')),mapWater=createMapWaterAuthority(world,{liquid:liquidMap})
  $('minimap').title=liquidMap?'Rio no nível médio; ponto azul: bacia com água residente. Previsão fora da área residente.':'Água no nível médio: terreno residente; previsão fora dele.'
  let brush='cell',turn=0
  const sculpting=()=>['hoe','pick','place'].includes(tool)
  const reasons={boundary:'Camada protegida',reach:'Fora de alcance',empty:'Espaço vazio',
    occupied:'Célula ocupada',cargo:'Falta matéria em transporte',unloaded:'Área distante',stale:'Selecione novamente'}
  const plan=p=>g.preview(p.hit,tool,ticket,brush,turn)
  function inspect(p){
    if(!p||!sculpting())return p
    return {...p,selection:plan(p)}
  }
  const message=text=>{
    clearTimeout(timeout)
    $('message').textContent=text
    timeout=setTimeout(()=>$('message').textContent='',2200)
  }
  const denied=text=>{pointer.reportResult('denied');return message(text)}
  const close=()=>{
    if(typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__)vesselUI?.cancel()
    work?.cancel();pickup?.cancel()
    const restore=!$('pack').hidden&&$('pack').contains(document.activeElement)
    $('pack').hidden=$('packBackdrop').hidden=$('map').hidden=true;$('helpMenu').open=false
    if(restore)$('inventory').focus({preventScroll:true})
    $('inventory').setAttribute('aria-expanded','false');$('mapBtn').setAttribute('aria-expanded','false');keys.clear()
  }
  function choose(id) {
    tool=id
    close()
    refresh()
  }
  function action(fn,confirm=true) {
    if(!work?.committing)work?.cancel()
    if(!pickup?.committing)pickup?.cancel()
    // The durable world transaction may fail after the action selected a new tool.
    // Keep the HUD selection paired with the committed inventory.
    const previousTool=tool
    let committed=false
    try {
      const note=world.atomic(fn,save)
      committed=true
      if(confirm)pointer.reportResult('accepted')
      if(note)message(note)
      refresh();return true
    } catch(e){if(!committed)tool=previousTool;denied(e.message);refresh();return false}
  }
  const builder=architect(g,view,action,close,denied)
  function panel(id) {
    const hidden=$(id).hidden
    close()
    $(id).hidden=!hidden
    if(id==='pack'&&hidden){$('packBackdrop').hidden=false;$('pack').querySelector('.close').focus({preventScroll:true})}
    if(id==='map')map()
    refresh()
  }
  function refresh() {
    if(typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__)vesselUI?.refresh()
    $('brush').hidden=!sculpting()||!$('pack').hidden||!$('map').hidden
    $('inventory').setAttribute('aria-expanded',String(!$('pack').hidden))
    $('mapBtn').setAttribute('aria-expanded',String(!$('map').hidden))
    for(const b of document.querySelectorAll('[data-brush]')){
      const active=b.dataset.brush===brush
      b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active))
    }
    const bag=data.bag,carried=world.pages.carried()
    if(!carried.some(v=>v.ticket===ticket))ticket=carried.at(-1)?.ticket
    if(tool==='place'&&!ticket)tool='hand'
    for(const [k,name] of tools) {
      const el=$(k)
      el.disabled=!!((isTool(k)&&!bag[k])||(k==='till'&&!bag.hoe)||(k==='place'&&!ticket))
      const active=tool===k||k==='shed'&&building(tool)
      el.classList.toggle('active',active)
      el.setAttribute('aria-pressed',String(active))
      el.lastElementChild.textContent=k==='flask'?name+' '+(data.flask??0):k==='seed'?name+' '+(bag.seed??0):
        k==='place'&&ticket?'Carga '+carried.length:k==='shed'&&tool==='fence'?'Cerca':name
    }
    function empty(id,text){
      const node=document.createElement('p')
      node.className='empty-state';node.textContent=text
      $(id).append(node)
    }
    $('stock').replaceChildren()
    const inventory=Object.entries(bag)
    $('stockSummary').textContent=inventory.length?inventory.length+' tipos de item':'Recolha recursos para começar'
    for(const [k,n] of inventory) {
      const selectable=isTool(k)&&n>0,s=document.createElement(selectable?'button':'div')
      s.className='stock-item';s.dataset.item=k
      s.innerHTML=previews.item(k)+'<span class="stock-name"></span><strong></strong>'
      s.querySelector('.stock-name').textContent=labels[k]
      s.lastElementChild.textContent=n
      s.title=labels[k]+' × '+n
      s.setAttribute('aria-label',s.title+(selectable?' · Equipar':''))
      if(selectable){s.type='button';s.setAttribute('aria-pressed',String(tool===k));s.onclick=()=>choose(k)}
      $('stock').append(s)
    }
    // Empty slots are presentation only, never a capacity restriction.
    for(let i=inventory.length;i<15;i++){const slot=document.createElement('div');slot.className='stock-empty';slot.setAttribute('aria-hidden','true');$('stock').append(slot)}
    $('cargo').replaceChildren()
    if(!carried.length)empty('cargo','Nenhum material retirado do terreno.')
    for(const q of carried) {
      const el=document.createElement('button')
      const active=q.ticket===ticket
      el.classList.toggle('active',active)
      el.setAttribute('aria-pressed',String(active))
      el.innerHTML=previews.material(q.material)+'<span></span>'
      el.lastElementChild.textContent=names[q.material]+' · '+massLabel(q.massKg)
      el.title=el.lastElementChild.textContent;el.setAttribute('aria-label',el.title)
      el.onclick=()=>{ticket=q.ticket;choose('place')}
      $('cargo').append(el)
    }
    for(const k of Object.keys(recipes)) {
      const r=recipes[k],b=$('craft-'+k)
      b.disabled=!!((isTool(k)&&bag[k])||!can(bag,k))
      const acquired=isTool(k)&&bag[k],description=acquired?'Adquirida':ingredients(r)
      const cost=b.lastElementChild
      if(acquired)cost.textContent=description
      else cost.innerHTML=Object.entries(r.cost).map(([id,n])=>'<span class="cost-chip'+((bag[id]??0)<n?' missing':'')+'" title="'+labels[id]+': '+(bag[id]??0)+' / '+n+'">'+previews.item(id)+'<span>'+n+'</span></span>').join('')
      b.title=r.label+' · '+description
      b.setAttribute('aria-label',r.label+(r.amount?' × '+r.amount:'')+' · '+description)
    }
    $('tip').innerHTML=!bag.axe&&!bag.hoe?'<b>Primeiros passos</b>Recolha galhos e pedras. Abra a mochila para fabricar ferramentas.':
      !data.beds.length?'<b>Terra fértil</b>Use Canteiro sobre terra livre. Recolha sementes douradas e selecione Semear.':
      !data.harvests?'<b>Do rio ao trigo</b>Encha o cantil na margem com R. Regue o trigo e clique na espiga madura.':
      !data.buildings.length&&!data.plan?.parts.length?'<b>Sua propriedade</b>Corte um carvalho com o machado. Faça tábuas e monte o galpão pela mochila.':
      '<b>Vale cultivado</b>Colheitas · '+(data.harvests??0)+'　 Peças · '+(data.buildings.length+(data.plan?.parts.length??0))
    if(!$('pack').hidden&&(!$('pack').contains(document.activeElement)||document.activeElement.disabled))$('pack').querySelector('.close').focus({preventScroll:true})
  }
  function closest() {
    return world.entities().filter(q=>distance(q,player)<=gameSpec.rules.reach &&
      (q.kind!=='tree'||tool==='axe')).sort((a,b)=>distance(player,a)-distance(player,b))[0]
  }
  function collect(q) {
    if(!q)return denied('Nenhum recurso ao alcance')
    if(pickup?.active||work?.active)return denied('Ação em andamento')
    if(q.kind!=='tree'&&pickup){
      try{pickup.start(g,q,tool,id=>action(()=>{const [k,n]=g.gather(id,tool);return '+ '+n+' '+labels[k].toLowerCase()}))}
      catch(error){return denied(error.message)}
      return
    }
    if(q.kind==='tree'&&work){
      if(tool!=='axe')return denied('Equipe o machado')
      if(work.active||pickup?.active)return denied('Ação em andamento')
      try{if(work.startTree(g,q,id=>action(()=>{const [k,n]=g.gather(id,tool);return '+ '+n+' '+labels[k].toLowerCase()})))return}
      catch(error){return denied(error.message)}
      return
    }
    view.turn(q)
    action(()=>{const [k,n]=g.gather(q.id,tool);return '+ '+n+' '+labels[k].toLowerCase()})
  }
  function tend(b) {
    view.turn(b)
    action(()=>{
      // Resolve the operation from the authoritative bed at this native tick.
      const {action:op,yield:n}=g.tend(b)
      return op==='harvest'?'Colheita · +'+n+' trigo · +2 sementes':op==='sow'?'Trigo semeado':'Terra irrigada'
    })
  }
  function refill(x,z) {
    action(()=>{
      g.refill(x,z)
      return 'Cantil cheio · 3 regas'
    })
  }
  const bedAt=p=>world.data.beds.find(b=>distance(p,b)<.74)
  function use(p) {
    if(!p)return
    if(work?.active||pickup?.active)return denied('Ação em andamento')
    if(sculpting()){
      if(!p.selection?.allowed)return denied(reasons[p.selection?.reason]??p.selection?.reason??'Selecione o terreno')
      if(work?.supports(tool,p.selection)){
        if(work.active||pickup?.active)return denied('Ação em andamento')
        try{
          const current=plan(p)
          if(work.start(g,p.selection,current,()=>plan(p),(shown,live)=>action(()=>{
            const lots=g.sculpt(shown,live)
            return 'Retirada · '+lots.length+' cél. · '+massLabel(lots.reduce((a,b)=>a+b.massKg,0))
          })))return
        }catch(error){return denied(error.message)}
      }
      view.turn(p)
      return action(()=>{
        const lots=g.sculpt(p.selection,plan(p))
        return (tool==='place'?'Depósito':'Retirada')+' · '+lots.length+' cél. · '+
          lots.reduce((a,b)=>a+b.massKg,0).toFixed(1)+' kg'
      })
    }
    const b=bedAt(p)
    if(b)return tend(b)
    const q=world.entities().find(q=>distance(p,q)<.5)
    if(q&&(tool==='hand'||tool==='axe'))return collect(q)
    if(tool==='flask'&&riverWetAt(world.land,p.x,p.z,p.y,g.weather().state))return refill(p.x,p.z)
    view.turn(p)
    action(()=>{
      const {x,z}=p
      if(tool==='hand')return 'Clique no nome de um recurso ou use E'
      if(tool==='till'){g.till(x,z);return 'Canteiro preparado'}
      if(building(tool)){g.build(tool,x,z);tool='hand';return 'Construção concluída'}
      if(tool==='seed'||tool==='flask')return 'Escolha um canteiro'
      return 'Escolha a ferramenta'
    },tool==='till'||building(tool))
  }
  const mapMarkers=()=>data.buildings.concat(data.beds,g.pieces().filter(p=>p.kind==='floor'))
  function map() {
    const {land}=world,sky=g.weather(),ctx=$('chart').getContext('2d')
    paintValleyMap(ctx,{land,sky,player,markers:mapMarkers(),authority:mapWater})
    $('coords').textContent='Leste '+player.x.toFixed(1)+' m　 Sul '+player.z.toFixed(1)+' m　 •　 60 × 40 m · '+(liquidMap?'Rio: nível médio; ponto azul: bacia com água residente; previsão fora da área residente':'Água: nível médio; previsão fora da área residente')
    const w=sky.state
    const readings=[['Chuva',w.rain],['Umidade',w.humidity],['Índice térmico',w.temperature],['Nuvens',w.cloud]]
    $('readings').replaceChildren(...readings.map(([name,value])=>{
      const cell=document.createElement('div');cell.className='weather-reading'
      cell.innerHTML='<span></span><b></b>';cell.firstElementChild.textContent=name;cell.lastElementChild.textContent=percent(value)
      return cell
    }))
  }
  function tick() {
    const w=g.weather().state,h=Math.floor(w.hour)
    const time='Dia '+(1+Math.floor(data.tick/60/gameSpec.world.daySeconds+gameSpec.world.hour/24))+
      '  ·  '+num(h)+':'+num(Math.floor((w.hour-h)*60))
    if(time!==previous) {
      $('time').textContent=previous=time
    }
    const symbol=w.storm>.35?'ϟ':w.rain>.05?'☂':w.altitude<=0?'☽':w.cloud>.26?'☁':'☀'
    const forecast=(w.storm>.35?'Tempestade':w.rain>.05?'Chuva':w.cloud>.26?'Nublado':w.altitude<=0?'Noite limpa':'Céu limpo')+' · '+percent(w.humidity)+' UR'
    if($('sky').textContent!==symbol)$('sky').textContent=symbol
    if($('forecast').textContent!==forecast)$('forecast').textContent=forecast
    if(!$('map').hidden && lastMap!==Math.floor(data.tick/30)) {lastMap=Math.floor(data.tick/30);map()}
    const miniVisible=$('pack').hidden&&$('map').hidden&&!builder.current
    $('minimap').hidden=!miniVisible
    if(!miniVisible)lastMini=-1
    else if(lastMini!==Math.floor(data.tick/30)){
      lastMini=Math.floor(data.tick/30)
      drawMini({land:world.land,sky:g.weather(),player,markers:mapMarkers(),authority:mapWater})
    }
    if(builder.current){
      const shown=builder.current.shown // Already consumed by view.render this frame.
      treePins.clear();aim=null;builder.tick()
      pointer.setSurfaceState(shown?(shown.reason?'invalid':'build'):'default')
      return
    }
    const seen=new Set()
    function pin(id,p,text,y,fn) {
      seen.add(id)
      let b=pins.get(id)
      if(!b){
        b=document.createElement('button')
        b.dataset.id=id
        $('pins').append(b)
        pins.set(id,b)
      }
      if(b.textContent!==text)b.textContent=text
      b.onclick=fn
      const screen=view.project(p,y)
      b.style.left=Math.round(screen.x)+'px'
      b.style.top=Math.round(screen.y)+'px'
    }
    const axeSolids=tool==='axe'?world.obstacles:null,activeTree=work?.active?work.record:null
    if(tool!=='axe')treePins.clear()
    for(const q of world.entities())if(distance(q,player)<=gameSpec.rules.reach &&
      (tool==='hand'&&q.kind!=='tree'||tool==='axe'&&q.kind==='tree'))
      {
        // Tree control denotes the actual chosen lateral surface. Hover is
        // feedback only; every native sweep can still miss or be blocked.
        const at=q.kind==='tree'?treePins.target(q,axeSolids,activeTree):null
        const near=q.kind==='tree'&&(at?Math.hypot(at.x-player.x,at.z-player.z)>.62:distance(q,player)>.80)
        pin(q.id,at??q,near?'Aproxime-se do carvalho':fieldNames[q.kind],at?0:q.kind==='tree'?1.29:.5,()=>collect(q))
      }
    for(const b of g.residentBeds())if(distance(b,player)<4.4)
      pin('bed'+data.beds.indexOf(b),b,b.growth===1?'Colher trigo':
        stage(b)+(b.planted?' '+percent(b.growth)+' · água '+percent(g.bedMoisture?.(b)??b.moisture):' · semear'),
        .42+b.growth*.65,()=>typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__&&vesselUI?.handlesBed?vesselUI.irrigateBed(b):tend(b))
    treePins.prune(seen)
    for(const [id,b] of pins)if(!seen.has(id)){b.remove();pins.delete(id)}
    const shownAim=aim // Already consumed by view.render this frame.
    if(typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__)vesselUI?.present(shownAim)
    aim=mouse&&inspect(view.pick(mouse.x,mouse.y))
    const item=aim&&tool!=='hand'&&world.editable(aim.x,aim.z)?world.top(aim.x,aim.z):null
    const s=view.presentedSelection
    $('context').classList.toggle('beside',!!s&&mouse?.y>innerHeight-235&&Math.abs(mouse.x-innerWidth/2)<155)
    const context=(typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__?vesselUI?.context:null)??(s?(s.allowed?(s.operation==='dig'?'Escavar':'Depositar')+' · '+names[s.cells[0].material]+
      ' · '+s.cells.length+(s.cells.length===1?' célula':' células')+' · '+massLabel(s.cells.reduce((n,c)=>n+c.massKg,0)):reasons[s.reason]??s.reason):
      aim&&distance(aim,player)>gameSpec.rules.reach?'Fora de alcance':
      aim&&riverWetAt(world.land,aim.x,aim.z,aim.y,g.weather().state)?'Rio · R para encher o cantil':
      aim&&bedAt(aim)?'Clique no canteiro para cuidar do trigo':
      tool==='hand'?'Mãos livres · E para recolher':tool==='place'?'Clique para depositar a célula':
      (item?names[item.material]+' · ':'')+(recipes[tool]?.label??tools.find(([k])=>k===tool)[1]))
    $('context').dataset.state=s?(s.allowed?'valid':'invalid'):''
    // Presentation only: the same published selection and context used by
    // the game. No extra raycast or second permission to commit a tool.
    pointer.setSurfaceState(s?(s.allowed?'action':'invalid'):
      shownAim&&distance(shownAim,player)>gameSpec.rules.reach?'invalid':
      shownAim&&bedAt(shownAim)?'action':'default')
    if($('context').textContent!==context)$('context').textContent=context
  }
  for(const [i,[k,name]] of tools.entries()){
    const b=document.createElement('button')
    b.id=k
    b.innerHTML='<sup aria-hidden="true">'+(i+1)+'</sup>'+hudIcon(k)+'<span>'+name+'</span>'
    b.setAttribute('aria-label',name+' ('+(i+1)+')')
    b.title=name+' · '+(i+1)
    b.onclick=()=>k==='shed'?panel('pack'):choose(k)
    $('tools').append(b)
  }
  for(const [k,r] of Object.entries(recipes)) {
    const b=document.createElement('button')
    b.id='craft-'+k
    b.innerHTML='<span class="recipe-icon">'+previews.item(k)+'</span><span class="recipe-name">'+r.label+(r.amount?' × '+r.amount:'')+'</span><small class="recipe-cost"></small>'
    b.onclick=()=>building(k)?choose(k):action(()=>{g.craft(k);if(isTool(k))tool=k;return r.label+(r.amount?' disponíveis':' disponível')})
    $('craft').append(b)
  }
  $('location').textContent='Vale '+data.seed
  $('inventory').onclick=()=>panel('pack')
  $('mapBtn').onclick=()=>panel('map')
  $('minimap').onclick=()=>panel('map')
  $('save').onclick=()=>action(()=> 'Propriedade salva',false)
  $('seed').title='Semear em um canteiro vazio · 7'
  $('inventory').setAttribute('aria-controls','pack')
  $('mapBtn').setAttribute('aria-controls','map')
  $('architect').setAttribute('aria-controls','workshop')
  // Construction finish editor owns its own close button.
  document.querySelectorAll('#pack .close,#map .close').forEach(q=>q.onclick=close)
  $('packBackdrop').onclick=close
  $('genesisChoice').hidden=!!edition
  $('genesisMode').checked=!!world.land.history
  document.querySelector('form').onsubmit=e=>{
    e.preventDefault()
    save()
    const url=new URL(location.href)
    url.searchParams.set('seed',$('newSeed').value)
    if($('genesisMode').checked){
      url.searchParams.set('genesis','1')
      url.searchParams.delete('climatology')
      url.searchParams.delete('import')
    }else url.searchParams.delete('genesis')
    location.assign(url)
  }
  $('world').onpointermove=e=>{mouse={x:e.clientX,y:e.clientY}}
  $('world').onpointerleave=()=>mouse=null
  for(const b of document.querySelectorAll('[data-brush]'))b.onclick=()=>{work?.cancel();brush=b.dataset.brush;refresh()}
  $('turnBrush').onclick=()=>{work?.cancel();turn=(turn+1)%4}
  $('world').onclick=e=>{
    if(builder.current)return
    const p=inspect(view.pick(e.clientX,e.clientY))
    if(typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__&&vesselUI?.active){if(work?.active||pickup?.active)return denied('Ação em andamento');return vesselUI.use(p)}
    const shown=view.presentedSelection
    if(sculpting()||shown){
      if(!sameVoxelSelection(shown,p?.selection)){
        mouse={x:e.clientX,y:e.clientY}
        aim=p
        return denied('A seleção mudou. Confira o cubo e confirme novamente.')
      }
      p.selection=shown
    }
    use(p)
  }
  addEventListener('blur',()=>{keys.clear();work?.cancel();pickup?.cancel()})
  addEventListener('keyup',e=>keys.delete(e.code))
  addEventListener('keydown',e=>{
    // Only the construction editor owns its explicit history commands.
    // Browser modifier chords must not reach the earlier B shortcut,
    // build camera, rotation or held gameplay keys.
    if(browserShortcut(e)){
      if(builder.current&&!e.repeat&&!e.altKey&&(e.ctrlKey||e.metaKey)&&['KeyZ','KeyY'].includes(e.code)){
        e.preventDefault()
        $(e.code==='KeyZ'&&!e.shiftKey?'undo':'redo').click()
      }
      return
    }
    if(e.code==='Escape'){if(builder.current)builder.toggle();else close();return}
    if(e.target.closest?.('#helpMenu')&&['Space','Enter'].includes(e.code))return
    if(e.target.tagName!=='INPUT'&&!e.repeat&&e.code==='KeyB'){builder.toggle();return}
    if(builder.current){
      if(!e.repeat&&e.code==='KeyR')$('rotate').click()
      else keys.add(e.code)
      return
    }
    if(!$('pack').hidden){
      if(!e.repeat&&['KeyI','KeyC','KeyM'].includes(e.code)){panel(e.code==='KeyM'?'map':'pack');return}
      // Modal keyboard focus cannot leak movement or tool actions into the
      // world. Native button activation by Enter/Space remains available.
      if(e.code==='Tab'){
        const focusable=[...$('pack').querySelectorAll('button:not(:disabled)')]
        const first=focusable[0],last=focusable.at(-1),active=document.activeElement
        if(!focusable.includes(active)||e.shiftKey&&active===first||!e.shiftKey&&active===last){
          e.preventDefault();(e.shiftKey?last:first)?.focus()
        }
      }
      return
    }
    if(e.target.tagName==='INPUT'||e.ctrlKey||e.metaKey||e.altKey)return
    if(!e.repeat&&e.code==='KeyV')view.shoulder()
    if(e.code==='Space')e.preventDefault()
    if(e.repeat)return
    keys.add(e.code)
    if(/^Digit[1-9]$/.test(e.code))$(tools[Number(e.key)-1][0]).click()
    if(e.code==='KeyE')collect(closest())
    if(e.code==='KeyR')refill()
    if(e.code==='KeyI'||e.code==='KeyC')panel('pack')
    if(e.code==='KeyM')panel('map')
  })
  if(typeof __WATER_PREVIEW__!=='undefined'&&__WATER_PREVIEW__&&options.mountVesselUI)vesselUI=options.mountVesselUI({pilot:options.vessel,world,selectHand:()=>choose('hand'),action,denied,turn:p=>view.turn(p)})
  refresh()
  // Prepare the first compact raster while the game's loading cover exists.
  drawMini({land:world.land,sky:g.weather(),player,markers:mapMarkers(),authority:mapWater})
  lastMini=Math.floor(data.tick/30)
  return {tick,keys,message,disposeCursor:pointer.dispose,...(__TEST__&& typeof __WATER_NETWORK__!=='undefined'&&__WATER_NETWORK__?{waterPresented:()=>vesselUI?.presented?.()??null}:{}),get editor(){return builder.current},get tool(){return tool},get aim(){return aim}}
}
