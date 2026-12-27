import { prepareCharacters } from '@travessia/engine/character-controller'
import { gameSystems } from '@travessia/engine'
import { gameSpec } from '../game.js'
import { monitor } from '@travessia/engine'
import { mount, activateViewport, createControlSession, browserShortcut, applyBooleanPreference, controller, lookInput, rotateView, turn } from '@travessia/engine'
import { pickupRadius, Voyage, limit, ice, liner, refuge, obstacles } from './voyage.js'
import { Sea } from './sea.js'
import { Sound } from './sound.js'

const $ = (id) => document.getElementById(id)
const canvas = $('sea')
const sound = new Sound()
const title = $('intro').textContent
const mode = $('eyebrow').textContent
const pad = controller()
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
let playPad=session.gamepad(pad)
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
function center() {
  camera.yaw = camera.pitch = 0
  look.reset()
}
function play(fresh = false, training = false) {
  if (fresh) {
    monitor.reset('titanic')
    game.physics.dispose()
    game = new Voyage(training)
    third = false
    center()
  }
  session.suspend()
  $('panel').hidden = true
  $('hud').hidden = false
  status = 'play'
  session.setActive(true)
  canvas.style.cursor = 'none'
  activateViewport(canvas)
  sound.start(game)
}
function panel(next) {
  if (next === 'menu') {
    game.physics.dispose()
    game = new Voyage()
  }
  $('diagnostic').hidden = next === 'menu'
  status = next
  session.suspend()
  session.releasePointer()
  look.reset()
  if (document.pointerLockElement === canvas) document.exitPointerLock()
  canvas.style.cursor = ''
  sound.suspend(game)
  $('panel').hidden = false
  $('hud').hidden = true
  const ended = next !== 'pause' && next !== 'menu'
  $('title').classList.toggle('end', next !== 'menu')
  $('title').textContent = {
    menu: 'Titanic',
    pause: 'Em pausa',
    won: 'Porto seguro',
    wreck: 'Casco rompido',
    timeout: 'Tempo esgotado',
  }[next]
  $('eyebrow').textContent =
    next === 'menu' ? mode : game.training ? 'Treinamento' : 'Vigília no Atlântico'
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
  $('primary').textContent =
    next === 'menu' ? 'Iniciar resgate' : ended ? 'Jogar novamente' : 'Continuar'
  $('secondary').textContent = next === 'menu' ? 'Treinar sem limite de tempo' : 'Voltar ao início'
  draw = true
  $('primary').focus({preventScroll:true})
}
$('diagnostic').onclick = monitor.download
$('primary').onclick = () => play(status !== 'pause', status !== 'menu' && game.training)
$('secondary').onclick = () => (status === 'menu' ? play(true, true) : panel('menu'))
$('instructions').onclick = () => {
  $('help').hidden = false
  $('back').focus()
}
$('back').onclick = () => {
  $('help').hidden = true
  $('primary').focus()
}
canvas.onclick = () => {
  if (status === 'play') activateViewport(canvas)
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
function radar(g) {
  const c = $('radar').getContext('2d'),
    p = g.boat
  c.clearRect(0, 0, 320, 320)
  c.save()
  c.translate(160, 160)
  function dot(x, z, r, color) {
    c.fillStyle = color
    c.beginPath()
    c.arc(x, z, r, 0, Math.PI * 2)
    c.fill()
  }
  dot(0, 0, 153, '#021522bc')
  c.clip()
  c.strokeStyle = '#f2d09877'
  c.lineWidth = 2
  for (const r of [151, 102, 51]) {
    c.beginPath()
    c.arc(0, 0, r, 0, Math.PI * 2)
    c.stroke()
  }
  c.save()
  c.rotate(-p.yaw)
  c.translate(-p.x, -p.z)
  for (const o of ice) dot(o.x, o.z, o.r, '#98ccdf99')
  c.fillStyle = '#72929c'
  c.fillRect(liner.x - 67, liner.z - 8, 134, 16)
  c.fillRect(-106, 44, 6, 26)
  for (const o of g.pending) dot(o.x, o.z, 4, '#fb815a')
  dot(refuge.x, refuge.z, 4, '#72ffbe')
  c.strokeStyle = '#ffdd97'
  c.setLineDash([5, 5])
  c.beginPath()
  c.moveTo(p.x, p.z)
  c.lineTo(g.target.x, g.target.z)
  c.stroke()
  c.setLineDash([])
  c.beginPath()
  c.arc(g.target.x, g.target.z, g.pending.length ? pickupRadius : 10, 0, Math.PI * 2)
  c.stroke()
  c.restore()
  c.fillStyle = '#fff'
  c.beginPath()
  c.moveTo(0, -12)
  c.lineTo(-8, 8)
  c.lineTo(0, 5)
  c.lineTo(8, 8)
  c.fill()
  c.restore()
}
function hud() {
  const g = game,
    b = g.boat
  $('mission').textContent = g.training ? 'TREINO' : g.pending.length ? 'RESGATE' : 'DESEMBARQUE'
  $('count').textContent = g.people + ' / 9 a bordo'
  $('clock').textContent = g.training ? 'Tempo livre' : format(Math.ceil(limit - g.time))
  $('clock').style.color = !g.training && g.time > limit - 40 ? '#ff8666' : ''
  $('life').style.width = g.integrity + '%'
  $('speed').textContent = b.speed.toFixed(1).replace('.', ',') + ' m/s'
  $('destination').textContent = g.target.name
  $('range').textContent = Math.round(g.range) + ' m'
  $('arrow').style.transform = 'rotate(' + turn(b.yaw, g.bearing) + 'rad)'
  $('radio').hidden = g.time > g.until || (g.range < 14 && !(g.time < g.weatherUntil))
  $('radio').textContent = g.message
  $('prompt').hidden = g.range >= 19
  $('prompt').firstElementChild.textContent = g.docking
    ? 'Segure E para ' + (g.pending.length ? 'resgatar ' + g.target.name : 'desembarcar')
    : Math.abs(b.speed) > 2
      ? 'Espaço · Freie até 2 m/s'
      : g.pending.length
        ? 'Aproxime-se a menos de 6 m'
        : 'Aproxime-se a menos de 10 m'
  $('prompt').lastElementChild.hidden = !g.docking
  $('prompt').querySelector('i').style.width = g.transfer * 100 + '%'
  radar(g)
}
const held = id=>Number(session.down(id))
if (new URLSearchParams(location.search).get('profile') === '1')
  window.travessiaStats = () => sea.display.profile?.snapshot()
mount({
  apiVersion: gameSpec.apiVersion,
  monitor,
  sampleFrame: (now, playing) => sea.display.panel?.sample(now, playing),
  prepare(dt) {
    pad.sample()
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
    get third() {
      return third
    },
  }
