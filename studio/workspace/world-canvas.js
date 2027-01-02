import {$,lab} from './adapter.js'
import {icon} from './icons.js'
import {revealControl} from './context.js'

// All writes go through the authoritative native authoring field and its
// original change handler. The canvas is a presentation, not a second document.
export function hourLabel(hour){
  const minute=Math.round(Number(hour)*60)
  return String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0')
}
export function sunPosition(hour){
  const angle=(Number(hour)-6)*Math.PI/12
  return [50-43*Math.cos(angle),48-34*Math.sin(angle)]
}
export async function changeWorldField(field,value){
  if(!field||field.matches(':disabled')||typeof field.onchange!=='function')return false
  const checkbox=field.type==='checkbox',select=field.tagName==='SELECT'
  if(select&&![...field.options].some(o=>o.value===String(value)&&!o.disabled))return false
  if(checkbox){if(field.checked===value)return false;field.checked=value}
  else{
    if(field.value===String(value))return false
    const old=field.value;field.value=String(value)
    if(!field.validity.valid){field.value=old;return false}
  }
  await field.onchange(new Event('change'))
  return true
}
// A one-shot visual tool borrows only its own primary canvas press. The
// native viewport still owns ordinary selection, orbit, drag and painting.
const isLightMove=kind=>typeof kind==='string'&&/^move:[A-Za-z0-9_-]{1,64}$/.test(kind)
export function worldLightPlacement({root,canvas,events,owner,hit,place,onState,message}){
 let armed=null,press=null,suppress=null
 const consume=e=>{e.preventDefault();e.stopImmediatePropagation()}
 const sameOwner=()=>{if(!armed)return false;const now=owner(armed.kind);return !!(now&&now.revision===armed.revision&&now.selected===armed.selected&&now.port===armed.port)}
 const cancel=(reason='')=>{
  if(!armed)return
  armed=null
  if(press)press.cancelled=true
  onState(null)
  if(reason)message(reason)
 }
 const arm=kind=>{
  if(press||!['point','spot'].includes(kind)&&!isLightMove(kind))return false
  const initial=owner(kind);if(!initial)return false
  armed={...initial,kind};onState(kind);message(isLightMove(kind)?'Clique no destino livre · Esc cancela.':'Clique no terreno livre · Esc cancela.');return true
 }
 const check=()=>{if(armed&&!sameOwner())cancel('A cena mudou. Escolha a luz novamente.')}
 const inside=e=>{const r=canvas.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<r.right&&e.clientY>=r.top&&e.clientY<r.bottom}
 const ground=e=>{
  if(!inside(e))return null
  const h=hit(e.clientX,e.clientY)
  return h&&!h.id&&!h.handle&&Number.isFinite(h.at?.x)&&Number.isFinite(h.at?.z)?{x:h.at.x,z:h.at.z}:null
 }
 const down=e=>{
  // A new legitimate press must not inherit a prior click suppression.
  if(press){if(press.id===e.pointerId)consume(e);cancel('Posicionamento cancelado.');return}
  suppress=null
  if(!armed)return
  if(e.target!==canvas||e.button!==0||!e.isPrimary||e.shiftKey||e.ctrlKey||e.metaKey||e.altKey){cancel('Posicionamento cancelado.');return}
  if(!sameOwner()){cancel('A cena mudou. Escolha a luz novamente.');return}
  consume(e)
  const at=ground(e)
  press={id:e.pointerId,x:e.clientX,y:e.clientY,at,cancelled:false}
  // Capture at the root's capture phase, ahead of viewport handlers.
  canvas.focus({preventScroll:true})
  try{canvas.setPointerCapture(e.pointerId)}
  catch{press=null;suppress=e.pointerId;cancel('Posicionamento cancelado.')}
 }
 const move=e=>{
  if(!press||press.id!==e.pointerId)return
  consume(e)
  if(Math.hypot(e.clientX-press.x,e.clientY-press.y)>=5||!sameOwner())cancel('Posicionamento cancelado. Clique, sem arrastar.')
 }
 const release=e=>{
  if(!press||press.id!==e.pointerId)return
  consume(e)
  const contact=press,ticket=armed,valid=sameOwner()&&!contact.cancelled&&e.button===0&&
    !e.shiftKey&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&Math.hypot(e.clientX-contact.x,e.clientY-contact.y)<5
  press=null;suppress=e.pointerId
  if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId)
  if(!valid){cancel('Posicionamento cancelado.');return}
  const at=ground(e)
  cancel()
  if(!contact.at||!at){message('Escolha um ponto livre no terreno.');return}
  try{const changed=place(ticket.kind,at,ticket.port);message(isLightMove(ticket.kind)?changed?'Luz movida.':'Luz já está neste ponto.':'Luz adicionada. Ajustes exatos disponíveis.')}
  catch(error){message(error.message)}
 }
 const abort=e=>{
  if(!press||press.id!==e.pointerId)return
  consume(e);press=null;suppress=e.pointerId;cancel('Posicionamento cancelado.')
  if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId)
 }
 root.addEventListener('pointerdown',down,true)
 root.addEventListener('pointermove',move,true)
 root.addEventListener('pointerup',release,true)
 root.addEventListener('pointercancel',abort,true)
 root.addEventListener('lostpointercapture',abort,true)
 root.addEventListener('click',e=>{
  if(suppress!==null&&e.target===canvas&&(e.pointerId===undefined||e.pointerId===suppress)){suppress=null;consume(e)}
 },true)
 // Camera motion, modal/state changes or loss of focus cancel the intention.
 root.addEventListener('wheel',()=>cancel('Posicionamento cancelado.'),true)
 const abandon=()=>{
  cancel('Posicionamento cancelado.')
  if(press){const id=press.id;press=null;suppress=id;if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id)}
 }
 events.addEventListener('blur',abandon)
 events.addEventListener('resize',abandon)
 events.addEventListener('keydown',e=>{if(armed&&e.key==='Escape'){consume(e);cancel('Posicionamento cancelado.')}},true)
 return {arm,cancel,check,get kind(){return armed?.kind??null}}
}
// Four bounded native descriptors, never a second light catalogue or
// a guessed screen-space pick. Each button rechecks the mounted authority.
export function renderLightMoveChoices(container,descriptors,{available,armed,choose}){
 const buttons=[]
 for(const l of descriptors){
  const b=container.ownerDocument.createElement('button'),swatch=container.ownerDocument.createElement('span'),label=container.ownerDocument.createElement('span')
  b.type='button';b.dataset.moveLight=l.id
  swatch.className='wc-light-swatch';swatch.style.backgroundColor='#'+l.color.toString(16).padStart(6,'0');swatch.setAttribute('aria-hidden','true')
  label.textContent=(l.kind==='point'?'Ponto':'Foco')+' · '+l.id
  b.title=label.textContent+(l.anchored?' · Luz ancorada, ajuste a posição local.':' · Mover no terreno')
  b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(armed==='move:'+l.id))
  b.disabled=l.anchored||!available(l.id)
  b.append(swatch,label);b.onclick=()=>{if(Array.from(container.children).includes(b)&&!l.anchored&&available(l.id))choose(l.id)}
  buttons.push(b)
 }
 container.replaceChildren(...buttons);return buttons
}
const glyphs={
 clear:'<circle cx="24" cy="24" r="8"/><path d="M24 4v7m0 26v7M4 24h7m26 0h7M10 10l5 5m18 18 5 5M10 38l5-5m18-18 5-5"/>',
 auto:'<path d="M7 25a17 17 0 1 1 5 12M7 25v-9m0 9h9"/><circle cx="26" cy="23" r="5"/>',
 rain:'<path d="M10 28a7 7 0 1 1 3-14 11 11 0 0 1 21 2 6 6 0 1 1 1 12Z M14 33l-3 8m13-8-3 8m13-8-3 8"/>',
 storm:'<path d="M10 27a7 7 0 1 1 3-14 11 11 0 0 1 21 2 6 6 0 1 1 1 12Z M26 28l-8 9h9l-6 8"/>',
 fog:'<path d="M10 20a7 7 0 1 1 3-10 11 11 0 0 1 21 2 6 6 0 0 1 2 9M4 27h40M9 35h30M4 42h40"/>',
 forest:'<path d="M12 35l10-18h-5L26 4l9 13h-5l10 18H12Zm14 0v9M3 44h42"/>',
 grass:'<path d="M5 42C7 23 11 16 15 15l3 27m5 0C24 14 31 8 37 5l-6 37m6 0 6-17M4 42h40"/>',
 river:'<path d="M13 3c-14 13 22 15 14 26S8 40 12 45M29 3c-13 13 21 15 14 26S24 40 28 45"/>',
 lake:'<path d="M5 13q10-8 20 0t18 0M5 24q10-8 20 0t18 0M5 35q10-8 20 0t18 0"/>',
 hill:'<path d="M3 37 17 13 29 32 36 21 45 37Z M12 22l5-9 6 10"/>',
}
const glyph=key=>'<svg aria-hidden="true" viewBox="0 0 48 48">'+glyphs[key]+'</svg>'
const weather=[['clear','Limpo'],['auto','Natural'],['rain','Chuva'],['storm','Tempestade'],['fog','Neblina']]
const brushes=[['forest','Floresta'],['meadow','Campo'],['river','Rio']]
const css=`
#ws #ws-world-canvas {position:absolute;z-index:2;top:12px;right:12px;width:min(292px,calc(100% - 24px));max-height:calc(100% - 76px);overflow:auto;box-sizing:border-box;background:#191f25ef;border:1px solid #ffffff25;border-radius:10px;box-shadow:0 6px 24px #080a0e55;padding:10px;backdrop-filter:blur(10px)}
#ws #ws-world-canvas[hidden],#ws:is([data-play],[data-document],[data-adventure],[data-ecology]) #ws-world-canvas,#ws:has(#ws-map:not([hidden])) #ws-world-canvas{display:none!important}
#ws #ws-world-canvas .wc-header,#ws #ws-world-canvas .wc-footer,#ws #ws-world-canvas .wc-row{display:flex;gap:6px;align-items:center;justify-content:space-between}
#ws #ws-world-canvas .wc-header b{font-size:15px;color:#f1f4f7}
#ws #ws-world-canvas .wc-section{border-top:1px solid #ffffff18;padding-top:9px;margin-top:9px}
#ws #ws-world-canvas h4{font-size:11px;font-weight:650;letter-spacing:.065em;text-transform:uppercase;color:#b9c5cf;margin:0 0 7px}
#ws #ws-world-canvas .wc-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3px}
#ws #ws-world-canvas .wc-tools{grid-template-columns:repeat(3,minmax(0,1fr))}
#ws #ws-world-canvas .wc-card{padding:5px 1px;display:flex;flex-direction:column;white-space:normal;text-align:center;gap:2px;background:#ffffff06;border-color:#ffffff10;font-size:11px;line-height:1.2;min-height:47px}
#ws #ws-world-canvas .wc-card[aria-pressed=true]{background:#49382a;border-color:#f6bc77;color:#ffe1b8}
#ws #ws-world-canvas .wc-card svg{width:24px;height:24px;stroke:currentColor;fill:none;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
#ws #ws-world-canvas .wc-card[data-brush=forest] svg {color:#a2d1a2}
#ws #ws-world-canvas .wc-card[data-brush=meadow] svg {color:#c3d898}
#ws #ws-world-canvas .wc-card[data-brush=river] svg {color:#90c8e8}
#ws #ws-world-canvas .wc-sun{width:100%;height:48px;display:block;background:linear-gradient(180deg,#172535,#30404c);border-radius:7px}
#ws #ws-world-canvas input[type=range]{display:block;accent-color:#f6bc77;width:100%;box-sizing:border-box;margin:6px 0 2px;padding:0;border:0;height:18px;background:transparent;appearance:none;cursor:ew-resize}
#ws #ws-world-canvas input[type=range]::-webkit-slider-runnable-track{height:4px;background:#8794a2;border-radius:3px}
#ws #ws-world-canvas input[type=range]::-webkit-slider-thumb{appearance:none;width:14px;height:14px;margin-top:-5px;border-radius:50%;background:#f6bc77;border:1px solid #ffdfac}
#ws #ws-world-canvas input[type=range]::-moz-range-track{height:4px;background:#8794a2;border-radius:3px}
#ws #ws-world-canvas input[type=range]::-moz-range-thumb{width:12px;height:12px;border-radius:50%;background:#f6bc77;border:1px solid #ffdfac}
#ws #ws-world-canvas .wc-times{display:flex;justify-content:space-between;color:#bac4cf;font-size:10px}
#ws #ws-world-canvas #wc-hour-value{font-size:15px;color:#ffe2be}
#ws #ws-world-canvas .wc-row button{flex:1;border-color:#ffffff20}
#ws #ws-world-canvas .wc-footer{margin-top:9px;flex-wrap:wrap}
#ws #ws-world-canvas .wc-footer button{font-size:11px;border-color:#ffffff18}
#ws #ws-world-canvas [hidden]{display:none!important}
#ws[data-light-placement] #lab-canvas{cursor:crosshair!important}
#ws #ws-world-canvas[data-light-view]>.wc-section,#ws #ws-world-canvas[data-light-view]>.wc-row:not(#wc-light-choices),#ws #ws-world-canvas[data-light-view] :is(#wc-advanced,#wc-terrain){display:none}
#ws #ws-world-canvas[data-light-view] .wc-footer{margin-top:0}
#ws #ws-world-canvas #wc-light-choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));margin-top:7px}
#ws #ws-world-canvas #wc-light-choices>button{min-width:28px;min-height:28px}
#ws #wc-light-exact,#ws #wc-light-movement{grid-column:1/-1}
#ws #wc-light-movement{border-top:1px solid #ffffff18;padding-top:5px;min-width:0}
#ws #wc-light-movement h4{margin:0 0 4px}
#ws #wc-light-moves{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px}
#ws #wc-light-moves button{display:flex;align-items:center;gap:5px;min-width:28px;min-height:28px;font-size:11px;padding:4px 5px}
#ws #wc-light-moves button span:last-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#ws #wc-light-moves .wc-light-swatch{width:13px;height:13px;flex:none;border-radius:50%;border:1px solid #ffffff60}
#ws #ws-world-canvas[data-light-view] #wc-message{display:block;min-height:2.5em;margin-top:6px;line-height:1.25;overflow-wrap:anywhere}
#ws #wc-light-choices button[aria-pressed=true]{background:#49382a;border-color:#f6bc77;color:#ffe1b8}
`
export function mountWorldCanvas(root,api,ui){
  const button=document.createElement('button')
  button.id='ws-world-visual';button.type='button';button.innerHTML=icon('world')+'<span>Mundo</span>'
  button.title='Editar mundo visualmente';button.setAttribute('aria-label','Editar mundo visualmente')
  button.setAttribute('aria-controls','ws-world-canvas');button.setAttribute('aria-expanded','false')
  $('ws-ecology').before(button)
  const card=document.createElement('div')
  card.id='ws-world-canvas';card.hidden=true;card.setAttribute('role','region')
  card.setAttribute('aria-label','Mundo · edição visual')
  card.innerHTML=`
    <div class="wc-header"><b>Mundo</b><button type="button" id="wc-close" aria-label="Fechar edição visual">${icon('x')}</button></div>
    <div class="wc-row">
      <button type="button" data-mode="lab">${icon('cube')} Laboratório</button>
      <button type="button" data-mode="outdoor">${icon('hill')} Exterior</button>
    </div>
    <div class="wc-section"><h4>Clima</h4><div class="wc-grid">${weather.map(([key,label])=>'<button type="button" class="wc-card" data-weather="'+key+'">'+glyph(key)+label+'</button>').join('')}</div></div>
    <div class="wc-section"><div class="wc-row"><h4>Hora do dia</h4><output id="wc-hour-value" for="wc-hour"></output></div>
      <svg class="wc-sun" viewBox="0 0 100 90" preserveAspectRatio="none" aria-hidden="true"><path d="M7 48A43 34 0 0 1 93 48" fill="none" stroke="#c3b08f" stroke-dasharray="2 2"/><path d="M7 48A43 34 0 0 0 93 48" fill="none" stroke="#91a8c2" stroke-dasharray="2 2"/><path d="M0 48h100" stroke="#a5bdc277"/><circle id="wc-sun-dot" r="4" fill="#ffe6aa"/></svg>
      <input type="range" id="wc-hour" min="0" max="23.9" step=".1" aria-label="Hora do dia; use as setas para ajustar">
      <div class="wc-times"><span>00h</span><span>06h</span><span>12h</span><span>18h</span><span>24h</span></div>
    </div>
    <div class="wc-section"><h4>Pintar no mapa</h4><div class="wc-grid wc-tools">${brushes.map(([key,label])=>'<button type="button" class="wc-card" data-brush="'+key+'">'+glyph(key==='meadow'?'grass':key)+label+'</button>').join('')}</div></div>
    <div class="wc-footer"><button type="button" id="wc-advanced">${icon('settings')} Ajustes exatos</button><button type="button" id="wc-terrain">${icon('hill')} Terreno</button><button type="button" id="wc-lights" aria-controls="wc-light-choices" aria-expanded="false">${icon('fx')} Luzes</button></div>
    <div id="wc-light-choices" class="wc-row" hidden><button type="button" id="wc-light-point" aria-pressed="false">${icon('fx')} Ponto</button><button type="button" id="wc-light-spot" aria-pressed="false">${icon('target')} Foco</button><button type="button" id="wc-light-exact">Ajustar luz</button><div id="wc-light-movement" hidden><h4>Mover luz existente</h4><div id="wc-light-moves"></div></div></div>
    <output id="wc-message" role="status" aria-live="polite"></output>`
  const style=document.createElement('style');style.textContent=css
  root.append(style);$('ws-view').append(card)
  const hour=$('wc-hour'),output=$('wc-hour-value'),message=$('wc-message')
  let pending=false
  const displayHour=value=>{
    const [x,y]=sunPosition(value);$('wc-sun-dot').setAttribute('cx',x);$('wc-sun-dot').setAttribute('cy',y)
    output.value=hourLabel(value);hour.setAttribute('aria-valuetext',output.value)
  }
  const canEdit=()=>api.state.canEdit&&!api.playing&&!api.posing&&!api.running&&!root.hasAttribute('data-document')
  const lightMount=lab('local-lights-mount'),lightChoices=$('wc-light-choices'),moveList=$('wc-light-moves')
  let moveKey=null,movePort=null,moveButtons=[]
  const setLightView=show=>{
    lightChoices.hidden=!show;card.toggleAttribute('data-light-view',show)
    card.querySelector('.wc-header b').textContent=show?'Luzes locais':'Mundo'
    $('wc-lights').innerHTML=show?icon('world')+' Voltar ao mundo':icon('fx')+' Luzes'
    $('wc-lights').setAttribute('aria-expanded',String(show))
  }
  const placementOwner=(kind='point')=>{
    if(root.inert||!canEdit()||pending||card.hidden||lightChoices.hidden||api.state.voxelWorld||
      root.hasAttribute('data-ecology')||root.hasAttribute('data-adventure')||$('ws-map')?.hidden===false)return null
    const moving=isLightMove(kind),port=moving?lightMount.localLightMovement:lightMount.localLightPlacement
    if(!(moving?port?.available(kind.slice(5)):port?.available()))return null
    return {revision:api.state.revision,selected:api.state.selected,port}
  }
  const movementAvailable=id=>!!placementOwner('move:'+id)
  const placement=worldLightPlacement({root,canvas:lab('canvas'),events:window,owner:placementOwner,
    hit:(x,y)=>api.command('hit',x,y),place:(kind,at,port)=>{
      if(!port||placementOwner(kind)?.port!==port)throw Error('Editor de luz indisponível.')
      return isLightMove(kind)?port.move(kind.slice(5),at):port.place(kind,at)
    },
    onState:kind=>{
      if(kind)root.dataset.lightPlacement=kind;else delete root.dataset.lightPlacement
      for(const type of ['point','spot'])$('wc-light-'+type).setAttribute('aria-pressed',String(kind===type))
      for(const b of moveButtons)b.setAttribute('aria-pressed',String(kind==='move:'+b.dataset.moveLight))
    },message:text=>{message.value=text}})
  function syncMovement(){
    const port=lightChoices.hidden?null:lightMount.localLightMovement,items=port?.describe()??[]
    const {revision,selected}=api.state,key=JSON.stringify([revision,selected,items])
    if(key!==moveKey||port!==movePort){
      moveKey=key;movePort=port
      const available=id=>{
        const now=placementOwner('move:'+id)
        return !!(now&&now.port===port&&now.revision===revision&&now.selected===selected)
      }
      moveButtons=renderLightMoveChoices(moveList,items,{available,armed:placement.kind,choose:id=>{
        if(available(id)&&placement.arm('move:'+id))lab('canvas').focus({preventScroll:true})
      }})
    }
    $('wc-light-movement').hidden=!items.length
    for(const b of moveButtons){
      b.disabled=!movementAvailable(b.dataset.moveLight)
      b.setAttribute('aria-pressed',String(placement.kind==='move:'+b.dataset.moveLight))
    }
  }
  const unavailable=id=>!canEdit()||pending||lab(id).matches(':disabled')
  function sync(){
    button.disabled=!canEdit()
    if((api.playing||api.posing||api.running||root.hasAttribute('data-document'))&&!card.hidden)close(false)
    for(const b of card.querySelectorAll('[data-mode],[data-weather]')){
      const mode=b.hasAttribute('data-mode'),field=mode?'env-mode':'env-weather',value=mode?b.dataset.mode:b.dataset.weather
      b.setAttribute('aria-pressed',String(lab(field).value===value));b.disabled=unavailable(field)
    }
    if(!pending){hour.value=lab('env-hour').value;displayHour(hour.value)}
    hour.disabled=unavailable('env-hour')
    for(const b of card.querySelectorAll('[data-brush]'))b.disabled=!canEdit()||pending||$('ws-ecology').disabled||!$('eco-'+b.dataset.brush)
    for(const b of card.querySelectorAll('.wc-footer button'))b.disabled=pending||!canEdit()
    placement.check()
    for(const type of ['point','spot'])$('wc-light-'+type).disabled=!placementOwner(type)
    syncMovement()
    $('wc-light-exact').disabled=pending||!canEdit()
  }
  function close(focus=true){placement.cancel();setLightView(false);card.hidden=true;button.setAttribute('aria-expanded','false');if(focus&&!button.disabled)button.focus()}
  function open(){
    if(!canEdit())return
    if($('ws-ecology').getAttribute('aria-pressed')==='true')$('ws-ecology').click()
    card.hidden=false;button.setAttribute('aria-expanded','true');message.value='';sync()
    $('wc-close').focus()
  }
  async function commit(key,value){
    if(unavailable(key))return
    pending=true
    card.setAttribute('aria-busy','true')
    try{
      await changeWorldField(lab(key),value)
      if(lab('status').hasAttribute('data-error'))message.value=lab('status').textContent
      else message.value=''
    }catch(e){message.value=e.message}
    finally{pending=false;card.removeAttribute('aria-busy');sync()}
  }
  button.onclick=()=>card.hidden?open():close()
  $('ws-configure').onclick=open
  $('wc-close').onclick=()=>close()
  card.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}
  })
  card.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b||b.disabled)return
    if(b.dataset.mode)void commit('env-mode',b.dataset.mode)
    if(b.dataset.weather)void commit('env-weather',b.dataset.weather)
    if(b.dataset.brush){
      const tool=$('ws-ecology'),panel=$('eco-panel'),brush=$('eco-'+b.dataset.brush),erase=$('eco-erase')
      const revision=api.state.revision
      const current=()=>!root.inert&&canEdit()&&!pending&&api.state.revision===revision&&
        !!tool&&!tool.disabled&&!!panel&&!panel.hasAttribute('aria-busy')
      if(card.hidden||!brush||!erase||!current())return
      close(false)
      if(tool.getAttribute('aria-pressed')!=='true')tool.click()
      const available=()=>current()&&tool.getAttribute('aria-pressed')==='true'&&!panel.hidden&&!brush.disabled&&!brush.hidden
      if(!available())return
      // This card explicitly promises painting, not the map's previously
      // remembered eraser. Use the same native toggle only when needed.
      // Manual erasing inside Ambiente keeps its original behaviour.
      if(erase.getAttribute('aria-pressed')==='true'){
        if(erase.disabled||erase.hidden)return
        erase.click()
      }
      // Native map painting owns coordinates, validation and history.
      if(available()&&erase.getAttribute('aria-pressed')!=='true')brush.click()
    }
  })
  hour.oninput=()=>displayHour(hour.value)
  hour.onchange=()=>void commit('env-hour',hour.value)
  const advanced=id=>{
    close(false);revealControl(ui,$(id))
  }
  $('wc-advanced').onclick=()=>advanced('lab-env-mode')
  $('wc-terrain').onclick=()=>advanced('lab-world-size')
  $('wc-lights').onclick=()=>{
    placement.cancel();setLightView(lightChoices.hidden);sync()
    if(!lightChoices.hidden&&!placementOwner('point'))message.value=(lab('light-status')?.value??'')+(moveButtons.some(b=>!b.disabled)?' · Escolha uma luz livre para mover.':' · Posicionamento indisponível nesta cena.')
  }
  for(const type of ['point','spot'])$('wc-light-'+type).onclick=()=>{
    placement.arm(type);lab('canvas').focus({preventScroll:true})
  }
  $('wc-light-exact').onclick=()=>{
    const field=lightMount.querySelector('summary')??lightMount
    close(false);revealControl(ui,field)
  }
  $('ws-world').addEventListener('click',()=>close(false))
  $('ws-inspector').addEventListener('click',()=>close(false))
  $('ws-ecology').addEventListener('click',()=>{if(!card.hidden)close(false)})
  api.subscribe((next,previous)=>{
    if(next.revision!==previous.revision||next.selected!==previous.selected||next.canEdit!==previous.canEdit||next.playing!==previous.playing||next.running!==previous.running||next.posing!==previous.posing||next.message.sequence!==previous.message.sequence)sync()
  })
  sync()
  return {open,close}
}
