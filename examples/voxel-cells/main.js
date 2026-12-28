import * as T from '@travessia/engine/three'
import { Display } from '@travessia/engine/graphics'
import { createVoxelScene, createVoxelField } from '@travessia/engine/voxel-world'
import { prepareCharacters, characterWorld } from '@travessia/engine/character-controller'
import { createTerrainPortGroup, rigidWorld } from '@travessia/engine/rigid-bodies'
import { createVoxelEditAdmission } from '@travessia/engine/voxel-edit-admission'
import { surfacePool } from '@travessia/engine/pbr-surfaces'
import { blendTerrain } from './surface.js'
import { recipe, terrain } from './terrain.js'

const $ = (id) => document.getElementById(id)
const canvas = document.querySelector('canvas')
const message = (s) => {
  $('message').textContent = s
}
const names = { 'dry-loam': 'Solo seco', 'river-sand': 'Areia de rio', 'fractured-scree': 'Rocha fraturada' }
const seam = [16, 8, 8],
  roof = [12, 7, 8],
  destination = [13, 8, 8]
const vec = (p) => new T.Vector3(...p)
const same = (p, q) => p.every((x, i) => x === q[i])
const fmt = (n) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 })
const clamp = (n, a, b) => Math.min(b, Math.max(a, n))
const size = terrain.cellSize
const valid = (p) => p.every((n, i) => n >= 1 && n < terrain.chunks[i] * 8)
const phases = {
  whole: { p: [0, 1.8, 0], yaw: 1.08, pitch: 0.397, r: 24.2 },
  seam: { p: [1.3, 4, 0], yaw: 0.32, pitch: 1.03, r: 5.2 },
  roof: { p: [0, 3.7, 0], yaw: 0.24, pitch: 1.2, r: 4.4 },
}
const storageKey = (mode) => 'travessia.example.cedro.' + mode + '.v1'
const instructions = 'Toque no terreno para selecionar. Arraste para girar.'
const proof = new URLSearchParams(location.search).has('proof')

