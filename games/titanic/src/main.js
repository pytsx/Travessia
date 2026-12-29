import { createHudBindings } from '@travessia/engine/hud-bindings'
import { createSessionMenu } from '@travessia/engine/session-menu'
import { createHostSessionLifecycle } from '@travessia/engine/host-session-lifecycle'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { gameSystems } from '@travessia/engine'
import { gameSpec } from '../game.js'
import { monitor } from '@travessia/engine'
import { mount, activateViewport, createControlSession, browserShortcut, applyBooleanPreference, controller, lookInput, rotateView, turn, mountTouchController, mergeTouchController } from '@travessia/engine'
import { Voyage, limit, obstacles } from './voyage.js'
import { Sea } from './sea.js'
import { Sound } from './sound.js'
import { drawRadar } from './radar.js'

const $ = (id) => document.getElementById(id)
const canvas = $('sea')
const sound = new Sound()
const title = $('intro').textContent
const mode = $('eyebrow').textContent
const physicalPad = controller()
const camera = { yaw: 0, pitch: 0 }
let status = 'menu',
  game = new Voyage(),
  third = false,
  clock = 0,
  draw = true
const sea = new Sea(canvas, game)
const preferences={postprocessing:sea.display.postprocessing===true}
const session=createControlSession({bindings:{KeyW:'forward',KeyS:'back',KeyD:'right',KeyA:'left',
 ArrowRight:'look-right',ArrowLeft:'look-left',ArrowUp:'look-up',ArrowDown:'look-down',Space:'brake',KeyE:'assist',
 KeyP:'pause',Escape:'pause',KeyG:'weather',KeyH:'hour',KeyB:'hdr',KeyV:'camera',KeyC:'center',KeyM:'sound',Tab:'target'},padButtons:[1,2,3,8,11]})
let playPad=session.gamepad(physicalPad)
$('primary').disabled = $('secondary').disabled = true
$('primary').textContent = 'Preparando a tripulação…'
Promise.all([sea.loaded, prepareCharacters()])
  .then(() => {
    $('primary').disabled = $('secondary').disabled = false
    $('primary').textContent = 'Iniciar resgate'
  })
  .catch((error) => {
    $('intro').textContent =
      'Falha ao carregar os personagens. Reabra o jogo em um navegador atualizado.'
    console.error(error)
  })
