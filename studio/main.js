import { scene } from '@travessia/engine/scene'
import { schema as forest } from '../games/divina-comedia/schema.js'
import { schema as sea } from '../games/titanic/schema.js'
import { history } from './history.js'
const $ = (id) => document.getElementById(id)
const schemas = [forest, sea],
  sessions = new Map(),
  map = $('map')
let schema, edits, selected, drag, url
const status = (message = '', error = false) => {
  $('status').textContent = message
  $('status').className = error ? 'error' : ''
}
function safely(action) {
  return async () => {
    try {
      await action()
    } catch (err) {
      status(err.message, true)
      render()
    }
  }
}
function edit(fn, id = selected) {
  try {
    edits.edit(fn)
    selected = id
    status('Cena alterada · salve o JSON para continuar depois.')
  } catch (e) {
    status(e.message, true)
  }
  render()
}
for (const s of schemas) $('game').add(new Option(s.name, s.game))
function open(game, input) {
  const next = schemas.find((s) => s.game === game)
  if (!next) throw Error('Jogo desconhecido')
  const state = input
    ? history(input, scene(next))
    : (sessions.get(next) ?? history(next.initial(), scene(next)))
  schema = next
  edits = state
  sessions.set(next, state)
  selected = edits.document.mission.first
  $('game').value = game
  const f = schema.setting
  const control = document.createElement(f.options ? 'select' : 'input')
  control.id = 'mission'
  if (f.options) f.options.forEach((name, i) => control.add(new Option(name, i)))
  else Object.assign(control, { type: 'number', min: f.min, max: f.max })
  control.onchange = () => edit((d) => (d.mission[f.key] = Number(control.value)))
  $('setting').replaceChildren(f.label, control)
  $('hint').textContent = schema.hint
  $('assets').replaceChildren()
  for (const [kind, a] of Object.entries(schema.assets)) {
    if (a.fixed) continue
    const b = document.createElement('button')
    b.textContent = '+  ' + a.name
    b.style.color = a.color
    b.onclick = () => add(kind, a)
    $('assets').append(b)
  }
  status('Arraste os objetos ou edite as coordenadas.')
  render()
}
function add(kind, a) {
  const d = edits.document
  let i = 1
  while (d.entities.some((e) => e.id === 'e' + i)) i++
  const item = { kind, id: 'e' + i, x: 0, z: 0, size: a.min }
  for (let n = 0; n < 128; n++) {
    item.x = ((n % 11) - 5) * 6
    item.z = (Math.floor(n / 11) - 5) * 6
    try {
      scene(schema).validate({ ...d, entities: [...d.entities, item] })
      break
    } catch {}
  }
  edit((doc) => doc.entities.push(item), item.id)
}
const scale = () => 273 / Math.max(schema.x, schema.z)
const locationOf = ({ x, z }) =>
  'translate(' + (300 + x * scale()) + ' ' + (300 + z * scale()) + ')'
