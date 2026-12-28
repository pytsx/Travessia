import { commandLimit,impactSites,walkSpeed } from './body-npc.js'

// A live take edits only the unplayed suffix. At most one accepted edge
// per tick. A key-up on the same tick must not erase a pending push.
export function recordCommand(commands,tick,move,turn,push,speed){
  const at=commands.findIndex(c=>c.tick>=tick)
  const next=commands.slice(0,at<0?commands.length:at)
  const pending=commands[at]
  if(pending?.tick===tick&&pending.force){
    if(push)throw Error('Um impulso por passo')
    push={force:pending.force,angle:pending.angle,...(pending.site?{site:pending.site}:{})}
  }
  if(next.length>=commandLimit-Number(!!(move||turn)))throw Error('Limite da tomada · volte ao início')
  const prior=next.findLast(c=>c.speed!=null)?.speed??walkSpeed
  const pace=speed??(pending?.tick===tick?pending.speed:undefined)
  next.push({tick,move,turn,...(pace!=null&&pace!==prior?{speed:pace}:{}),...push})
  return next
}

const keys={KeyW:'front',KeyS:'back',KeyA:'left',KeyD:'right',Space:'push'}
const reasons={stride:'ajuste de passada',unsupported:'sem apoio',capacity:'sem capacidade',distance:'distante',locked:'bloqueado'}