const look = lookInput(
  canvas,
  () => status === 'play',
  (dx, dy) => {
    rotateView(camera, dx, dy, -0.69, 0.9)
  },
)
const touch=mountTouchController(canvas,{
  canPlay:()=>status==='play'&&!document.querySelector('dialog[open]'),
  rotate:(dx,dy)=>rotateView(camera,dx,dy,-0.69,.9),
  buttons:[
    {button:1,label:'Frear',mode:'hold'},{button:2,label:'Resgatar',mode:'hold'},
    {button:3,label:'Destino',mode:'edge'},{button:8,label:'Câmera',mode:'edge'},
    {button:11,label:'Centralizar',mode:'edge'},{button:9,label:'Pausa',mode:'edge'}
  ]
})
const pad=mergeTouchController(physicalPad,touch)
function center() {
  camera.yaw = camera.pitch = 0
  look.reset()
}
function preparePlay(fresh,training) {
  menuPresentation.clear()
  if (fresh) {
    monitor.reset('titanic')
    game.physics.dispose()
    game = new Voyage(training)
    third = false
    center()
  }
}
const sessionPhase=()=>status==='menu'?'idle':status==='play'?'active':status==='pause'?'paused':'ended'
const playingSteps=['prepare','neutral','present','commit','activate','focus','audio']
const panelSteps=['prepare','commit','neutral','release','audio','present','focus']
const lifecycle=createHostSessionLifecycle({
  readPhase:sessionPhase,
  capabilities:{
    prepare:({action,context})=>action==='exit'||action==='pause'?preparePanel(context.next):preparePlay(context.fresh,context.training),
    neutral:()=>{touch?.cancel();session.suspend()},
    present:({action,context})=>{
      if(action==='exit'||action==='pause')presentNativePanel(context.next)
      else {$('panel').hidden=true;$('hud').hidden=false}
    },
    commit:({action,context})=>{
      if(action==='exit'||action==='pause')commitPanel(context.next)
      else status='play'
    },
    activate:()=>session.setActive(true),
    release:()=>releasePanel(),
    focus:({action})=>{if(action==='exit'||action==='pause')$('primary').focus({preventScroll:true});else{canvas.style.cursor='none';activateViewport(canvas,{pointerLock:!touch})}},
    audio:({action})=>action==='exit'||action==='pause'?sound.suspend(game):sound.start(game)
  },
  transitions:{
    start:{steps:playingSteps,allow:()=>true},
    resume:{steps:playingSteps,allow:()=>true},
    restart:{steps:playingSteps,allow:()=>true},
    pause:{steps:panelSteps,allow:()=>true},
    exit:{steps:panelSteps,allow:()=>true}
  }
})
function play(fresh = false, training = false) {
  lifecycle.dispatch(fresh?(status==='menu'?'start':'restart'):'resume',{fresh,training})
}
const menuPresentation=createSessionMenu({
  start:()=>play(true,false),training:()=>play(true,true),
  resume:()=>play(false,game.training),restart:()=>play(true,game.training),
  home:()=>panel('menu')
})
const menuLabels=Object.freeze({
  menu:'Titanic',pause:'Em pausa',won:'Porto seguro',wreck:'Casco rompido',timeout:'Tempo esgotado'
})
function presentPanel(next,{paint=true}={}){
  const ended=next!=='pause'&&next!=='menu'
  const menu=menuPresentation.present({version:1,id:next,title:menuLabels[next],
    subtitle:next==='menu'?mode:game.training?'Treinamento':'Vigília no Atlântico',
    actions:[
      {id:'primary',label:next==='menu'?'Iniciar resgate':ended?'Jogar novamente':'Continuar',
        capability:next==='menu'?'start':ended?'restart':'resume',primary:true},
      {id:'secondary',label:next==='menu'?'Treinar sem limite de tempo':'Voltar ao início',
        capability:next==='menu'?'training':'home',primary:false}
    ]})
  if(paint){$('title').textContent=menu.title;$('eyebrow').textContent=menu.subtitle}
  for(const action of menu.actions){
    const element=$(action.id)
    if(paint)element.textContent=action.label
    element.onclick=action.activate
  }
}
function preparePanel(next) {
  if (next === 'menu') {
    game.physics.dispose()
    game = new Voyage()
  }
}
function commitPanel(next) {
  $('diagnostic').hidden = next === 'menu'
  status = next
}
function releasePanel() {
  session.releasePointer()
  look.reset()
  if (document.pointerLockElement === canvas) document.exitPointerLock()
  canvas.style.cursor = ''
}
function panel(next) {
  if(next==='pause'){lifecycle.dispatch('pause',{next});return}
  if(next==='menu'&&sessionPhase()!=='idle'){lifecycle.dispatch('exit',{next});return}
  // The Voyage owns terminal outcomes; repainting an already-idle title is
  // likewise not a lifecycle transition.
  preparePanel(next)
  commitPanel(next)
  touch?.cancel();session.suspend()
  releasePanel()
  sound.suspend(game)
  presentNativePanel(next)
  $('primary').focus({preventScroll:true})
}
function presentNativePanel(next) {
  $('panel').hidden = false
  $('hud').hidden = true
  $('title').classList.toggle('end', next !== 'menu')
  presentPanel(next)
  $('intro').textContent =
    next === 'menu'
      ? title
      : next === 'pause'
        ? 'A viagem está suspensa. Seu destino atual é ' + game.target.name + '.'
        : next === 'won'
          ? 'Os nove náufragos estão em segurança. Travessia em ' +
            format(game.time) +
            ' com ' +
            game.integrity +
            '% de integridade do casco.'
          : 'Você embarcou ' +
            game.people +
            ' de 9 pessoas. ' +
            (next === 'wreck'
              ? 'Reduza a velocidade ao se aproximar do gelo.'
              : 'Faltou chegar ao navio de apoio a tempo.')
  draw = true
}
$('diagnostic').onclick = monitor.download
presentPanel('menu',{paint:false})
$('instructions').onclick = () => {
  $('help').hidden = false
  $('back').focus()
}
$('back').onclick = () => {
  $('help').hidden = true
  $('primary').focus()
}
canvas.onclick = event => {
  if (status === 'play') activateViewport(canvas,{pointerLock:!touch||(event.pointerType==='mouse'&&!event.sourceCapabilities?.firesTouchEvents)})
}
window.addEventListener('keydown', (e) => {
  if(browserShortcut(e)){session.resetGestures();return}
  if (document.querySelector('dialog[open]')) {session.blockKey(e,true);return}
  if (e.code === 'F2' && !e.repeat) {
    e.preventDefault()
    if (status === 'play') panel('pause')
    pad.settings()
    return
  }
  if (!$('help').hidden) {
    if (e.code === 'Escape') $('back').click()
    return
  }
  if (status !== 'play') {
    if(status==='pause'&&e.code==='KeyP'&&!e.repeat&&!session.keyLatched(e.code)){play();return}
    session.blockKey(e,true);return
  }
  session.setActive(true)
  const input=session.keyDown(e)
  if(!input.accepted){if(input.blocked)e.preventDefault();return}
  e.preventDefault()
  if(!input.first)return
  switch (e.code) {
    case 'KeyP':
    case 'Escape':
      panel('pause')
      break
    case 'KeyG':
      game.weatherUntil = game.time + 2
      game.log(
        {
          rain: 'Chuva',
          storm: 'Tempestade',
          fog: 'Neblina',
          clear: 'Céu limpo',
          auto: 'Clima automático',
        }[game.climate.next()],
        2,
      )
      break
    case 'KeyH':
      game.weatherUntil = game.time + 2
      game.log('Avançando 6 horas · ' + Math.floor(game.climate.advance()) + 'h', 2)
      break
    case 'KeyB': {
      const enable = !preferences.postprocessing
      const active = applyBooleanPreference(preferences,'postprocessing',enable,value=>sea.display.setPostprocessing(value))
      game.weatherUntil = game.time + 2
      game.log(
        active
          ? 'Pós-processamento ligado'
          : enable
            ? 'HDR indisponível neste dispositivo'
            : 'Pós-processamento desligado',
        2,
      )
      break
    }
    case 'KeyV':
      third = !third
      break
    case 'KeyC':
      center()
      break
    case 'KeyM':
      sound.muted = !sound.muted
      sound.update(game.time, game.boat.speed)
      game.log(sound.muted ? 'Som desligado' : 'Som ligado', 2)
      break
    case 'Tab':
      game.select()
      break
  }
})
window.addEventListener('keyup', e=>session.keyUp(e))
window.addEventListener('blur', () => {
  session.focusLost();if(status==='play')panel('pause')
})
document.addEventListener('visibilitychange',()=>{if(document.hidden){session.focusLost();if(status==='play')panel('pause')}})
document.addEventListener('pointerlockchange', () => {
  const change=session.pointerLock(document.pointerLockElement===canvas,status==='play')
  if(change==='reject')document.exitPointerLock()
  else if(change==='lost'&&status==='play')panel('pause')
})
const format = (t) =>
  String(Math.floor(t / 60)).padStart(2, '0') + '∶' + String(Math.floor(t % 60)).padStart(2, '0')