async function boot() {
  await prepareCharacters()
  const display = new Display(canvas, { fov: 34, quality: 1, near: 0.025, far: 160, motion: false })
  const gl = display.gl,
    cam = display.cam,
    scene = new T.Scene()
  gl.shadowMap.enabled = true
  gl.shadowMap.autoUpdate = false
  gl.setClearColor(0x162328, 0)
  canvas.style.background = 'radial-gradient(ellipse at 51% 40%,#394c50 0%,#1e3036 54%,#111c22 100%)'
  const light = new T.DirectionalLight(0xffeed4, 2.15)
  light.position.set(7, 13, -5)
  light.castShadow = true
  Object.assign(light.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.1, far: 36 })
  light.shadow.camera.updateProjectionMatrix()
  light.shadow.mapSize.set(1536, 1536)
  light.shadow.bias = -0.00015
  light.shadow.normalBias = 0.014
  const fill = new T.DirectionalLight(0xffe6bd, 1.05)
  fill.position.set(8, 6, 11)
  const rim = new T.DirectionalLight(0xcceaff, 1.65)
  rim.position.set(-8, 5, -6)
  const torch = new T.PointLight(0xffbb72, 4, 6)
  torch.position.set(4.55, 1.96, 0.25)
  scene.add(light, fill, rim, new T.HemisphereLight(0xe7f6ff, 0xbbafa5, 0.96), torch)
  const ground = new T.Mesh(new T.PlaneGeometry(100, 100), new T.ShadowMaterial({ opacity: 0.38 }))
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.22
  ground.receiveShadow = true
  scene.add(ground)
  const cube = new T.BoxGeometry(size, size, size)
  const highlight = new T.LineSegments(
    new T.EdgesGeometry(cube),
    new T.LineBasicMaterial({
      color: 0xbaf398,
      depthTest: false,
      transparent: true,
      opacity: 0.97,
    }),
  )
  highlight.renderOrder = 10
  const tint = new T.Mesh(
    cube,
    new T.MeshBasicMaterial({
      color: 0xaaff80,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
      depthTest: false,
    }),
  )
  tint.renderOrder = 9
  highlight.add(tint)
  scene.add(highlight)
  const ray = new T.Raycaster(),
    pointer = new T.Vector2()
  const datum = { step: 0.5, resolution: 24, height: () => 0 },
    options = { streamedTerrain: true, terrainOcclusion: true }
  const kcc = characterWorld(datum, options),
    rigid = rigidWorld(datum, options)
  const physics = createTerrainPortGroup([kcc, rigid]),
    pool = surfacePool()
  let player = null,
    world,
    group,
    mode = 'B',
    selection = seam,
    legacyFill = false
  const session = { A: null, B: null }
  const camera = { ...phases.whole },
    pivot = vec(camera.p)
  let activeView = 'whole',
    motion = null,
    pending = true,
    last = performance.now(),
    accumulator = 0
  const admitEdit = createVoxelEditAdmission({ actors: () => (player ? [player] : []), rigidWorld: rigid })
  const current = () => (mode === 'A' ? terrain : recipe)
  const cargo = () => world.cells?.carried()[0]
  const occupied = (p) => (mode === 'B' ? world.cells.read(p).occupied : legacy.sample(...p)[0] > 0)
  let legacy = null,
    blend = null
  function mount(snapshot) {
    const check = createVoxelField(current(), snapshot)
    blend?.dispose()
    world?.dispose()
    legacy = mode === 'A' ? check : null
    world = createVoxelScene({
      recipe: current(),
      snapshot,
      scene,
      physics,
      pool,
      admitEdit,
      quality: 0,
      homogeneousTerrainMaterials: true,
    })
    group = scene.getObjectByName('VoxelWorld')
    blend = blendTerrain(group, world, size)
    blend.update(world.cells ?? legacy)
    gl.shadowMap.needsUpdate = true
    legacyFill = false
    selection = cargo()?.from ?? seam
    refresh()
  }
  function refresh() {
    pending = true
    const c = cargo(),
      discrete = mode === 'B',
      insert = !!c || legacyFill
    const row = discrete ? world.cells.read(selection) : null
    const mat =
      c?.material ??
      row?.material ??
      (occupied(selection) ? terrain.materials[legacy?.sample(...selection)[1]] : null)
    const validTarget = occupied(selection) === !insert
    $('a').classList.toggle('selected', !discrete)
    $('b').classList.toggle('selected', discrete)
    $('return').hidden = !discrete
    $('return').disabled = !c || !!player
    $('target').textContent = discrete ? 'Outro local' : legacyFill ? 'Escavar' : 'Preencher'
    $('target').disabled = !!player || (discrete && !c)
    $('primary').disabled = !!player || !validTarget
    $('primary').textContent = discrete ? (c ? 'Depositar' : 'Retirar') : legacyFill ? 'Preencher' : 'Escavar'
    $('open').disabled = !!player
    $('caption').textContent = c ? 'Em mãos · ' + names[c.material] : (names[mat] ?? 'Célula vazia')
    $('detail').textContent = discrete
      ? c || row.occupied
        ? fmt((c ?? row).volumeM3) + ' m³   ·   ' + fmt((c ?? row).massKg) + ' kg   ·   0,5 m'
        : 'Selecione matéria para retirar'
      : 'Pincel esférico   ·   raio de 0,5 m'
    $('status').innerHTML =
      '<b>Seed ' +
      terrain.seed +
      '</b><br>Revisão ' +
      world.revision +
      '  ·  ' +
      fmt(world.stats.triangles) +
      ' tri'
    $('tag').textContent = selection.join(' · ')
    $('tag').classList.toggle('carry', !!c)
    highlight.material.color.setHex(c ? 0xffce82 : 0xbaf398)
    tint.material.color.copy(highlight.material.color)
    highlight.position.copy(vec(world.position(...selection)))
    highlight.visible = !player
    for (const id of ['whole', 'seam', 'roof', 'walk']) $(id).classList.toggle('selected', activeView === id)
  }
  function draw() {
    const scale = Math.max(1, (1.04 + 0.18 * clamp((camera.r - 5) / 13, 0, 1)) / cam.aspect)
    if (player) {
      cam.position.set(player.x, player.y + 1.34, player.z)
      cam.lookAt(player.x - 4, player.y + 1.28, player.z)
      torch.position.copy(cam.position)
    } else {
      const r = camera.r * scale
      cam.position.setFromSphericalCoords(r, Math.PI / 2 - camera.pitch, camera.yaw).add(pivot)
      cam.lookAt(pivot)
      torch.position.set(4.55, 1.96, 0.25)
    }
    cam.updateMatrixWorld()
    const pin = highlight.position.clone()
    pin.y += size * 1.26
    pin.project(cam)
    const x = ((pin.x + 1) * innerWidth) / 2,
      y = ((1 - pin.y) * innerHeight) / 2
    $('tag').hidden = !!player || Math.abs(pin.x) > 0.9 || pin.z > 1 || y < 82 || y > innerHeight - 110
    $('tag').style.left = x + 'px'
    $('tag').style.top = y - 6 + 'px'
    display.render(scene)
    pending = false
  }
  function focus(key, instant = false) {
    player = null
    activeView = key
    if (key === 'walk') {
      player = { x: 4.45, y: 0.92, z: 0, vy: 0, r: 0.29, height: 1.8, vx: 0, vz: 0, grounded: false }
      for (let i = 0; i < 50; i++) kcc.step(player, 1 / 60, { dx: 0, dz: 0 })
      motion = null
      accumulator = 0
      message('Percurso com colisão Rapier. Toque no cubo para voltar.')
    } else {
      if (key === 'seam') selection = seam
      if (key === 'roof') selection = roof
      if (key === 'whole') message(instructions)
      if (key === 'seam') message('Oito regiões se encontram nesta célula.')
      if (key === 'roof')
        message(
          cargo()
            ? 'Devolva a matéria antes de escavar o teto.'
            : 'Retire a camada fina para abrir uma passagem até a gruta.',
        )
      const next = phases[key]
      motion = { t: performance.now(), start: { ...camera }, point: pivot.clone(), next }
      if (instant) {
        Object.assign(camera, next)
        pivot.fromArray(next.p)
        motion = null
      }
    }
    refresh()
  }
  function change(toOrigin = false) {
    if (player) return
    const c = cargo(),
      center = toOrigin && c ? c.from : selection
    const cmd = {
      mode: c || legacyFill ? 'fill' : 'dig',
      revision: world.revision,
      center,
      workBudget: 1e6,
      ...(mode === 'A' ? { radius: 1, material: 0 } : c ? { ticket: c.ticket } : {}),
    }
    let r
    try {
      r = world.edit(cmd)
    } catch (error) {
      if (world.failed) throw error
      message('Esta posição não está disponível. Escolha outra célula.')
      return
    }
    if (r.status !== 'committed') {
      message('Operação recusada. O terreno foi preservado.')
      return
    }
    gl.shadowMap.needsUpdate = true
    selection = center
    if (mode === 'A') legacy = createVoxelField(terrain, world.snapshot())
    blend.update(world.cells ?? legacy)
    if (mode === 'A') {
      message('Pincel atual · ' + r.changed + ' amostras alteradas.')
    } else if (!c) {
      message('Matéria retirada. Devolva ou escolha onde depositar.')
    } else if (same(center, c.from)) {
      const original = world.snapshot().deltas.length === 0
      message(
        original
          ? 'Terreno original recuperado · nenhuma alteração restante.'
          : 'Matéria devolvida à célula de retirada.',
      )
    } else {
      message(fmt(c.massKg) + ' kg transferidos. A origem ficou vazia.')
    }
    refresh()
  }
  function suggest() {
    if (mode === 'A') {
      legacyFill = !legacyFill
      message(legacyFill ? 'Toque acima da superfície para preencher.' : 'Toque na superfície para escavar.')
    } else {
      const c = cargo()
      if (!c) return
      const candidates = [destination, [18, 10, 10], [8, 11, 8], [11, 9, 9], seam]
      for (let z = 2; z < 15; z++)
        for (let x = 2; x < 23; x++) for (let y = 11; y >= 6; y--) candidates.push([x, y, z])
      const p = candidates.find((q) => !same(c.from, q) && !occupied(q) && occupied([q[0], q[1] - 1, q[2]]))
      if (!p) {
        message('Escolha uma posição livre.')
        return
      }
      selection = p
      if (!same(p, destination)) {
        activeView = 'whole'
        motion = null
        Object.assign(camera, phases.whole)
        pivot.fromArray(camera.p)
      }
      message('Destino livre. Deposite aqui ou toque em outro ponto.')
    }
    refresh()
  }
  function choose(x, y) {
    if (player) return
    pointer.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2)
    ray.setFromCamera(pointer, cam)
    const hit = ray.intersectObjects(group.children, false)[0]
    if (!hit) {
      message('Toque em uma parte visível do terreno.')
      return
    }
    const insert = !!cargo() || legacyFill
    const seed = world.lattice(...hit.point.toArray()),
      candidates = []
    const aim = hit.point.clone().addScaledVector(hit.face.normal, (insert ? 1 : -1) * size * 0.28)
    for (let x = -1; x <= 1; x++)
      for (let y = -1; y <= 1; y++)
        for (let z = -1; z <= 1; z++) {
          const p = [seed[0] + x, seed[1] + y, seed[2] + z]
          if (!valid(p) || occupied(p) === insert) continue
          const center = vec(world.position(...p))
          if (center.distanceTo(hit.point) <= size * 1.35)
            candidates.push({ p, d: center.distanceToSquared(aim) })
        }
    candidates.sort((a, b) => a.d - b.d)
    if (!candidates.length) {
      message('Borda protegida. Escolha outro ponto.')
      return
    }
    selection = candidates[0].p
    message(insert ? 'Posição livre para receber matéria.' : 'Célula selecionada · ' + selection.join(', '))
    refresh()
  }
  function store() {
    try {
      const value = JSON.stringify(world.snapshot())
      localStorage.setItem(storageKey(mode), value)
      if (localStorage.getItem(storageKey(mode)) !== value) throw Error('storage')
      message(
        'Revisão ' + world.revision + ' salva' + (cargo() ? ' com matéria em mãos.' : ' neste navegador.'),
      )
    } catch {
      message('O navegador bloqueou a gravação. A sessão continua em memória.')
    }
  }
  function reopen() {
    try {
      const s = localStorage.getItem(storageKey(mode))
      if (!s) {
        message('Salve este modo antes de reabrir.')
        return
      }
      const saved = JSON.parse(s)
      createVoxelField(current(), saved)
      mount(saved)
      message('Revisão ' + world.revision + ' reaberta' + (cargo() ? ' com matéria em mãos.' : '.'))
    } catch (error) {
      if (world.failed) throw error
      message('Gravação indisponível ou incompatível.')
    }
  }
  function switchMode(next) {
    if (next === mode) return
    if (player) focus('whole', true)
    const p = selection
    session[mode] = world.snapshot()
    mode = next
    mount(session[mode])
    if (!cargo()) selection = p
    message(mode === 'A' ? 'Campo atual · pincel esférico.' : 'Células · matéria transportável.')
    refresh()
  }
  function zoom(factor) {
    if (player) return
    motion = null
    camera.r = clamp(camera.r * factor, 2.3, 31)
    pending = true
  }
  function resize() {
    display.resize()
    pending = true
  }
  addEventListener('resize', resize)
  const pointers = new Map()
  let gesture = null
  const pinch = () => {
    const [a, b] = [...pointers.values()]
    return Math.max(4, Math.hypot(a.x - b.x, a.y - b.y))
  }
  canvas.onpointerdown = (e) => {
    if (player) return
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    gesture = { x: e.clientX, y: e.clientY, drag: pointers.size > 1 }
    motion = null
  }
  canvas.onpointermove = (e) => {
    const a = pointers.get(e.pointerId)
    if (!a || !gesture) return
    const old = pointers.size === 2 ? pinch() : null
    const dx = e.clientX - a.x,
      dy = e.clientY - a.y
    Object.assign(a, { x: e.clientX, y: e.clientY })
    if (old) {
      zoom(old / pinch())
      return
    }
    if (Math.hypot(a.x - gesture.x, a.y - gesture.y) > 4) gesture.drag = true
    if (gesture.drag) {
      camera.yaw -= dx * 0.008
      camera.pitch = clamp(camera.pitch + dy * 0.006, -0.08, 1.51)
      pending = true
    }
  }
  canvas.onpointerup = (e) => {
    if (gesture && !gesture.drag) choose(e.clientX, e.clientY)
    pointers.delete(e.pointerId)
    if (!pointers.size) gesture = null
  }
  canvas.onpointercancel = (e) => {
    pointers.delete(e.pointerId)
    gesture = null
  }
  canvas.onwheel = (e) => {
    e.preventDefault()
    zoom(Math.exp(e.deltaY * 0.001))
  }
  const actions = {
    primary: () => change(),
    return: () => change(true),
    target: suggest,
    save: store,
    open: reopen,
    a: () => switchMode('A'),
    b: () => switchMode('B'),
    plus: () => zoom(0.8),
    minus: () => zoom(1.25),
    help: () => document.querySelector('dialog').showModal(),
    close: () => document.querySelector('dialog').close(),
  }
  const views = ['whole', 'seam', 'roof', 'walk']
  for (const id of views) actions[id] = () => focus(id)
  for (const [id, fn] of Object.entries(actions)) $(id).onclick = fn
  addEventListener('keydown', (e) => {
    if (e.repeat || document.querySelector('dialog').open) return
    const k =
      views[Number(e.key) - 1] ??
      { r: 'return', e: 'primary', t: 'target', '+': 'plus', '-': 'minus' }[e.key.toLowerCase()]
    if (k) $(k).click()
  })
  function stepWalk() {
    kcc.step(player, 1 / 60, { dx: -0.031, dz: 0 })
    if (player.x < -4.6 || player.y < 0) focus('whole', true)
    pending = true
  }
  function frame(now) {
    if (motion) {
      const t = clamp((now - motion.t) / 730, 0, 1),
        u = t * t * (3 - 2 * t)
      for (const k of ['yaw', 'pitch', 'r']) camera[k] = T.MathUtils.lerp(motion.start[k], motion.next[k], u)
      pivot.copy(motion.point).lerp(vec(motion.next.p), u)
      if (t === 1) motion = null
      pending = true
    }
    if (player && !manual) {
      accumulator += Math.min(0.1, (now - last) / 1000)
      while (accumulator >= 1 / 60 && player) {
        stepWalk()
        accumulator -= 1 / 60
      }
    }
    last = now
    if (pending) draw()
    requestAnimationFrame(frame)
  }
  let manual = false
  mount(null)
  focus('whole', true)
  draw()
  if (proof)
    window.cedro = {
      state: () => ({
        mode,
        selection,
        stats: world.stats,
        snapshot: world.snapshot(),
        cargo: cargo() ?? null,
        glError: gl.getContext().getError(),
        drawCalls: gl.info.render.calls,
        player,
        colliders: physics.terrainCount,
        camera: cam.position.toArray(),
        moving: !!motion,
      }),
      // Camera/timing only. All material operations use the visible controls.
      view(from, to, t, angle = 0) {
        manual = true
        motion = null
        if (player) throw Error('Walk in progress')
        for (const k of ['yaw', 'pitch', 'r']) camera[k] = T.MathUtils.lerp(phases[from][k], phases[to][k], t)
        camera.yaw += angle
        pivot.fromArray(phases[from].p).lerp(vec(phases[to].p), t)
        draw()
      },
      walk(ticks) {
        for (let i = 0; i < ticks && player; i++) stepWalk()
        draw()
      },
    }
  $('load').hidden = true
  requestAnimationFrame(frame)
}
boot().catch((error) => {
  console.error(error)
  $('load').textContent = 'Não foi possível iniciar. Use um navegador com WebGL 2.'
})
