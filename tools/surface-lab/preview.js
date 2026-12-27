import * as T from '@travessia/engine/three'
import { Display, daylight } from '@travessia/engine/graphics'
import { surfacePool, surfaceRecipe, surfacePresets } from '@travessia/engine/pbr-surfaces'
import biomes from '../../engine/assets/materials/biomes-v1.json' with { type: 'json' }

const $ = (id) => document.getElementById(id)
const names = {
  wood: 'Madeira',
  stone: 'Pedra',
  brick: 'Tijolo',
  concrete: 'Concreto',
  metal: 'Metal',
  glass: 'Vidro',
  fabric: 'Tecido',
  ceramic: 'Cerâmica',
  soil: 'Terra',
  aged: 'Envelhecido',
}
const profiles = [
  [[-0.55, 0.88, 0.62], 0xfff5e5, 2.55, 0xe6f1ff, 1.25, 0x566373],
  [[0.92, 0.29, 0.56], 0xffae64, 3.55, 0xc2c0ef, 0.95, 0x654c4d],
  [[-0.85, 0.48, -0.48], 0xaad5ff, 4.3, 0xc9e4ff, 1.56, 0x35435a],
]
const canvas = $('view')
const sheet = canvas.getContext('2d', { alpha: false })
const source = document.createElement('canvas')
const display = new Display(source, { fov: 30, near: 0.1, far: 45, postprocessing: true })
const { gl, cam } = display
gl.info.autoReset = false
const scene = new T.Scene()
scene.background = new T.Color(0x293540)
const dir = new T.Vector3(0, 1, 0)
let light,
  quality,
  index = 0,
  leases = [],
  recipe
