import { embedded } from '@travessia/engine/scene'
import { schema } from '../schema.js'
import { gameSystems } from '@travessia/engine'
import { gameSpec } from '../game.js'
import { mount, monitor, dist, clamp, newSeed } from '@travessia/engine'
import { simulation, district } from './city.js'
import { cityMap } from './map.js'
import { view } from './view.js'
const el = (id) => document.getElementById(id)
const url = new URL(location.href)
const scene = embedded(schema)
if (scene) document.title = scene.title
const seed = url.searchParams.has('seed') ? Number(url.searchParams.get('seed')) >>> 0 : scene?.terrain.seed ?? newSeed()
const terrain = cityMap(seed)
const s = simulation(terrain, { scene, navigation: url.searchParams.get('navigation') !== 'off' }),
  keys = new Set(),
  map = el('map').getContext('2d')
let paused = false,
  first = false,
  look = 0,
  pitch = 0,
  hudAt = -Infinity
const input = { forward: 0, side: 0 }
function rotate(delta) {
  if (s.driving) look += delta
  else s.player.yaw += delta
}
addEventListener('keydown', (e) => {
  keys.add(e.code)
  if (e.repeat) return
  if (e.code === 'KeyP') {
    paused = !paused
    document.querySelector('article').hidden = !paused
    keys.clear()
    if (paused) document.exitPointerLock()
  }
  if (paused) return
  switch (e.code) {
    case 'KeyE':
      s.interact()
      look = pitch = 0
      break
    case 'KeyV':
      first = !first
      break
    case 'KeyC':
      look = pitch = 0
      break
    case 'KeyH':
      s.night = !s.night
      break
    case 'KeyG':
      s.climate = null
      s.rain = !s.rain
      break
    case 'KeyN':
      url.searchParams.set('seed', newSeed())
      location.href = url.href
      break
    case 'KeyM':
      s.mission((s.job + 1) % gameSpec.quests.length)
      break
    case 'KeyT':
      s.traffic = (s.traffic + 1) % 3
      break
    case 'F3':
      e.preventDefault()
      el('lab').hidden = !el('lab').hidden
      break
    case 'Digit1':
    case 'Digit2':
    case 'Digit3':
      monitor.reset('aurora')
      s.level = s.traffic = Number(e.code.slice(-1)) - 1
      s.climate = null
      s.rain = s.level > 0
      s.night = s.level === 2
      break
  }
})
addEventListener('keyup', (e) => keys.delete(e.code))
addEventListener('blur', () => keys.clear())
el('world').onclick = () => {
  if (!paused) el('world').requestPointerLock()
}
addEventListener('mousemove', (e) => {
  if (!paused && document.pointerLockElement) {
    rotate(-e.movementX * 0.002)
    pitch = clamp(pitch - e.movementY * 0.002, -0.75, 0.6)
  }
})
function radar() {
  const p = s.hero
  map.fillStyle = '#18273c'
  map.fillRect(0, 0, 180, 180)
  map.save()
  map.translate(90, 90)
  map.scale(0.36, 0.36)
  map.translate(-p.x, -p.z)
  map.fillStyle = '#536580'
  for (let i = -500; i <= 500; i += 100) {
    map.fillRect(i - 6, -500, 12, 1000)
    map.fillRect(-500, i - 6, 1000, 12)
  }
  for (const blocks of terrain.lots.values()) {
    if (!blocks[0].lane) continue
    const f = blocks[0].footing
    if (Math.abs(f.x - p.x) > 350 || Math.abs(f.z - p.z) > 350) continue
    const count = Math.sqrt(blocks.length)
    for (let i = 1; i < count; i++) {
      const d = i * (f.width + 8) - 4
      map.fillRect(f.x - f.width / 2 + d - 3, f.z - f.width / 2 - 6, 6, 88)
      map.fillRect(f.x - f.width / 2 - 6, f.z - f.width / 2 + d - 3, 88, 6)
    }
  }
  function dot(q, color, r) {
    map.fillStyle = color
    map.beginPath()
    map.arc(q.x, q.z, r, 0, Math.PI * 2)
    map.fill()
  }
  for (const c of s.cars) dot(c, '#a0d1df', 5)
  if (!s.driving) dot(s.car, '#ff6331', 12)
  const k = Math.min(1, 225 / dist(p, s.goal))
  dot({ x: p.x + k * (s.goal.x - p.x), z: p.z + k * (s.goal.z - p.z) }, '#ffcb55', 14)
  map.restore()
  map.save()
  map.translate(90, 90)
  map.rotate(-p.yaw)
  map.fillStyle = 'white'
  map.beginPath()
  map.moveTo(0, 9)
  map.lineTo(6, -6)
  map.lineTo(0, -4)
  map.lineTo(-6, -6)
  map.fill()
  map.restore()
}
function hud(v) {
  const p = s.hero,
    stats = monitor.stats,
    row = stats.last
  el('zone').textContent = district(p.x, p.z) + '  /  ' + s.score + ' ✓'
  el('task').textContent = s.label
  const turn = Math.atan2(s.goal.x - p.x, s.goal.z - p.z) - p.yaw - look
  el('distance').textContent =
    '↑↖←↙↓↘→↗'[((Math.round((turn * 4) / Math.PI) % 8) + 8) % 8] +
    '  ' +
    Math.round(dist(s.goal, p)) +
    ' m'
  el('hint').textContent = s.driving
    ? 'E sair com o carro parado · C centralizar'
    : dist(p, s.car) < 5
      ? 'E entrar no carro laranja'
      : 'Carro laranja a ' + Math.round(dist(p, s.car)) + ' m'
  el('speed').textContent =
    (s.driving ? Math.round(Math.abs(p.speed) * 3.6) + ' km/h' : 'A pé') +
    '  /  ' +
    (first ? '1ª' : '3ª') +
    ' pessoa'
  const line = Object.entries(row?.systemsMs || {})
    .filter(([, t]) => t >= 0.05)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
  el('lab').textContent = [
    'TRAVESSIA   /   META 30 → 60',
    'Mapa ' + seed + '  ·  N novo',
    (stats.frames ? Math.round((stats.frames * 1000) / stats.elapsed) : '—') +
      ' FPS médios   ' +
      (row?.ms.toFixed(1) ?? '—') +
      ' ms',
    stats.missed + ' acima de 33,3 ms  •  pico ' + (monitor.worst?.ms.toFixed(0) ?? '—'),
    s.people.length + ' pedestres  ' + s.cars.length + ' veículos',
    (s.rain ? 'Chuva' : 'Seco') +
      '  /  ' +
      (s.night ? 'Noite' : 'Dia') +
      '  /  JS ' +
      (stats.heapBytes ? Math.round(stats.heapBytes / 1048576) + ' MB' : 'n/d'),
    v.cells + ' setores  ' + v.stream.backlog + ' na fila',
    'Construção total ' + (row?.events.setores?.totalMs.toFixed(1) ?? '—') + ' ms',
    'CPU NO ÚLTIMO QUADRO  /  ms',
    ...line.map(([name, t]) => name.padEnd(23) + t.toFixed(2)),
  ].join('\n')
  radar()
}
async function start(v) {
  await s.prepareMotion()
  if (v.display.probesEnabled) {
    v.render(first, look, pitch, 0)
    while (v.stream.backlog) {
      await new Promise(requestAnimationFrame)
      v.stream.update(s.hero)
    }
    v.render(first, look, pitch, 0)
    await v.display.loadProbes()
  }
  monitor.reset('aurora')
  const stop=mount({
    apiVersion: gameSpec.apiVersion,
    dispose: s.disposeMotion,
    monitor,
    resize: v.resize,
    prepare() {
      input.forward = Number(keys.has('KeyW')) - Number(keys.has('KeyS'))
      input.side = Number(keys.has('KeyD')) - Number(keys.has('KeyA'))
      input.fast = keys.has('ShiftLeft') || keys.has('ShiftRight')
      input.brake = keys.has('Space')
      return !paused
    },
    systems: gameSystems(gameSpec, {
      city: {
        apiVersion: 1,
        step(dt, world) {
          rotate((Number(keys.has('ArrowLeft')) - Number(keys.has('ArrowRight'))) * dt * 2)
          s.step(dt, world, input)
        },
      },
    }),
    render(dt, now) {
      if (paused) return v.display.prepareProbe()
      monitor.event('carga', [s.people.length, s.cars.length, s.rain, s.night])
      v.render(first, look, pitch, dt)
      if (now - hudAt > 200) {
        hudAt = now
        hud(v)
        monitor.event('heapBytes', monitor.stats.heapBytes)
      }
    },
  })
  addEventListener('pagehide',(event)=>{if(!event.persisted)stop()})
  if (__TEST__) window.aurora = { s, v, monitor }
}
el('task').textContent = 'Carregando personagens…'
view(s, el('world'), terrain)
  .then(start)
  .catch((error) => {
    el('task').textContent = 'Falha ao iniciar Aurora.'
    console.error(error)
  })
