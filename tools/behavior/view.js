import * as T from '@travessia/engine/three'
import { compileBehavior } from '@travessia/engine/behavior'
import { session, defaults, wall, bell } from './session.js'
import { animals } from '../animal-motion/trial.js'
import { coat } from '../animal-motion/coat.js'
const $ = (id) => document.getElementById(id)
const canvas = document.querySelector('canvas'),
  editor = document.querySelector('textarea')
const renderer = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: __TEST__ })
renderer.shadowMap.enabled = true
renderer.shadowMap.type = T.PCFShadowMap
const scene = new T.Scene()
const camera = new T.OrthographicCamera(-6, 6, 4, -4, 0.1, 70)
camera.position.set(1, 8.6, 10)
camera.lookAt(0, 0, -0.15)
const sun = new T.DirectionalLight(0xfff2da, 2.65)
sun.position.set(-4, 9, 4)
sun.castShadow = true
sun.shadow.mapSize.set(1024, 1024)
Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 })
sun.shadow.normalBias = 0.012
scene.add(sun, new T.HemisphereLight(0xfff9e8, 0x9fbaa6, 1.8))
function thing(shape, color, x, y, z) {
  const m = new T.Mesh(shape, new T.MeshStandardMaterial({ color, roughness: 0.88 }))
  m.position.set(x, y, z)
  m.castShadow = m.receiveShadow = true
  scene.add(m)
  return m
}
thing(new T.BoxGeometry(50, 0.1, 50), 0x83998a, 0, -0.05, 0)
const grid = new T.GridHelper(36, 36, 0xc4d1b4, 0xc4d1b4)
grid.position.y = 0.003
grid.material.transparent = true
grid.material.opacity = 0.22
scene.add(grid)
const box = (x, y, z) => new T.BoxGeometry(x, y, z)
for (let i = 0; i < 5; i++)
  for (let j = 0; j < 3; j++)
    thing(
      box(0.637, 0.23, 0.776),
      [0x465b5b, 0x526161, 0x415358][(i + j) % 3],
      wall.x,
      0.118 + i * 0.236,
      wall.z + (j - 1) * 0.78,
    )
thing(box(0.07, 0.74, 0.07), 0x534539, bell.x, 0.37, bell.z)
thing(new T.CylinderGeometry(0.09, 0.18, 0.25, 24), 0xffbc3d, bell.x, 0.63, bell.z)
const halo = thing(new T.RingGeometry(0.94, 1, 64), 0xffef8f, bell.x, 0.02, bell.z)
halo.rotation.x = -Math.PI / 2
halo.castShadow = false
for (let i = 0; i < 86; i++) {
  const x = ((i % 21) - 10) * 0.64,
    z = (i % 2 ? 1 : -1) * (4.1 + 0.32 * ((i * 11) % 6))
  const size = 0.12 + (0.18 * (i % 5)) / 5
  const stone = thing(new T.DodecahedronGeometry(size), i % 3 ? 0x70846f : 0x687264, x, 0, z)
  stone.rotation.set(i, 2 * i, 1)
}
const paths = new T.Group()
scene.add(paths)
const tracks = [0xe0ff80, 0xffae69].map((color) => {
  const line = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({ color }))
  const dots = new T.Points(
    new T.BufferGeometry(),
    new T.PointsMaterial({ size: 6, color, sizeAttenuation: false }),
  )
  paths.add(line, dots)
  return { line, dots }
})
const labels = {
  patrol: 'Patrulha',
  alert: 'Alerta',
  investigate: 'Investigação',
  inspect: 'Observação',
  rest: 'Repouso',
  escape: 'Fuga',
  home: 'Retorno',
  watch: 'Vigilância',
}
const reasons = {
  heard: 'ouviu o sino',
  trace: 'seguiu a pista',
  danger: 'viu o cão',
  flee: 'evitou a ameaça',
  found: 'localizou a fonte',
  away: 'ganhou distância',
  return: 'voltou à origem',
  quiet: 'perdeu a pista',
  rested: 'voltou à toca',
  safe: 'chegou à base',
  resume: 'retomou a ronda',
  initial: 'início',
  shelter: 'aviso de risco',
  lost: 'rota perdida',
}
const actions = {
  patrol: 'patrulhar',
  rest: 'repousar',
  alert: 'olhar',
  investigate: 'investigar',
  flee: 'fugir',
  observe: 'observar',
  return: 'retornar',
  wait: 'aguardar',
}
const results = {
  moving: 'em curso',
  arrived: 'chegou',
  blocked: 'bloqueado',
  'no-route': 'sem caminho',
  deferred: 'aguardando cota',
}
const modes = { track: 'Visão direta', idle: 'Sem evidência', investigate: 'Última pista' }
let s,
  skins = [],
  playing = !__TEST__,
  previous = 0,
  recipes = [...defaults],
  loading = false