const pool = surfacePool()
cam.position.set(0, 2.05, 6.35)
cam.lookAt(0, 0.91, 0)
// A curved sweep avoids a distracting horizon in the material comparison.
const sweep = new T.PlaneGeometry(28, 16, 1, 80)
const positions = sweep.attributes.position
for (let i = 0; i < positions.count; i++) {
  const t = positions.getY(i) - 1.7
  if (t <= 0) continue
  const angle = Math.min(t / 1.6, Math.PI / 2)
  positions.setXYZ(
    i,
    positions.getX(i),
    1.7 + 1.6 * Math.sin(angle),
    1.6 * (1 - Math.cos(angle)) + Math.max(0, t - 0.8 * Math.PI),
  )
}
sweep.computeVertexNormals()
const floor = new T.Mesh(sweep, new T.MeshStandardMaterial({ color: 0x373d40, roughness: 0.85 }))
floor.rotation.x = -Math.PI / 2
floor.receiveShadow = true
scene.add(floor)
const rim = new T.DirectionalLight(0xfff4e0, 1.5)
rim.position.set(1, 2, -3)
scene.add(rim)
// The two samples share vertex buffers, UVs and exact local transforms.
const sphere = new T.SphereGeometry(0.76, 80, 48)
const plinth = new T.CylinderGeometry(0.8, 0.82, 0.09, 80)
const trim = new T.MeshStandardMaterial({ color: 0x222629, metalness: 0.04, roughness: 0.87 })
const plate = new T.BoxGeometry(1.92, 1.94, 0.16)
function sample(x) {
  const tile = new T.Mesh(plate, floor.material)
  tile.position.set(x + 0.36, 0.97, -0.37)
  tile.rotation.y = -0.115
  const ball = new T.Mesh(sphere, floor.material)
  ball.position.set(x - 0.46, 0.85, 0.55)
  const base = new T.Mesh(plinth, trim)
  base.position.set(x - 0.46, 0.045, 0.55)
  base.receiveShadow = base.castShadow = true
  scene.add(base)
  for (const mesh of [tile, ball]) {
    mesh.castShadow = mesh.receiveShadow = true
    scene.add(mesh)
  }
  return [tile, ball]
}
const objects = sample(0)
function setQuality(q) {
  if (q === quality) return
  if (light) {
    light.dispose()
    floor.material.dispose()
    trim.dispose()
  }
  quality = q
  display.setQuality(q)
  const width = [660, 976, 1356][q]
  canvas.width = width
  canvas.height = Math.round(width / 2.12)
  gl.setDrawingBufferSize(width / 2, canvas.height, 1)
  cam.aspect = source.width / source.height
  cam.updateProjectionMatrix()
  light = daylight(scene, {
    quality: q,
    sky: { starDir: { value: dir } },
    span: 12,
    range: 20,
    strength: 0,
    color: 0xffffff,
    ground: 0x746456,
    fill: 0xffffff,
  })
  light.uniforms.solarBias.value *= 1.7
}
function draw() {
  const [xyz, sun, power, hemi, ambient, back] = profiles[index]
  dir.fromArray(xyz).normalize()
  light.sun.color.set(sun)
  light.sun.intensity = power
  light.hemisphere.color.set(hemi)
  light.hemisphere.intensity = ambient
  rim.color.set(hemi)
  rim.intensity = index === 2 ? 0.6 : 1.35
  scene.background.set(back)
  gl.info.reset()
  // Copy two live Display outputs without moving the camera or geometry.
  // No previous surface contributes to temporal reconstruction.
  for (const [i, lease] of leases.entries()) {
    for (const o of objects) {
      o.material = lease.material
      o.castShadow = !o.material.transparent
    }
    light.invalidate()
    display.post?.reset()
    display.render(scene)
    sheet.drawImage(source, i * source.width, 0)
  }
  const mem = gl.info.memory
  const s = pool.stats
  const stats = [
    display.postprocessing ? 'HDR' : 'Direto',
    canvas.width + ' × ' + canvas.height,
    'Mapas A+B ≈ ' + (s.bytes / 1048576).toFixed(2) + ' MiB',
    gl.info.render.calls + ' chamadas',
    mem.textures + ' texturas',
    mem.geometries + ' geometrias',
  ]
  $('stats').replaceChildren(
    ...stats.map((t, i) => {
      const el = document.createElement(i ? 'span' : 'b')
      el.textContent = t
      return el
    }),
  )
  $('stats').dataset.metrics = JSON.stringify({
    quality,
    index,
    bytes: s.bytes,
    calls: gl.info.render.calls,
    ...mem,
    hdr: display.postprocessing,
    programs: gl.info.programs.length,
  })
  for (const [i, b] of [...$('lights').children].entries()) b.setAttribute('aria-pressed', i === index)
}
function render(next, q = quality) {
  const r = surfaceRecipe(next)
  const a = pool.acquire({ version: 1, preset: r.preset, seed: r.seed }, q)
  let b
  try {
    b = pool.acquire(r, q)
  } catch (error) {
    a.release()
    throw error
  }
  const old = leases
  leases = [a, b]

  old.forEach((x) => x.release())
  recipe = r
  setQuality(q)
  draw()
  fill()
  status('')
}
function status(message, error = false) {
  $('status').textContent = message
  $('status').toggleAttribute('data-error', error)
}
function guard(fn) {
  return async () => {
    try {
      await fn()
    } catch (e) {
      fill()
      status(e.message, true)
    }
  }
}
function variant(preset) {
  const original = surfaceRecipe({ version: 1, preset, seed: 42 })
  return { ...original, wear: 0.51, dirt: 0.46, roughness: Math.min(1, original.roughness + 0.16) }
}
function swatch(id) {
  const lease = pool.acquire({ version: 1, preset: id, seed: 42 }, 0)
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  ctx.putImageData(new ImageData(new Uint8ClampedArray(lease.material.map.image.data), 128, 128), 0, 0)
  const img = new Image()
  img.alt = ''
  img.src = c.toDataURL()
  lease.release()
  return img
}
const cards = {}
for (const [id, name] of Object.entries(names)) {
  const b = document.createElement('button'),
    label = document.createElement('span')
  label.textContent = name
  b.dataset.preset = id
  b.append(swatch(id), label)
  $('catalog').append(b)
  cards[id] = b
  b.onclick = guard(() => render(variant(id)))
  $('blend').add(new Option(name, id))
}
// Curated recipes are normal PBR v1 inputs, not new procedural families.
const biomeRecipes = new Map(biomes.items.map(({ key, label, recipe }) => [
  key, { label, recipe: surfaceRecipe(recipe) },
]))
for (const [key, item] of biomeRecipes) $('biome').add(new Option(item.label, key))
$('biome').onchange = guard(() => {
  const item = biomeRecipes.get($('biome').value)
  if (item) render(item.recipe)
})
const controls = {
  amount: 'Mistura',
  roughness: 'Rugosidade',
  metalness: 'Metalicidade',
  scale: 'Escala UV',
  normal: 'Normal',
  relief: 'Relevo',
  variation: 'Variação',
  dirt: 'Sujeira',
  wear: 'Desgaste',
  opacity: 'Opacidade',
}
for (const [key, title] of Object.entries(controls)) {
  const label = document.createElement('label')
  const input = document.createElement('input'),
    out = document.createElement('output')
  Object.assign(input, {
    id: key,
    type: 'range',
    min: key === 'scale' ? 0.125 : key === 'opacity' ? 0.05 : 0,
    max: key === 'scale' ? 16 : key === 'normal' ? 2 : 1,
    step: key === 'scale' ? 0.125 : 0.01,
  })
  out.id = key + '-out'
  input.oninput = () => (out.value = input.value)
  label.append(title, input, out)
  $('parameters').append(label)
}
function fill() {
  const r = recipe
  const selectedBiome = [...biomeRecipes].find(([, item]) =>
    JSON.stringify(item.recipe) === JSON.stringify(r),
  )
  $('biome').value = selectedBiome?.[0] ?? ''
  $('title').textContent = selectedBiome?.[1].label ?? names[r.preset]
  for (const [id, b] of Object.entries(cards)) b.setAttribute('aria-pressed', id === r.preset)
  $('blend').value = r.blend ?? ''
  $('amount').disabled = !r.blend
  for (const k of ['seed', 'color', 'accent', ...Object.keys(controls)]) $(k).value = r[k]
  for (const k of Object.keys(controls)) $(k + '-out').value = Number(r[k].toFixed(3))
  $('note').textContent =
    r.opacity < 1 || r.preset === 'glass'
      ? 'Vidro por transparência e brilho, sem refração. A usa a mesma seed de B.'
      : 'A usa a base original e a mesma seed de B. A mistura recalcula os parâmetros de B.'
}
for (const key of ['seed', 'color', 'accent', ...Object.keys(controls)]) {
  $(key).onchange = guard(() => {
    const value = $(key).type === 'color' ? $(key).value : $(key).valueAsNumber
    if (key === 'amount')
      return render({
        version: 1,
        preset: recipe.preset,
        seed: recipe.seed,
        blend: recipe.blend,
        amount: value,
      })
    render({ ...recipe, [key]: value })
  })
}
$('blend').onchange = guard(() =>
  render({ version: 1, preset: recipe.preset, seed: recipe.seed, blend: $('blend').value || null }),
)
$('quality').onchange = guard(() => render(recipe, Number($('quality').value)))
$('reset').onclick = guard(() => render({ version: 1, preset: recipe.preset, seed: recipe.seed }))
$('next').onclick = guard(() => render({ ...recipe, seed: (recipe.seed + 1) >>> 0 }))
for (const [i, b] of [...$('lights').children].entries())
  b.onclick = guard(() => {
    index = i
    draw()
  })
$('export').onclick = () => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(recipe, null, 2)], { type: 'application/json' }))
  a.download = recipe.preset + '-v1.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1500)
  status('Receita B salva.')
}
$('import').onclick = () => $('file').click()
$('file').onchange = guard(async () => {
  const [file] = $('file').files
  $('file').value = ''
  if (!file) return
  if (file.size > 16384) throw RangeError('Arquivo maior que 16 KiB.')
  render(JSON.parse(await file.text()))
  status('Receita B carregada.')
})
source.addEventListener('webglcontextrestored', () => {
  gl.info.autoReset = false
  display.post?.reset()
  draw()
})
addEventListener('pagehide', (e) => {
  if (e.persisted) return
  light.dispose()
  pool.dispose()
  floor.material.dispose()
  trim.dispose()
  for (const g of [sphere, plate, plinth, floor.geometry]) g.dispose()
  display.dispose()
})
render(variant('wood'), 1)