function render() {
  const d = edits.document
  const item = d.entities.find((e) => e.id === selected) ?? d.entities[0]
  selected = item.id
  const asset = schema.assets[item.kind]
  for (const [id, value] of Object.entries({
    title: d.title,
    ...d.terrain,
    x: item.x,
    z: item.z,
    size: item.size,
    mission: d.mission[schema.setting.key],
  }))
    $(id).value = value
  $('undo').disabled = !edits.canUndo
  $('redo').disabled = !edits.canRedo
  $('remove').disabled = !!asset.fixed
  $('radius').hidden = asset.min === asset.max
  $('radius').style.display = asset.min === asset.max ? 'none' : 'grid'
  $('first').replaceChildren()
  $('selection').replaceChildren()
  $('markers').innerHTML = schema.markers
    .map(
      (m) =>
        '<text transform="' +
        locationOf(m) +
        '" text-anchor="middle" fill="#92aab2" font-size="12">' +
        m.name +
        '</text>',
    )
    .join('')
  const nodes = []
  for (const e of d.entities) {
    const a = schema.assets[e.kind],
      name = (schema.names?.[e.id] ?? a.name) + ' · ' + e.id
    $('selection').add(new Option(name, e.id))
    if (e.kind === schema.objective) $('first').add(new Option(name, e.id))
    const r = Math.max(6, e.size * scale())
    const node = document.createElementNS(map.namespaceURI, 'g')
    node.dataset.id = e.id
    node.setAttribute('transform', locationOf(e))
    node.innerHTML =
      '<circle r="' +
      r +
      '" fill="' +
      a.color +
      '" fill-opacity=".62" stroke="' +
      a.color +
      '"/>' +
      (e === item
        ? '<circle fill="none" r="' + (r + 5) + '" stroke="white" stroke-width="2"/>'
        : '') +
      '<text text-anchor="middle" y="' +
      (-r - 9) +
      '" font-size="12" fill="white"></text>'
    node.lastChild.textContent = e === item ? name : e.id
    nodes.push(node)
  }
  $('objects').replaceChildren(...nodes)
  $('first').value = d.mission.first
  $('selection').value = selected
}
map.onpointerdown = (e) => {
  const node = e.target.closest('g[data-id]')
  if (!node || drag) return
  selected = node.dataset.id
  render()
  map.setPointerCapture(e.pointerId)
  drag = { pointer: e.pointerId, node: $('objects').querySelector('[data-id="' + selected + '"]') }
}
map.onpointermove = (e) => {
  if (e.pointerId !== drag?.pointer) return
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(map.getScreenCTM().inverse())
  const axis = (n) => Math.round(((n - 300) / scale()) * 2) / 2
  drag.point = { x: axis(p.x), z: axis(p.y) }
  drag.node.setAttribute('transform', locationOf(drag.point))
}
map.onpointerup = (e) => {
  if (e.pointerId !== drag?.pointer) return
  const { point } = drag
  drag = null
  if (point)
    edit((d) =>
      Object.assign(
        d.entities.find((p) => p.id === selected),
        point,
      ),
    )
}
map.onpointercancel = () => {
  drag = null
  render()
}
$('game').onchange = () => open($('game').value)
$('selection').onchange = () => {
  selected = $('selection').value
  render()
}
for (const k of ['undo', 'redo'])
  $(k).onclick = () => {
    edits[k]()
    status()
    render()
  }
for (const k of ['x', 'z', 'size'])
  $(k).onchange = () =>
    edit((d) => (d.entities.find((e) => e.id === selected)[k] = $(k).valueAsNumber))
$('title').onchange = () => edit((d) => (d.title = $('title').value))
$('seed').onchange = () => edit((d) => (d.terrain.seed = $('seed').valueAsNumber))
$('weather').onchange = () => edit((d) => (d.terrain.weather = $('weather').value))
$('first').onchange = () => edit((d) => (d.mission.first = $('first').value))
$('remove').onclick = () => edit((d) => (d.entities = d.entities.filter((e) => e.id !== selected)))
$('open').onclick = () => $('file').click()
$('file').onchange = safely(async () => {
  const file = $('file').files[0]
  $('file').value = ''
  if (!file) return
  if (file.size > 131072) throw Error('Arquivo maior que 128 KiB')
  const doc = JSON.parse(await file.text())
  open(doc.game, doc)
})
function download(blob, filename) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
$('save').onclick = () =>
  download(
    new Blob([scene(schema).export(edits.document)], { type: 'application/json' }),
    schema.game + '.json',
  )
async function playable() {
  const d = edits.document
  const data = scene(schema).export(d).replaceAll('<', '\\u003c')
  const bytes = Uint8Array.from(atob($(d.game).textContent), (c) => c.charCodeAt(0))
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  const html = await new Response(stream).text()
  return new Blob(
    [
      html.replace(
        '<head>',
        () => '<head><script type="application/json" id="travessia-scene">' + data + '</script>',
      ),
    ],
    { type: 'text/html;charset=utf-8' },
  )
}
$('export').onclick = safely(async () => {
  const game = schema.game
  download(await playable(), game + '.html')
})
$('preview').onclick = safely(async () => {
  if (url) return
  const file = await playable()
  if (url) return
  url = URL.createObjectURL(file)
  $('play').showModal()
  document.querySelector('iframe').src = url
})
$('close').onclick = () => $('play').close()
$('play').onclose = () => {
  document.querySelector('iframe').src = 'about:blank'
  URL.revokeObjectURL(url)
  url = null
}
open(forest.game)