function form() {
  editor.value = JSON.stringify(recipes[+$('actor').value], null, 2)
}
async function reset(next = recipes) {
  if (loading) return
  loading = true
  try {
    const trial = await session(next, { receive: $('mode').value === 'B' })
    for (const skin of skins) skin.dispose()
    if (s) {
      for (const a of s.agents) scene.remove(a.rig.rig.root)
      s.world.dispose()
    }
    s = trial
    recipes = next
    skins = s.agents.map((a) => {
      scene.add(a.rig.rig.root)
      return coat(a.rig.rig, animals[a.id].recipe, a.id)
    })
    previous = 0
    form()
    draw()
  } finally {
    loading = false
  }
}
function draw() {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    ratio = w / h
  if (w !== canvas.width || h !== canvas.height) {
    renderer.setSize(w, h, false)
    const x = Math.max(5.48, ratio * 2.85)
    Object.assign(camera, { left: -x, right: x, top: x / ratio, bottom: -x / ratio })
    camera.updateProjectionMatrix()
  }
  const ticks = s.world.ticks,
    age = ticks - s.struck
  const log = []
  for (const [i, a] of s.agents.entries()) {
    const o = a.behavior.inspect(),
      m = o.memory.at(-1),
      t = tracks[i],
      nav = a.body.navigation
    const el = $(a.id)
    el.querySelector('strong').textContent = labels[o.state] ?? o.state
    el.querySelector('p').textContent =
      (m
        ? modes[a.intent.mode] +
          ' · ' +
          m.position.x.toFixed(1) +
          ', ' +
          m.position.z.toFixed(1) +
          ' m · ' +
          Math.max(0, m.expires - a.behavior.now).toFixed(1) +
          ' s'
        : 'Sem evidência') +
      '\n' +
      (actions[a.intent?.kind] ?? a.intent?.kind ?? '—') +
      ' · ' +
      (results[a.result?.reason] ?? reasons[a.result?.reason] ?? a.result?.reason ?? '—')
    for (const l of o.history) if (l.from !== l.to) log.push({ ...l, actor: i ? 'Raposa' : 'Cão' })
    paths.visible = $('paths').checked
    if (paths.visible)
      for (const [line, points] of [
        [t.line, a.trail],
        [t.dots, nav?.points.slice(nav.index) ?? []],
      ]) {
        line.geometry.dispose()
        line.geometry = new T.BufferGeometry().setFromPoints(
          points.map((p) => new T.Vector3(p.x, 0.026, p.z)),
        )
      }
  }
  halo.visible = age < 65
  halo.scale.setScalar(0.2 + age / 66)
  const stats = s.stats()
  $('event').textContent = age < 65 ? 'Sino acionado  ·  ' + s.struck : 'Tick ' + ticks + '   /   60 Hz'
  $('log').textContent =
    log
      .sort((a, b) => b.tick - a.tick)
      .slice(0, 3)
      .map((l) => l.tick + '  ' + l.actor + ' · ' + (reasons[l.reason] ?? l.reason))
      .join('\n') || 'Aguardando estímulo'
  $('stats').textContent =
    stats.rays + ' raios · ' + stats.queries + ' buscas · ' + stats.detours + ' desvios'
  $('time').textContent = (ticks / 60).toFixed(2) + ' s'
  renderer.render(scene, camera)
}
function play(on) {
  playing = on
  $('play').textContent = on ? 'Pausar' : 'Reproduzir'
}
function animate(now) {
  if (s && playing && !loading) {
    s.world.step(previous ? (now - previous) * 0.001 : 0)
    draw()
  }
  previous = now
  requestAnimationFrame(animate)
}
$('actor').onchange = form
$('apply').onclick = async () => {
  try {
    const r = JSON.parse(editor.value)
    compileBehavior(r)
    const next = recipes.slice()
    next[+$('actor').value] = r
    await reset(next)
    $('message').textContent = 'Receita aplicada.'
  } catch (e) {
    $('message').textContent = e.message
  }
}
$('open').onchange = async (e) => {
  const f = e.target.files[0]
  if (!f) return
  try {
    if (f.size > 1048576) throw Error('Limite de 1 MiB')
    const r = JSON.parse(await f.text())
    compileBehavior(r)
    editor.value = JSON.stringify(r, null, 2)
    $('message').textContent = 'Receita válida. Aplique para iniciar.'
  } catch (e) {
    $('message').textContent = e.message
  }
  e.target.value = ''
}
$('save').onclick = () => {
  try {
    const r = JSON.parse(editor.value)
    compileBehavior(r)
    const a = document.createElement('a')
    a.download = r.id + '.json'
    a.href = URL.createObjectURL(new Blob([editor.value], { type: 'application/json' }))
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1500)
  } catch (e) {
    $('message').textContent = e.message
  }
}
$('undo').onclick = () => {
  editor.value = JSON.stringify(defaults[+$('actor').value], null, 2)
}
$('play').onclick = () => play(!playing)
$('step').onclick = () => {
  play(false)
  s.world.step(1 / 60)
  draw()
}
$('ring').onclick = () => {
  s.ring()
  play(true)
}
$('warn').onclick = () => {
  s.warn()
  play(true)
}
$('reset').onclick = $('mode').onchange = () => reset()
$('paths').onchange = () => draw()
window.onresize = () => s && draw()
for (const b of document.querySelectorAll('button,select')) b.disabled = true
reset()
  .then(() => {
    for (const b of document.querySelectorAll('button,select')) b.disabled = false
    play(playing)
    requestAnimationFrame(animate)
    if (__TEST__)
      window.proof = {
        reset,
        run(n) {
          for (let j = 0; j < n; j++) s.world.step(1 / 60)
          draw()
          return {
            tick: s.world.ticks,
            actors: s.agents.map((a) => [a.intent?.state, a.body.x, a.body.z, a.yaw]),
            stats: s.stats(),
            gl: renderer.getContext().getError(),
          }
        },
      }
  })
  .catch((e) => {
    $('event').textContent = e.message
    console.error(e)
  })