const voyageHud=createHudBindings($('hud'),{version:1,bindings:[
  {id:'mission',selector:'#mission',kind:'text'},
  {id:'count',selector:'#count',kind:'text'},
  {id:'clock',selector:'#clock',kind:'text'},
  {id:'integrity',selector:'#life',kind:'percent'},
  {id:'speed',selector:'#speed',kind:'text'},
  {id:'destination',selector:'#destination',kind:'text'},
  {id:'range',selector:'#range',kind:'text'},
  {id:'radio',selector:'#radio',kind:'text'},
  {id:'radioVisible',selector:'#radio',kind:'visible'},
  {id:'promptVisible',selector:'#prompt',kind:'visible'}
]})
function hud() {
  const g = game,
    b = g.boat
  const receipt=voyageHud.apply({
    mission:g.training?'TREINO':g.pending.length?'RESGATE':'DESEMBARQUE',
    count:g.people+' / 9 a bordo',clock:g.training?'Tempo livre':format(Math.ceil(limit-g.time)),
    integrity:g.integrity,speed:b.speed.toFixed(1).replace('.',',')+' m/s',
    destination:g.target.name,range:Math.round(g.range)+' m',radio:g.message,
    radioVisible:!(g.time>g.until||(g.range<14&&!(g.time<g.weatherUntil))),
    promptVisible:!(g.range>=19)
  })
  $('clock').style.color = !g.training && g.time > limit - 40 ? '#ff8666' : ''
  $('arrow').style.transform = 'rotate(' + turn(b.yaw, g.bearing) + 'rad)'
  $('prompt').firstElementChild.textContent = g.docking
    ? 'Segure E para ' + (g.pending.length ? 'resgatar ' + g.target.name : 'desembarcar')
    : Math.abs(b.speed) > 2
      ? 'Espaço · Freie até 2 m/s'
      : g.pending.length
        ? 'Aproxime-se a menos de 6 m'
        : 'Aproxime-se a menos de 10 m'
  $('prompt').lastElementChild.hidden = !g.docking
  $('prompt').querySelector('i').style.width = g.transfer * 100 + '%'
  drawRadar($('radar').getContext('2d'),g)
  return receipt
}
const held = id=>Number(session.down(id))
if (new URLSearchParams(location.search).get('profile') === '1')
  window.travessiaStats = () => sea.display.profile?.snapshot()
