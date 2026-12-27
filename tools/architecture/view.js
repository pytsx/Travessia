import * as T from '@travessia/engine/three'
import { Display, canvas as textureCanvas, dispose } from '@travessia/engine/graphics'
import { terrainTextureSources } from '@travessia/engine/terrain-textures'
import { buildArchitecture } from '@travessia/engine/architecture'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import casa from './recipes/casa.json'
import escada from './recipes/escada.json'
import pavilhao from './recipes/pavilhao.json'
import passarela from './recipes/passarela.json'

const $ = (id) => document.getElementById(id)
const labels = ['Casa', 'Escada', 'Pavilhão', 'Passarela']
const examples = [casa, escada, pavilhao, passarela]
const files = ['casa', 'escada', 'pavilhao', 'passarela']
const docs = [...examples]
const serialize = (d) =>
  JSON.stringify(d, null, 2).replace(
    /\[\s*(-?[0-9.e+-]+),\s*(-?[0-9.e+-]+),\s*(-?[0-9.e+-]+)\s*\]/gi,
    '[$1, $2, $3]',
  )
const drafts = examples.map(serialize)
const fmt = (v) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
function message(text, error = false) {
  $('status').textContent = text
  $('status').classList.toggle('error', error)
}
function download(name, blob) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10000)
}
function debug(plan) {
  const group = new T.Group()
  const lines = [],
    points = []
  const cube = new T.BoxGeometry()
  const edges = new T.EdgesGeometry(cube)
  const coords = edges.attributes.position
  for (const b of plan.colliders)
    for (let i = 0; i < coords.count; i++)
      lines.push(
        b.x + coords.getX(i) * 2 * b.halfX,
        b.y + (coords.getY(i) + 0.5) * b.height,
        b.z + coords.getZ(i) * 2 * b.halfZ,
      )
  edges.dispose()
  cube.dispose()
  for (const item of plan.elements)
    for (const { point } of Object.values(item.ports)) points.push(...point)
  const geometry = (arr) =>
    new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(arr, 3))
  const boxes = new T.LineSegments(
    geometry(lines),
    new T.LineBasicMaterial({ color: 0x045460, transparent: true, opacity: 0.92, depthTest: false }),
  )
  const ports = new T.Points(
    geometry(points),
    new T.PointsMaterial({
      size: 8,
      color: 0xe54c14,
      sizeAttenuation: false,
      depthTest: false,
      transparent: true,
    }),
  )
  group.add(boxes, ports)
  return group
}
async function start() {
  const image = new Image()
  image.src = terrainTextureSources.rocky
  await image.decode()
  const limestone = textureCanvas(512, (ctx, size) => {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, size, size)
    ctx.globalAlpha = 0.24
    ctx.drawImage(image, 0, 0, size, size)
  })
  limestone.wrapS = limestone.wrapT = T.MirroredRepeatWrapping
  limestone.repeat.set(0.52, 0.52)
  const view = $('view')
  const display = new Display(view, { quality: 2 })
  const gl = display.gl
  gl.shadowMap.enabled = true
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 3000)
  const controls = new OrbitControls(camera, view)
  controls.enablePan = false
  controls.maxPolarAngle = Math.PI * 0.49
  controls.minZoom = 0.55
  controls.maxZoom = 6
  const scene = new T.Scene()
  scene.background = new T.Color(0xf0f1e9)
  const sun = new T.DirectionalLight(0xffedcf, 2.25)
  sun.castShadow = true
  sun.shadow.mapSize.set(1536, 1536)
  sun.shadow.bias = -0.00018
  sun.shadow.normalBias = 0.012
  const fill = new T.HemisphereLight(0xf1f7ff, 0xffe2c0, 1.65)
  const rim = new T.DirectionalLight(0xc6eaff, 0.65)
  rim.position.set(-4, 3, -6)
  const ground = new T.Mesh(
    new T.PlaneGeometry(8000, 8000),
    new T.ShadowMaterial({ opacity: 0.19, color: 0x152f32 }),
  )
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  const grid = new T.GridHelper(180, 180, 0x61746b, 0x61746b)
  grid.material.transparent = true
  grid.material.opacity = 0.085
  scene.add(sun, sun.target, fill, rim, ground, grid)
  let active = 0,
    mode = 0,
    model,
    helpers,
    frame,
    raf = 0,
    updating = false,
    dirty = false
  function draw(width, height) {
    gl.setDrawingBufferSize(width, height, 1)
    const ratio = width / height,
      half = Math.max(frame.y, frame.x / ratio) * 0.5
    camera.left = -half * ratio
    camera.right = -camera.left
    camera.top = half
    camera.bottom = -half
    camera.updateProjectionMatrix()
    display.render(scene, camera)
  }
  function render() {
    if (updating || raf || $('editor').hidden) return
    raf = requestAnimationFrame(() => {
      raf = 0
      if ($('editor').hidden) return
      const scale = Math.min(
        devicePixelRatio,
        2,
        2000 / Math.max(1, view.clientWidth, view.clientHeight),
      )
      draw(
        Math.max(1, Math.round(view.clientWidth * scale)),
        Math.max(1, Math.round(view.clientHeight * scale)),
      )
    })
  }
  function fit(i) {
    updating = true
    const box = new T.Box3().setFromObject(model.root)
    const center = box.getCenter(new T.Vector3())
    const extent = box.getSize(new T.Vector3()).length()
    const aim = [
      [0.84, 0.65, 1.24],
      [-0.88, 0.73, 1.26],
      [0.89, 0.63, 1.38],
      [0.68, 0.69, 1.48],
    ][i]
    camera.position
      .fromArray(aim)
      .normalize()
      .multiplyScalar(extent * 2)
      .add(center)
    controls.target.copy(center)
    camera.zoom = 1
    controls.update()
    camera.updateMatrixWorld()
    // Fit the actual vertices, including roof and rail silhouettes.
    const projected = new T.Box3(),
      v = new T.Vector3()
    for (const mesh of model.root.children) {
      const p = mesh.geometry.attributes.position
      for (let j = 0; j < p.count; j++)
        projected.expandByPoint(v.fromBufferAttribute(p, j).applyMatrix4(camera.matrixWorldInverse))
    }
    const size = projected.getSize(new T.Vector3())
    const shift = projected.getCenter(new T.Vector3())
    shift.z = 0
    shift.applyQuaternion(camera.quaternion)
    camera.position.add(shift)
    controls.target.add(shift)
    frame = { x: size.x * 1.24, y: size.y * 1.46 }
    sun.target.position.copy(center)
    sun.position.set(-0.65, 1.55, 0.85).multiplyScalar(extent).add(center)
    Object.assign(sun.shadow.camera, {
      left: -extent,
      right: extent,
      top: extent,
      bottom: -extent,
      near: 0.01,
      far: extent * 4,
    })
    sun.shadow.camera.updateProjectionMatrix()
    grid.position.set(Math.round(center.x), box.min.y - 0.003, Math.round(center.z))
    ground.position.y = box.min.y - 0.005
    updating = false
  }
  function showMode(index) {
    mode = index
    for (const [j, button] of [...$('mode').children].entries())
      button.setAttribute('aria-pressed', index === j)
    helpers.children[0].visible = mode === 1
    helpers.children[1].visible = mode === 2
    model.root.visible = mode !== 1
    $('hint').textContent = [
      'Arraste para girar · Role para aproximar',
      'Desvio vertical máximo de ' + fmt(model.plan.maxError * 100) + ' cm',
      'Centros das faces e conexões do piso',
    ][mode]
    render()
  }
  function install(next, i, layer) {
    model?.dispose()
    if (helpers) {
      helpers.removeFromParent()
      dispose(helpers)
    }
    model = next
    const stone = model.root.getObjectByName('stone')
    if (stone) stone.material.map = limestone
    helpers = debug(model.plan)
    scene.add(model.root, helpers)
    fit(i)
    showMode(layer)
  }
  function select(i, next = buildArchitecture(docs[i])) {
    $('editor').hidden = false
    $('compare').hidden = true
    $('cards').replaceChildren()
    $('gallery').setAttribute('aria-pressed', false)
    active = i
    install(next, i, 0)
    $('json').value = drafts[i]
    $('title').textContent = labels[i]
    $('index').textContent = 'Modelo 0' + (i + 1) + ' / 04'
    const p = model.plan
    $('elements').textContent = p.elements.length
    $('volume').textContent = fmt(p.volume)
    $('triangles').textContent = fmt(p.triangles)
    $('boxes').textContent = p.colliders.length
    for (const [j, button] of [...$('catalog').children].entries())
      button.setAttribute('aria-pressed', i === j)
    dirty = drafts[i] !== serialize(docs[i])
    message(
      dirty
        ? 'Rascunho pendente. Aplique para visualizar.'
        : 'Receita v1 · Seed ' + p.seed + ' · ' + model.root.children.length + ' materiais',
    )
  }
  function apply(text) {
    if (new TextEncoder().encode(text).length > 65536) throw Error('Limite de 64 KiB')
    const doc = JSON.parse(text)
    const next = buildArchitecture(doc)
    docs[active] = doc
    drafts[active] = serialize(doc)
    select(active, next)
  }
  function gallery() {
    if (!$('compare').hidden) return select(active)
    $('editor').hidden = true
    $('compare').hidden = false
    $('gallery').setAttribute('aria-pressed', true)
    for (const b of $('catalog').children) b.setAttribute('aria-pressed', false)
    try {
      for (const [i, d] of docs.entries()) {
        install(buildArchitecture(d), i, 0)
        draw(1320, 740)
        const img = new Image(),
          button = document.createElement('button'),
          n = document.createElement('small'),
          title = document.createElement('h3'),
          info = document.createElement('p'),
          arrow = document.createElement('b')
        img.src = view.toDataURL('image/png')
        img.alt = 'Vista axonométrica de ' + labels[i]
        n.textContent = '0' + (i + 1) + ' / 04'
        title.textContent = labels[i]
        arrow.setAttribute('aria-hidden', 'true')
        const p = model.plan
        info.textContent =
          fmt(p.volume) +
          ' m³   ·   ' +
          fmt(p.triangles) +
          ' triângulos   ·   ' +
          p.colliders.length +
          ' colisores'
        button.className = 'card'
        button.append(img, n, title, info, arrow)
        button.onclick = () => select(i)
        $('cards').append(button)
      }
    } catch (err) {
      select(active)
      message(err.message, true)
    }
  }
  for (const [i, name] of labels.entries()) {
    const button = document.createElement('button')
    button.textContent = name
    button.onclick = () => select(i)
    $('catalog').append(button)
  }
  for (const [i, b] of [...$('mode').children].entries()) b.onclick = () => showMode(i)
  $('json').oninput = () => {
    dirty = true
    drafts[active] = $('json').value
    message('Rascunho pendente. Aplique para visualizar.')
  }
  function guard(work) {
    return async () => {
      try {
        await work()
      } catch (e) {
        message(e.message, true)
      }
    }
  }
  $('restore').onclick = () => apply(JSON.stringify(examples[active]))
  $('apply').onclick = guard(() => apply($('json').value))
  $('save').onclick = guard(() => {
    if (dirty) apply($('json').value)
    download(files[active] + '.json', new Blob([drafts[active]], { type: 'application/json' }))
  })
  $('glb').onclick = guard(async () => {
    if (dirty) apply($('json').value)
    const i = active,
      asset = buildArchitecture(docs[i])
    try {
      const stone = asset.root.getObjectByName('stone')
      if (stone) stone.material.map = limestone
      const bytes = await new GLTFExporter().parseAsync(asset.root, { binary: true })
      download(files[i] + '.glb', new Blob([bytes], { type: 'model/gltf-binary' }))
    } finally {
      asset.dispose()
    }
  })
  $('load').onclick = () => $('file').click()
  $('file').onchange = guard(async () => {
    const f = $('file').files[0]
    $('file').value = ''
    if (!f) return
    if (f.size > 65536) throw Error('Limite de 64 KiB')
    const target = active,
      text = await f.text()
    if (active === target && !$('editor').hidden) apply(text)
  })
  $('gallery').onclick = gallery
  $('close').onclick = () => select(active)
  $('credits').onclick = () => $('help').showModal()
  $('reset').onclick = () => {
    fit(active)
    render()
  }
  controls.addEventListener('change', render)
  const observer = new ResizeObserver(render)
  observer.observe(view)
  window.addEventListener('pagehide', (e) => {
    if (e.persisted) return
    cancelAnimationFrame(raf)
    observer.disconnect()
    controls.dispose()
    model.dispose()
    dispose(scene)
    limestone.dispose()
    display.dispose()
  })
  select(0)
}
start().catch((e) => {
  message(e.message, true)
  console.error(e)
})