// The editor and the offline player use the same input adapter. Neither
// advances time or changes a pose. Playback consumes recorded values only.
export function npcInput(parent,clock,{ticks,save,active,balance}){
  const box=document.createElement('div')
  box.className='npc-drive'
  box.hidden=true
  box.innerHTML=`<style>
    .npc-drive:not([hidden]){display:flex;align-items:center;gap:5px 8px;flex-wrap:wrap;padding:8px 3px;font:12px system-ui;font-variant-numeric:tabular-nums}
    .npc-drive [data-hold]{touch-action:none;user-select:none;min-width:36px}
    .npc-drive button[aria-pressed=true]{background:#246e72;color:white}
    .npc-drive label{display:flex;align-items:center;gap:6px}
    .npc-drive input[type=range]{width:88px;accent-color:#d2ab71}
    .npc-drive output{color:#eac37c;min-width:52px}
    .npc-drive small{font-size:11px;color:#b1c8d3}
  </style>
  <button data-hold="front" title="Avançar">W ↑</button><button data-hold="back" title="Recuar">S ↓</button>
  <button data-hold="left" title="Virar à esquerda">A ↶</button><button data-hold="right" title="Virar à direita">D ↷</button>
  <label>Ritmo <input id="npc-speed" type="range" min="0.55" max="1.55" step="0.01"><output></output></label>
  <label>Alvo <select id="npc-site">${Object.entries(impactSites).map(([id,name])=>'<option value="'+id+'">'+name+'</option>').join('')}</select></label>
  <button id="npc-push" title="Aplicar agora · Espaço">Impulso</button>
  <button id="npc-surprise" title="Sortear força e ângulo agora e gravar os valores">Surpresa</button>
  <label>Força <input id="npc-force" type="range" min="1" max="180"><output></output></label>
  <label title="0° para a frente · positivo vira à esquerda">Ângulo <input id="npc-angle" type="range" min="-180" max="180"><output></output></label>
  <label><input id="npc-balance" type="checkbox">Equilíbrio experimental</label>
  <label id="npc-pull-label" title="Arraste o corpo durante a reprodução. O puxão é ao vivo e não fica gravado.">Puxar no corpo
    <input id="npc-pull" type="range" min="20" max="300" step="10" value="160"><output>160 N</output></label>
  <small id="npc-take" role="status"></small>`
  parent.append(box)
  const get=id=>box.querySelector('#npc-'+id)
  const holds=[...box.querySelectorAll('[data-hold]')]
  const speed=get('speed'),site=get('site')
  const force=get('force'),angle=get('angle'),take=get('take')
  const value=()=>{
    speed.nextElementSibling.value=Number(speed.value).toFixed(2).replace('.',',')+' m/s'
    force.nextElementSibling.value=force.value+' N·s'
    angle.nextElementSibling.value=angle.value+'°'
  }
  force.oninput=angle.oninput=speed.oninput=value
  speed.onchange=()=>{if(down.size)write(undefined,false)}
  const check=get('balance'),pull=get('pull')
  check.onchange=()=>{
    if(!active()||!spec)return
    balance?.(check.checked)
  }
  pull.oninput=()=>{
    pull.nextElementSibling.value=pull.value+' N'
    if(spec)spec.pullLimit=+pull.value
  }
  let spec,message='',cursor=0
  const down=new Set()
  function paint(keys=down){
    for(const el of holds)el.setAttribute('aria-pressed',String(keys.has(el.dataset.hold)))
  }
  function write(push,start=true){
    if(box.hidden||!active())return
    const move=Number(down.has('front'))-Number(down.has('back'))
    const turn=Number(down.has('left'))-Number(down.has('right'))
    try{
      if(ticks()>=Math.round(spec.duration*60)){
        if(!start)return
        clock.seek(0)
      }
      if(push&&site.value!=='pelvis')push.site=site.value
      const next=recordCommand(spec.commands,Math.max(1,ticks()),move,turn,push,+speed.value)
      save?.(next)
      spec.commands.splice(0,spec.commands.length,...next)
      message=''
      if(start&&!clock.playing)clock.play()
    }catch(e){message=take.textContent=e.message}
  }
  function hold(key,on){
    if(down.has(key)===on)return
    if(on)down.add(key)
    else down.delete(key)
    paint()
    write(undefined,on)
  }
  function release(){
    if(!down.size)return
    down.clear()
    paint()
    write(undefined,false)
  }
  for(const el of holds){
    el.onpointerdown=e=>{
      if(e.button!==0)return
      el.setPointerCapture(e.pointerId)
      hold(el.dataset.hold,true)
    }
    el.onlostpointercapture=el.onpointerup=el.onpointercancel=()=>hold(el.dataset.hold,false)
  }
  get('push').onclick=()=>write({force:+force.value,angle:+angle.value})
  get('surprise').onclick=()=>write({force:Math.round(5+Math.random()*120),angle:Math.round(Math.random()*360-180)})
  function key(e){
    const action=keys[e.code],press=e.type==='keydown'
    if(!action||box.hidden||!active()||e.isComposing)return
    if(press&&(e.altKey||e.ctrlKey||e.metaKey||e.target.closest?.('input:not([type=range]),textarea,[contenteditable],select,dialog')||
      (action==='push'&&e.target.closest?.('button'))))return
    if(!press&&!down.has(action))return
    e.preventDefault()
    e.stopPropagation()
    if(e.repeat)return
    if(action==='push')get('push').click()
    else hold(action,press)
  }
  const signal=new AbortController()
  const options={capture:true,signal:signal.signal}
  window.addEventListener('keydown',key,options)
  window.addEventListener('keyup',key,options)
  window.addEventListener('blur',release,options)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)release()},options)
  return {release,dispose:()=>{signal.abort();box.remove()},
    bind(plan){
      spec=plan
      box.hidden=!spec?.commands
      down.clear()
      paint()
      message=''
      cursor=0
      if(box.hidden)return
      check.checked=!!spec.preventive
      check.parentElement.hidden=!balance
      get('pull-label').style.display=check.checked?'':'none'
      pull.oninput()
      const last=spec.commands.findLast(c=>c.force)
      speed.value=spec.commands.findLast(c=>c.speed!=null)?.speed??walkSpeed
      site.value=last?.site??'pelvis'
      force.value=last?.force??(spec.npc.strength||1)
      angle.value=last?.angle??({forward:0,back:180,left:90,right:-90})[spec.npc.direction]
      value()
    },
    show(frame){
      if(box.hidden)return
      const t=ticks()
      if(cursor>t){down.clear();paint()}
      cursor=t
      if(!down.size){
        const held=spec.commands.findLast(c=>c.tick<t)
        paint(new Set([held?.move>0?'front':held?.move<0?'back':'',held?.turn>0?'left':held?.turn<0?'right':'']))
      }
      const push=spec.commands.findLast(c=>c.tick<t&&c.force)
      const info=push?' · '+impactSites[push.site??'pelvis']+' · '+push.force+' N·s / '+push.angle+'°'+(reasons[frame?.event]?' · '+reasons[frame.event]:''):''
      const live=frame?.balance
      const response=live?' · '+(live.pullN?'puxão '+Math.round(live.pullN)+' N · ':'')+
        'reação vertical normal '+Math.round(live.load)+' N':
        frame?.correction?.strategy==='step'?' · '+(frame.correction.landed?'passo apoiado':'buscando apoio'):''
      take.textContent=message||('Passo '+t+' · '+spec.commands.length+' comandos'+info+response)
    },
  }
}