mount({
  apiVersion: gameSpec.apiVersion,
  monitor,
  diagnosticContext:()=>({
    mode:status,map:'voyage',camera:third?'3p':'1p',quality:sea.display.quality,
    post:sea.display.postprocessing,weather:game?.climate.state.mode??null,
    rain:(game?.climate.state.rain??0)>.005,
    recordPresentation:!document.hidden&&(status==='menu'||status==='play'||draw),
  }),
  sampleFrame: (now, playing) => sea.display.panel?.sample(now, playing),
  prepare(dt) {
    touch?.sync();pad.sample()
    if(document.hidden||document.querySelector('dialog[open]')){session.setActive(false);return false}
    session.setActive(status==='play');playPad=session.gamepad(pad)
    if (status !== 'play') pad.menu()
    else if (pad.pressed(9)) panel('pause')
    else {
      if (playPad.pressed(8)) third = !third
      if (playPad.pressed(11)) center()
      if (playPad.pressed(3)) game.select()
    }
    if (status === 'menu') clock += dt
    return status === 'play'
  },
  systems: gameSystems(gameSpec, {
    pilot: {
      apiVersion: 1,
      step(dt) {
        rotateView(
          camera,
          (playPad.look + held('look-right') - held('look-left')) * dt * 1.95,
          (playPad.tilt + held('look-up') - held('look-down')) * dt * 1.95,
          -0.69,
          0.9,
        )
      },
    },
    rescue: {
      apiVersion: 1,
      step(dt) {
        const prev = game.people,
          hp = game.integrity
        game.tick(dt, {
          power: Math.max(-1, Math.min(1, playPad.z + held('forward') - held('back'))),
          helm: Math.max(-1, Math.min(1, playPad.x + held('right') - held('left'))),
          brake: playPad.down(1) || held('brake'),
          assist: playPad.down(2) || held('assist'),
        })
        monitor.mark('resgate')
        if (prev !== game.people) monitor.event('resgatados', game.people)
        sound.update(game.time, game.boat.speed)
        sound.weather?.(game.climate.state)
        sound.observe(game)
        monitor.mark('áudio')
        if (prev !== game.people || hp !== game.integrity) {
          sound.bell(hp !== game.integrity,game)
          pad.pulse(hp !== game.integrity ? 0.9 : 0.4, 160)
        }
        if (game.state !== 'play') {
          panel(game.state)
          return false
        }
      },
    },
  }),
  render() {
    if (status === 'pause') sea.display.prepareProbe()
    if (status === 'play') hud()
    monitor.mark('HUD')
    if (status === 'menu' || status === 'play' || draw) {
      const menu = status === 'menu'
      sea.draw(game, menu ? clock : game.time, menu, camera, third)
      if (status === 'play') sound.listen(game, sea.display.cam)
      monitor.mark('áudio')
      draw = false
    }
  },
  resize() {
    sea.display.resize()
    draw = true
  },
  dispose() {
    game.physics.dispose()
    sea.dispose()
    sound.dispose()
    touch?.dispose()
    look.dispose()
  },
})
if (__TEST__)
  window.lab = {
    obstacles,
    sound,
    get game() {
      return game
    },
    get status() {
      return status
    },
    sea,
    camera,
    hudBindingProbe:hud,
    get third() {
      return third
    },
  }
