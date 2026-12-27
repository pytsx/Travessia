import * as T from '@travessia/engine/three'
import { Display, daylight, canvas } from '@travessia/engine/graphics'
import { surfacePool, surfaceBytes } from '@travessia/engine/pbr-surfaces'
import uri from '../../games/divina-comedia/assets/pedra.webp'
import recipes from './recipes.json' with { type: 'json' }

// Exact test-only pilot at 0e6cbd6. The game and its build stay untouched.
const pilot = {
  version: 1,
  preset: 'stone',
  seed: 78145,
  color: '#232426',
  accent: '#5e5752',
  roughness: 0.9,
  metalness: 0,
  relief: 0.72,
  normal: 1.25,
  scale: 2.8,
  variation: 0.86,
  dirt: 0.16,
  wear: 0.1,
  opacity: 1,
}
const names = {
  rock: 'Rocha natural',
  ashlar: 'Pedra lavrada',
  oak: 'Carvalho',
  iron: 'Ferro oxidado',
  brick: 'Tijolo',
  clay: 'Cerâmica',
  linen: 'Tecido',
  glass: 'Vidro',
}
const lights = [
  ['Difusa', [-0.42, 0.7, 0.9], 0xfff7e7, 1.1, 0xf5f7ff, 2.55],
  ['Rasante', [-1, 0.3, 0.27], 0xffdbab, 3.6, 0xe6edff, 1.35],
  ['Fria', [0.65, 0.64, 0.58], 0xcfdeff, 2.65, 0xcbdfff, 1.75],
]
const $ = (id) => document.getElementById(id)
async function start() {
  const img = new Image()
  img.src = uri
  await img.decode()
  // Same three-pixel inset and mirrored tile as arte.js, tile 1.
  const refMap = canvas(640, (c, n) =>
    c.drawImage(img, img.width / 2 + 3, 3, img.width / 2 - 6, img.height / 2 - 6, 0, 0, n, n),
  )
  refMap.wrapS = refMap.wrapT = T.MirroredRepeatWrapping
  const reference = new T.MeshPhongMaterial({ color: 0x908887, shininess: 13, map: refMap })
  const display = new Display(document.createElement('canvas'), {
    fov: 43,
    near: 0.05,
    far: 60,
    quality: 1,
  })
  const { gl, cam } = display
  display.adapt = () => 1
  gl.info.autoReset = false
  gl.toneMapping = T.LinearToneMapping
  gl.toneMappingExposure = 1.1
  const scene = new T.Scene(),
    dir = new T.Vector3(0, 1, 0)
  scene.background = new T.Color(0x363d41)
  const light = daylight(scene, {
    sky: { starDir: { value: dir } },
    span: 10,
    quality: 1,
    range: 17,
    strength: 0,
    fill: 0xffffff,
    ground: 0xd0bcaa,
    color: 0xffffff,
  })
  // One common depth bias for the test stand, including grazing incidence.
  light.uniforms.solarBias.value *= 5
  const neutral = new T.MeshStandardMaterial({ color: 0x373c41, roughness: 0.9 })
  const side = 3.8
  const objects = []
  function block(x, y, z, w, h, d, material = reference) {
    const g = new T.BoxGeometry(w, h, d),
      { uv, normal } = g.attributes
    // 1 UV across the 3.8 m front, as in a stock unit box. Keep the same
    // density on the sides and plinth, without editing the source game.
    for (let i = 0; i < uv.count; i++)
      uv.setXY(
        i,
        (uv.getX(i) * (normal.getX(i) ? d : w)) / side,
        (uv.getY(i) * (normal.getY(i) ? d : h)) / side,
      )
    const m = new T.Mesh(g, material)
    m.position.set(x, y, z)
    m.receiveShadow = m.castShadow = true
    scene.add(m)
    if (material === reference) objects.push(m)
  }
  block(0, 0, -0.21, side, side, 0.42)
  block(0, -1.85, 0, 4.04, 0.25, 0.83)
  block(0, 1.84, 0, 4.02, 0.16, 0.71)
  block(0, -2.06, 0, 20, 0.17, 18, neutral)
  const pool = surfacePool({ budgetBytes: 4 * surfaceBytes(2) })
  let active = [],
    selected = '',
    currentLight = -1
  function prepare(key) {
    if (selected === key) return
    const r = recipes[key],
      leases = []
    if (!Object.hasOwn(recipes, key)) throw RangeError('Material inválido')
    try {
      leases.push(
        pool.acquire(
          key === 'rock' || key === 'ashlar' ? pilot : { version: 1, preset: r.preset, seed: r.seed },
          2,
        ),
      )
      leases.push(pool.acquire({ ...r, scale: side }, 2))
    } catch (e) {
      leases.forEach((h) => h.release())
      throw e
    }
    for (const obj of objects) obj.material = reference
    active.forEach((h) => h.release())
    active = leases
    selected = key
  }
  function frame(i, t, orbit = 0, flat = false) {
    const [name, angle, key, power, sky, ambient] = lights[i]
    dir.fromArray(angle).normalize()
    light.sun.color.set(key)
    light.sun.intensity = power
    light.hemisphere.color.set(sky)
    light.hemisphere.intensity = ambient
    if (i !== currentLight) {
      light.invalidate()
      currentLight = i
    }
    const w = flat ? 512 : 456,
      h = flat ? 512 : 552
    if (gl.domElement.width !== w) gl.setDrawingBufferSize(w, h, 1)
    cam.aspect = w / h
    cam.updateProjectionMatrix()
    const z = flat ? 1.75 / (2 * Math.tan((cam.fov * Math.PI) / 360)) : 1.8 + 4.65 * t
    const offset = flat ? 0 : orbit * (0.44 + t * 0.92)
    cam.position.set(offset, flat ? 0 : 0.07 + 0.42 * t, z)
    cam.lookAt(0, 0, 0)
    cam.updateMatrixWorld()
    const ctx = $('out').getContext('2d')
    ctx.fillStyle = '#111517'
    ctx.fillRect(0, 0, 1440, 810)
    function label(text, x, y, size, color = '#efece5', weight = 500) {
      ctx.font = weight + ' ' + size + 'px sans-serif'
      ctx.fillStyle = color
      ctx.fillText(text, x, y)
    }
    label('TRAVESSIA     /     MATERIAIS     02', 28, 42, 18, '#e2ba80', 700)
    label(names[selected], 26, 103, 44)
    label(
      'Luz ' + name.toLowerCase() + '    /    ' + z.toFixed(2).replace('.', ',') + ' m',
      1100,
      91,
      23,
    )
    const stone = selected === 'rock' || selected === 'ashlar'
    const titles = stone
      ? ['Original da Divina', 'Piloto v1', 'Detalhe multiescala']
      : ['Base v1', 'Detalhe multiescala']
    const materials = flat
      ? [flat === 'original' ? reference : flat === 'pilot' ? active[0].material : active[1].material]
      : stone
        ? [reference, ...active.map((a) => a.material)]
        : active.map((a) => a.material)
    const metrics = []
    for (const [j, mat] of materials.entries()) {
      for (const m of objects) {
        m.material = mat
        m.castShadow = !mat.transparent
      }
      light.invalidate()
      display.post?.reset()
      gl.info.reset()
      display.render(scene)
      const x = (stone ? 26 : 259) + 466 * j
      ctx.drawImage(gl.domElement, x, 178)
      label(titles[j], x, 155, 22, mat === active[1].material ? '#efc384' : '#d2d6d6')
      metrics.push({ calls: gl.info.render.calls, ...gl.info.memory, programs: gl.info.programs.length })
    }
    label(
      '512²   /   mapas procedurais      •      seed ' + recipes[selected].seed,
      28,
      780,
      19,
      '#adb6ba',
    )
    label(
      display.postprocessing ? 'HDR    /    exposição automática' : 'Exposição fixa    /    1,10',
      1092,
      780,
      19,
      '#adb6ba',
    )
    if (gl.getContext().getError()) throw Error('Erro WebGL')
    return { light: i, t, orbit, selected, hdr: display.postprocessing, pool: pool.stats, metrics }
  }
  function sample(id, i) {
    prepare(['original', 'pilot'].includes(id) ? 'rock' : id)
    const info = frame(i, 0, 0, id)
    const c = document.createElement('canvas')
    c.width = c.height = 512
    c.getContext('2d').drawImage(gl.domElement, 0, 0)
    return { url: c.toDataURL(), info }
  }
  function update() {
    const id = $('surface-choice').value
    prepare(id)
    const info = frame($('light').selectedIndex, +$('view').value, 0.4)
    $('state').textContent =
      'Mapas no pool · ' +
      (info.pool.bytes / 1048576).toFixed(2) +
      ' MiB     /     ' +
      info.metrics.at(-1).calls +
      ' chamadas no último desenho'
    $('recipe').textContent = JSON.stringify(recipes[id], null, 2)
  }
  for (const [key, title] of Object.entries(names)) $('surface-choice').add(new Option(title, key))
  for (const id of ['surface-choice', 'view', 'light']) $(id).onchange = update
  $('hdr').onclick = () => {
    const hdr = display.setPostprocessing(!display.postprocessing)
    $('hdr').textContent = hdr ? 'Voltar à exposição fixa' : 'Inspecionar em HDR'
    update()
  }
  $('save').onclick = () => {
    const el = document.createElement('a')
    el.href = URL.createObjectURL(new Blob([$('recipe').textContent], { type: 'application/json' }))
    el.download = selected + '.json'
    el.click()
    setTimeout(() => URL.revokeObjectURL(el.href), 1000)
  }
  function dispose() {
    light.dispose()
    for (const o of scene.children) if (o.isMesh) o.geometry.dispose()
    reference.dispose()
    refMap.dispose()
    neutral.dispose()
    pool.dispose()
    display.dispose()
    return pool.stats
  }
  update()
  window.study = { frame, prepare, sample, dispose, names }
  addEventListener('pagehide', (e) => {
    if (!e.persisted) dispose()
  })
}
start().catch((error) => {
  $('state').textContent = error.message
  throw error
})
