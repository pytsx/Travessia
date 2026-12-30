import { architect } from './construction.js'
import { gameSpec } from '../game.js'
import { isTool,recipes,labels,ingredients } from './recipes.js'
import { water,riverLevel,distance,names } from './land.js'
import { stage } from './farming.js'

const tools=[
  ['hand','Coletar','M7 21L4 12Q5 10 7 12L9 15V5Q11 3 12 5V12V3Q15 1 15 4V12V5Q18 3 18 6V13V9Q21 7 21 10V16L18 22Z'],
  ['axe','Machado','M4 21L17 3L19 5L7 22ZM10 6L16 3L22 10Q20 14 15 14Z'],
  ['pick','Picareta','M4 21L16 6L18 8L7 22ZM4 5Q15 0 22 16L16 10L11 6Z'],
  ['hoe','Cavar','M5 18L18 3L20 5L7 20ZM3 12L11 19Q9 23 2 22Z'],
  ['place','Depositar','M3 8L12 3L21 8V17L12 22L3 17ZM3 8L12 13L21 8M12 13V22'],
  ['till','Canteiro','M3 15L16 10L22 16L9 22ZM6 14L12 21M10 13L16 19M14 11L20 17M4 9L15 4'],
  ['seed','Semear','M12 21V10Q12 3 22 3Q22 12 12 12M12 15Q3 16 2 7Q12 7 12 15M6 21H18'],
  ['flask','Regar','M12 2Q2 14 6 19Q12 25 18 19Q22 14 12 2ZM9 14Q8 17 11 18'],
  ['shed','Construir','M2 12L12 3L22 12ZM5 12V21H19V12M10 21V15H14V21']
]
const $=id=>document.getElementById(id)
const percent=n=>Math.round(n*100)+'%'
const num=n=>String(n).padStart(2,'0')
const building=k=>k==='shed'||k==='fence'
const can=(bag,id)=>Object.entries(recipes[id].cost).every(([k,n])=>bag[k]>=n)
const fieldNames={...labels,tree:'Carvalho'}
function icon(path) {
  return '<svg viewBox="0 0 24 24" stroke="#284636" stroke-width="1.55" stroke-linejoin="round" stroke-linecap="round" fill="#d4ac67"><path d="'+path+'"/></svg>'
}
export function controls(g,view,save) {
  const {world}=g,{data,player}=world
  const keys=new Set(),pins=new Map()
  let tool='hand',ticket=null,mouse,aim,timeout,previous='',lastMap=-1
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
  const close=()=>{$('pack').hidden=$('map').hidden=true;keys.clear()}
  function choose(id) {
    tool=id
    close()
    refresh()
  }
  function action(fn) {
    try {
      const note=world.atomic(fn,save)
      if(note)message(note)
    } catch(e){message(e.message)}
    refresh()
  }
  const builder=architect(g,view,action,close,message)
  function panel(id) {
    const hidden=$(id).hidden
    close()
    $(id).hidden=!hidden
    if(id==='map')map()
    refresh()
  }
  function refresh() {
    $('brush').hidden=!sculpting()||!$('pack').hidden||!$('map').hidden
    for(const b of document.querySelectorAll('[data-brush]'))b.classList.toggle('active',b.dataset.brush===brush)
    const bag=data.bag,carried=world.pages.carried()
    if(!carried.some(v=>v.ticket===ticket))ticket=carried.at(-1)?.ticket
    if(tool==='place'&&!ticket)tool='hand'
    for(const [k,name] of tools) {
      const el=$(k)
      el.disabled=!!((isTool(k)&&!bag[k])||(k==='till'&&!bag.hoe)||(k==='place'&&!ticket))
      el.classList.toggle('active',tool===k||k==='shed'&&building(tool))
      el.lastElementChild.textContent=k==='flask'?name+' '+(data.flask??0):k==='seed'?name+' '+(bag.seed??0):
        k==='place'&&ticket?'Carga '+carried.length:k==='shed'&&tool==='fence'?'Cerca':name
    }
    $('stock').replaceChildren()
    if(!Object.keys(bag).length)$('stock').textContent='Vazia. Recolha galhos e pedras para fabricar sua primeira ferramenta.'
    for(const [k,n] of Object.entries(bag)) {
      const s=document.createElement('span')
      s.textContent=labels[k]+' × '+n
      $('stock').append(s)
    }
    $('cargo').replaceChildren()
    if(!ticket)$('cargo').textContent='Nenhuma célula retirada.'
    for(const q of carried) {
      const el=document.createElement('button')
      el.textContent=names[q.material]+' · '+q.massKg.toFixed(1)+' kg'
      el.onclick=()=>{ticket=q.ticket;choose('place')}
      $('cargo').append(el)
    }
    for(const k of Object.keys(recipes)) {
      const r=recipes[k],b=$('craft-'+k)
      b.disabled=!!((isTool(k)&&bag[k])||!can(bag,k))
      b.lastElementChild.textContent=isTool(k)&&bag[k]?'Pronto':
        ingredients(r)
    }
    $('tip').innerHTML=!bag.axe&&!bag.hoe?'<b>Primeiros passos</b>Recolha galhos e pedras. Abra a mochila para fabricar ferramentas.':
      !data.beds.length?'<b>Terra fértil</b>Use Canteiro sobre terra livre. Recolha sementes douradas e selecione Semear.':
      !data.harvests?'<b>Do rio ao trigo</b>Encha o cantil na margem com R. Regue o trigo e clique na espiga madura.':
      !data.buildings.length&&!data.plan?.parts.length?'<b>Sua propriedade</b>Corte um carvalho com o machado. Faça tábuas e monte o galpão pela mochila.':
      '<b>Vale cultivado</b>Colheitas · '+(data.harvests??0)+'　 Peças · '+(data.buildings.length+(data.plan?.parts.length??0))
  }
  function closest() {
    return world.entities().filter(q=>distance(q,player)<=gameSpec.rules.reach &&
      (q.kind!=='tree'||tool==='axe')).sort((a,b)=>distance(player,a)-distance(player,b))[0]
  }
  function collect(q) {
    if(!q)return message('Nenhum recurso ao alcance')
    view.turn(q)
    action(()=>{const [k,n]=g.gather(q.id,tool);return '+ '+n+' '+labels[k].toLowerCase()})
  }
  function tend(b) {
    view.turn(b)
    action(()=>{
      const op=b.growth===1?'harvest':!b.planted?'sow':'water'
      const n=g.tend(b,op)
      return op==='harvest'?'Colheita · +'+n+' trigo · +2 sementes':op==='sow'?'Trigo semeado':'Terra irrigada'
    })
  }
  function refill() {
    action(()=>{
      const z=player.z,x=world.land.river(z)
      const p=Array.from({length:13},(_,i)=>x-2.4+i*.4).map(x=>world.surface(x,z)).filter(q=>q&&q.y<riverLevel(q.x,q.z,g.weather().state))
        .sort((a,b)=>distance(a,player)-distance(b,player))[0]
      if(!p)throw Error('Aproxime-se da margem do rio')
      g.refill(p.x,p.z)
      return 'Cantil cheio · 3 regas'
    })
  }
  const bedAt=p=>world.data.beds.find(b=>distance(p,b)<.74)
  function use(p) {
    if(!p)return
    if(sculpting()){
      if(!p.selection?.allowed)return message(reasons[p.selection?.reason]??p.selection?.reason??'Selecione o terreno')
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
    if(tool==='flask'&&p.y<water)return refill()
    view.turn(p)
    action(()=>{
      const {x,z}=p
      if(tool==='hand')return 'Clique no nome de um recurso ou use E'
      if(tool==='till'){g.till(x,z);return 'Canteiro preparado'}
      if(building(tool)){g.build(tool,x,z);tool='hand';return 'Construção concluída'}
      if(tool==='seed'||tool==='flask')return 'Escolha um canteiro'
      return 'Escolha a ferramenta'
    })
  }
  function map() {
    const {land}=world,sky=g.weather(),ctx=$('chart').getContext('2d')
    for(let i=0;i<120;i++)for(let j=0;j<80;j++){
      const x=player.x+(i-60)*.5,z=player.z+(j-40)*.5
      ctx.fillStyle=land.heightAt(x,z)<water?'#368d99':['#e4c693','#95ad69','#737965'][land.materialAt(x,z)]
      ctx.fillRect(i*4,j*4,4,4)
    }
    for(let i=-2;i<=2;i++)for(let j=-1;j<=1;j++) {
      const w=sky.source.sampleAt(player.x+i*10,player.z+j*10)
      if(w.rain>.02) {
        ctx.fillStyle='#f5f6e9'
        ctx.font='bold 14px Inter'
        ctx.fillText('☁ '+percent(w.rain),218+80*i,140+80*j)
      }
    }
    for(const b of data.buildings.concat(data.beds,g.pieces().filter(p=>p.kind==='floor'))) {
      ctx.fillStyle=b.kind?'#5b381b':'#fbe277'
      ctx.fillRect(235+8*(b.x-player.x),155+8*(b.z-player.z),10,10)
    }
    ctx.beginPath();ctx.arc(240,160,6,0,7);ctx.fillStyle='#cd402f';ctx.fill()
    ctx.strokeStyle='white';ctx.lineWidth=2;ctx.stroke()
    $('coords').textContent='Leste '+player.x.toFixed(1)+' m　 Sul '+player.z.toFixed(1)+' m　 •　 60 × 40 m'
    const w=sky.state
    $('readings').textContent='Chuva '+percent(w.rain)+' · Umidade do ar '+percent(w.humidity)+
      ' · Índice térmico '+percent(w.temperature)+' · Nuvens '+percent(w.cloud)
  }
  function tick() {
    const w=g.weather().state,h=Math.floor(w.hour)
    const time='Dia '+(1+Math.floor(data.tick/60/gameSpec.world.daySeconds+gameSpec.world.hour/24))+
      '  ·  '+num(h)+':'+num(Math.floor((w.hour-h)*60))
    if(time!==previous) {
      $('time').textContent=previous=time
      $('sky').textContent=w.rain>.05?'☂':w.day<.35?'☽':w.cloud>.26?'☁':'☀'
      $('forecast').textContent=(w.rain>.05?'Chuva':w.cloud>.26?'Nublado':'Céu limpo')+' · '+percent(w.humidity)+' UR'
    }
    if(!$('map').hidden && lastMap!==Math.floor(data.tick/30)) {lastMap=Math.floor(data.tick/30);map()}
    if(builder.current){aim=null;builder.tick();return}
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
    for(const q of world.entities())if(distance(q,player)<=gameSpec.rules.reach &&
      (tool==='hand'&&q.kind!=='tree'||tool==='axe'&&q.kind==='tree'))
      pin(q.id,q,fieldNames[q.kind],q.kind==='tree'?1.25:.5,()=>collect(q))
    for(const b of g.residentBeds())if(distance(b,player)<4.4)
      pin('bed'+data.beds.indexOf(b),b,b.growth===1?'Colher trigo':
        stage(b)+(b.planted?' '+percent(b.growth)+' · água '+percent(b.moisture):' · semear'),
        .42+b.growth*.65,()=>tend(b))
    for(const [id,b] of pins)if(!seen.has(id)){b.remove();pins.delete(id)}
    aim=mouse&&inspect(view.pick(mouse.x,mouse.y))
    const item=aim&&tool!=='hand'&&world.editable(aim.x,aim.z)?world.top(aim.x,aim.z):null
    const s=aim?.selection
    const context=s?(s.allowed?(s.operation==='dig'?'Escavar':'Depositar')+' · '+names[s.cells[0].material]+
      ' · '+s.cells.length+' cél. · '+s.cells[0].center.join(', '):reasons[s.reason]??s.reason):
      aim&&distance(aim,player)>gameSpec.rules.reach?'Fora de alcance':
      aim&&aim.y<water&&Math.abs(aim.x-world.land.river(aim.z))<3.5?'Rio · R para encher o cantil':
      aim&&bedAt(aim)?'Clique no canteiro para cuidar do trigo':
      tool==='hand'?'Mãos livres · E para recolher':tool==='place'?'Clique para depositar a célula':
      (item?names[item.material]+' · ':'')+(recipes[tool]?.label??tools.find(([k])=>k===tool)[1])
    if($('context').textContent!==context)$('context').textContent=context
  }
  for(const [i,[k,name,d]] of tools.entries()){
    const b=document.createElement('button')
    b.id=k
    b.innerHTML='<sup>'+(i+1)+'</sup>'+icon(d)+'<span>'+name+'</span>'
    b.onclick=()=>k==='shed'?panel('pack'):choose(k)
    $('tools').append(b)
  }
  for(const [k,r] of Object.entries(recipes)) {
    const b=document.createElement('button')
    b.id='craft-'+k
    b.innerHTML='<span>'+r.label+(r.amount?' × '+r.amount:'')+'</span><small></small>'
    b.onclick=()=>building(k)?choose(k):action(()=>{g.craft(k);if(isTool(k))tool=k;return r.label+(r.amount?' disponíveis':' disponível')})
    $('craft').append(b)
  }
  $('location').textContent='Vale '+data.seed
  $('inventory').onclick=()=>panel('pack')
  $('mapBtn').onclick=()=>panel('map')
  $('save').onclick=()=>action(()=> 'Propriedade salva')
  $('seed').title='Clique em um canteiro vazio'
  document.querySelectorAll('.close').forEach(q=>q.onclick=close)
  document.querySelector('form').onsubmit=e=>{
    e.preventDefault()
    save()
    const url=new URL(location.href)
    url.searchParams.set('seed',$('newSeed').value)
    location.assign(url)
  }
  $('world').onpointermove=e=>{mouse={x:e.clientX,y:e.clientY}}
  $('world').onpointerleave=()=>mouse=null
  for(const b of document.querySelectorAll('[data-brush]'))b.onclick=()=>{brush=b.dataset.brush;refresh()}
  $('turnBrush').onclick=()=>{turn=(turn+1)%4}
  $('world').onclick=e=>{
    if(builder.current)return
    const p=inspect(view.pick(e.clientX,e.clientY))
    if(aim?.selection&&p?.selection){
      const ids=s=>s.cells.map(c=>c.center.join()).join('|')
      if(ids(p.selection)!==ids(aim.selection)||p.selection.revision!==aim.selection.revision)
        return message('A seleção mudou. Confirme novamente.')
      p.selection=aim.selection
    }
    use(p)
  }
  addEventListener('blur',()=>keys.clear())
  addEventListener('keyup',e=>keys.delete(e.code))
  addEventListener('keydown',e=>{
    if(e.code==='Escape'){if(builder.current)builder.toggle();else close();return}
    if(e.target.tagName!=='INPUT'&&!e.repeat&&e.code==='KeyB'){builder.toggle();return}
    if(builder.current){
      if(!e.repeat&&(e.ctrlKey||e.metaKey)&&['KeyZ','KeyY'].includes(e.code)){
        e.preventDefault()
        $(e.code==='KeyZ'&&!e.shiftKey?'undo':'redo').click()
      }else if(!e.repeat&&e.code==='KeyR')$('rotate').click()
      else keys.add(e.code)
      return
    }
    if(!e.repeat&&e.code==='KeyV')view.shoulder()
    if(e.target.tagName==='INPUT'||e.ctrlKey||e.metaKey||e.altKey)return
    if(e.code==='Space')e.preventDefault()
    if(e.repeat)return
    keys.add(e.code)
    if(/^Digit[1-9]$/.test(e.code))$(tools[Number(e.key)-1][0]).click()
    if(e.code==='KeyE')collect(closest())
    if(e.code==='KeyR')refill()
    if(e.code==='KeyI'||e.code==='KeyC')panel('pack')
    if(e.code==='KeyM')panel('map')
  })
  refresh()
  return {tick,keys,message,get editor(){return builder.current},get tool(){return tool},get aim(){return aim}}
}
