import { gameSpec } from '../game.js'
import * as T from '@travessia/engine/three'
import { Display, followCamera, sceneLighting, updateSceneAtmosphere } from '@travessia/engine/graphics'
import { worldStream, random, monitor, dist } from '@travessia/engine'
import { green, barriers } from './city.js'
import { cityPeople } from './people.js'

const cube = new T.BoxGeometry(),
  dummy = new T.Object3D(),
  tint = new T.Color()
const roofShape = new T.CylinderGeometry(0.12, Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4)
const matte = new T.MeshLambertMaterial(),
  glow = new T.MeshBasicMaterial()
function batch(parent, material, capacity, still = false, geometry = cube) {
  const mesh = new T.InstancedMesh(geometry, material, capacity)
  mesh.count = 0
  mesh.frustumCulled = still
  mesh.castShadow = mesh.receiveShadow = material !== glow
  mesh.userData.staticShadow = still
  parent.add(mesh)
  function box(x, y, z, w, h, d, color, yaw = 0) {
    dummy.position.set(x, y, z)
    if (typeof yaw === 'number') dummy.rotation.set(0, yaw, 0)
    else dummy.quaternion.copy(yaw)
    dummy.scale.set(w, h, d)
    dummy.updateMatrix()
    mesh.setMatrixAt(mesh.count, dummy.matrix)
    mesh.setColorAt(mesh.count++, tint.set(color))
  }
  box.mesh = mesh
  return box
}
function facade() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d'),
    rng = random(45)
  ctx.fillStyle = '#fff4e5'
  ctx.fillRect(0, 0, 256, 256)
  for (let j = 0; j < 8; j++)
    for (let i = 0; i < 6; i++) {
      const x = i * 42 + 9,
        y = j * 32 + 5
      ctx.fillStyle = rng() < 0.24 ? '#ffce79' : '#29445b'
      ctx.fillRect(x, y, 29, 20)
      ctx.fillStyle = '#ffffff55'
      ctx.fillRect(x, y, 29, 4)
      ctx.fillRect(x + 12, y, 2, 20)
    }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = map.wrapT = T.RepeatWrapping
  const material = new T.MeshLambertMaterial({ map, emissiveMap: map, emissive: 0x242022 })
  // Keep one row of windows per storey regardless of the lot dimensions.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_vertex>',
      `
      #include <uv_vertex>
      vec2 repeatCount = vec2(round(length(instanceMatrix[0].xyz)/4.0)/6.0,
                              round(length(instanceMatrix[1].xyz)/3.3)/8.0);
      vMapUv *= repeatCount;
      vEmissiveMapUv *= repeatCount;
    `,
    )
  }
  return material
}

export async function view(s, canvas, map) {
  const scene = new T.Scene()
  const seed = map.seed
  const ground = map.height
  const people = await cityPeople(scene, ground)
  const display = Display.forGame(canvas, gameSpec),
    cam = display.cam
  const sky = {
    starDir: { value: new T.Vector3(-0.45, 0.85, 0.32).normalize() },
    rain: { value: 0 },
  }
  const { rig: light, rain } = sceneLighting(scene, gameSpec.visuals, { sky })
  const camera = followCamera(cam, gameSpec.camera)
  const pavement = document.createElement('canvas')
  pavement.width = pavement.height = 1024
  const ctx = pavement.getContext('2d')
  ctx.scale(10.24, 10.24)
  ctx.fillStyle = '#424753'
  ctx.fillRect(0, 0, 100, 100)
  ctx.fillStyle = '#d1c8b8'
  ctx.fillRect(7, 7, 86, 86)
  ctx.fillStyle = '#aaa69d'
  for (let i = 7; i < 94; i += 2) {
    ctx.fillRect(i, 7, 0.04, 86)
    ctx.fillRect(7, i, 86, 0.04)
  }
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = '#ffcf6a'
    for (const edge of [0, 100]) {
      ctx.fillRect(12 + i * 8, edge - 0.09, 4, 0.18)
      ctx.fillRect(edge - 0.09, 12 + i * 8, 0.18, 4)
    }
    ctx.fillStyle = '#f6edde'
    for (const side of [8, 90]) {
      const offset = (i < 5 ? 0 : 90) + i + 0.18
      ctx.fillRect(offset, side, 0.64, 2)
      ctx.fillRect(side, offset, 2, 0.64)
    }
  }
  const asphalt = new T.CanvasTexture(pavement)
  asphalt.colorSpace = T.SRGBColorSpace
  asphalt.anisotropy = 8
  const road = new T.MeshPhongMaterial({ map: asphalt, transparent: true, shininess: 26 })
  const windows = facade()
  let buildMs = 0,
    loaded = 0,
    removed = 0,
    totalBuildMs = 0
  function sectorChanged(x, z) {
    display.probes?.invalidate(new T.Box3(
      new T.Vector3(x, -Infinity, z), new T.Vector3(x + 100, Infinity, z + 100),
    ))
  }
  const stream = worldStream({
    seed,
    size: 100,
    radius: 2,
    budget: 2,
    loadSector(key, { x, z, seed }) {
      const start = performance.now()
      if (x < -5 || x >= 5 || z < -5 || z >= 5) return null
      const group = new T.Group(),
        rng = random(seed + 32)
      const roof = batch(group, matte, 9, true, roofShape)
      const structure = batch(group, matte, 340, true),
        block = batch(group, windows, 9, true)
      const ox = x * 100,
        oz = z * 100,
        zone = Number(x >= 0) + 2 * Number(z >= 0)
      const palette = [
        ['#fbaf86', '#eb7958'],
        ['#90ccdf', '#91a5ca'],
        ['#8dc5a0', '#f2d3a0'],
        ['#fdc76d', '#e78a67'],
      ][zone]
      const tile = new T.PlaneGeometry(100, 100, 50, 50).rotateX(-Math.PI / 2)
      const pos = tile.attributes.position
      for (let i = 0; i < pos.count; i++)
        pos.setY(i, ground(ox + 50 + pos.getX(i), oz + 50 + pos.getZ(i)))
      tile.computeVertexNormals()
      const street = new T.Mesh(tile, road)
      street.position.set(ox + 50, 0, oz + 50)
      street.receiveShadow = true
      street.renderOrder = -1
      group.add(street)
      for (const { footing: f, floors, east, west, north, south } of map.lots.get(key)) {
        const { x: u, z: v, width: w, level: y } = f
        const h = floors * 3.3
        const color = palette[rng() < 0.5 ? 1 : 0]
        structure(u, f.y, v, w, f.height, w, 0x79736e)
        block(u, y + h / 2, v, w - 0.08, h, w - 0.08, color)
        structure(u, y + h, v, w, 0.55, w, 0x484d54)
        if (floors <= 3) {
          roof(u, y + h + 1.65, v, w, 3.2, w, zone === 2 ? 0x984b36 : 0x66464a)
          structure(u + w * 0.22, y + h + 1.7, v, 1, 3.5, 1.1, 0x964f40)
        } else structure(u, y + h + 1, v, 9, 2, 7, 0x909090)
        for (const side of [-1, 1]) {
          const edge = (w / 2 + 0.18) * side
          for (const alongX of [true, false]) {
            if (alongX ? !(side < 0 ? north : south) : !(side < 0 ? west : east)) continue
            function front(offset, up, out, length, height, depth, finish) {
              const a = edge + out * side
              structure(
                u + (alongX ? offset : a),
                y + up,
                v + (alongX ? a : offset),
                alongX ? length : depth,
                height,
                alongX ? depth : length,
                finish,
              )
            }
            front(0, 1.55, 0, w - 0.5, 3.1, 0.5, 0x233b49)
            front(0, 3.2, 0.45, w, 0.24, 1.8, color)
            for (let k = 1; k < w; k += 4) front(k - w / 2, 1.5, 0.26, 0.24, 3, 0.26, 0xd4c9af)
            front(0, 1.3, 0.3, 2.5, 2.6, 0.18, 0x654233)
            front(0, 1.6, 0.42, 1.9, 1.4, 0.09, 0x78a9ad)
            const reach = (w / 2 + 1.4) * side
            const rise = y - ground(u + (alongX ? 0 : reach), v + (alongX ? reach : 0))
            const steps = Math.min(6, Math.max(1, Math.ceil(rise / 0.19)))
            for (let k = 0; k < steps; k++) {
              const top = (-k * Math.max(0, rise)) / steps
              const bottom = Math.min(top - 0.14, -rise - 0.25, -f.height)
              front(0, (top + bottom) / 2, 0.5 + k * 0.29, 3, top - bottom, 0.31, 0xc4b9a9)
            }
          }
        }
      }
      function box(x, y, z, ...rest) {
        structure(x, y + ground(x, z), z, ...rest)
      }
      for (const k of [20, 40, 60, 80]) {
        for (const [u, v] of [
          [ox + 7.6, oz + k],
          [ox + k, oz + 92.4],
        ]) {
          box(u, 1.7, v, 0.32, 3.4, 0.32, 0x594334)
          box(u, 4, v, 3, 3.5, 3, zone === 2 ? 0x449c67 : 0x458779, 0.3)
          box(u, 5.8, v, 2, 1.6, 2, 0x7db663, 0.3)
        }
      }
      for (const a of [-1, 1])
        for (const b of [-1, 1]) {
          box(ox + a * 7.5, 2, oz + b * 7.5, 0.16, 4, 0.16, 0x252839)
          box(ox + a * 7.5, 4, oz + b * 7.5, 0.74, 1.65, 0.74, 0x191d26)
        }
      // Reflect only the facade batch under the translucent wet road.
      const mirror = block.mesh.clone()
      mirror.scale.y = -1
      for (let i = 0; i < block.mesh.count; i++) {
        block.mesh.getMatrixAt(i, dummy.matrix)
        const e = dummy.matrix.elements
        e[13] -= 2 * ground(e[12], e[14])
        mirror.setMatrixAt(i, dummy.matrix)
      }
      mirror.castShadow = mirror.receiveShadow = false
      mirror.userData.excludeProbes = true
      group.add(mirror)
      sectorChanged(ox, oz)
      scene.add(group)
      loaded++
      const cost = performance.now() - start
      buildMs += cost
      totalBuildMs += cost
      // The first visible blocks can arrive after the initial depth pass.
      if (Math.abs(s.hero.x - ox - 50) < 105 && Math.abs(s.hero.z - oz - 50) < 105)
        light.invalidate()
      return { group, mirror, ox, oz, tile }
    },
    unloadSector(key, cell) {
      if (!cell) return
      sectorChanged(cell.ox, cell.oz)
      removed++
      scene.remove(cell.group)
      cell.tile.dispose()
      for (const m of cell.group.children) if (m.isInstancedMesh) m.dispose()
    },
  })
  const solid = batch(scene, matte, 700),
    bulb = batch(scene, glow, 900)
  const beam = new T.SpotLight(0xffedbd, 0, 45, 0.48, 0.6, 1)
  scene.add(beam, beam.target)
  const ring = new T.Mesh(
    new T.TorusGeometry(2.8, 0.15, 6, 36),
    new T.MeshBasicMaterial({ color: 0xffcd49 }),
  )
  ring.rotation.x = Math.PI / 2
  scene.add(ring)
  for (const o of [ring, solid.mesh, bulb.mesh, beam]) o.userData.excludeProbes = true
  const driver = new T.Object3D()
  const wheel = new T.Mesh(
    new T.TorusGeometry(0.18, 0.018, 8, 32),
    new T.MeshLambertMaterial({ color: 0x202632 }),
  )
  wheel.position.set(0, -0.15, -0.48)
  driver.add(wheel)
  scene.add(driver)
  const orientation = new T.Quaternion(),
    slope = new T.Euler(),
    local = new T.Vector3()
  function auto(c, color) {
    const a = c.yaw,
      si = Math.sin(a),
      co = Math.cos(a)
    const front = ground(c.x + si * 1.27, c.z + co * 1.27)
    const rear = ground(c.x - si * 1.27, c.z - co * 1.27)
    const across = ground(c.x + co, c.z - si) - ground(c.x - co, c.z + si)
    orientation.setFromEuler(
      slope.set(Math.atan2(rear - front, 2.54), a, Math.atan2(across, 2), 'YXZ'),
    )
    function part(draw, x, y, z, w, h, d, col) {
      local.set(x, y, z).applyQuaternion(orientation)
      draw(c.x + local.x, local.y + (front + rear) / 2, c.z + local.z, w, h, d, col, orientation)
    }
    part(solid, 0, 0.68, 0, 1.92, 0.8, 4, color)
    part(solid, 0, 1.28, -0.17, 1.64, 0.55, 2.25, 0x233949)
    part(solid, 0, 1.6, -0.17, 1.7, 0.12, 2.3, color)
    for (const side of [-1, 1]) {
      for (const end of [-1, 1])
        part(solid, side * 0.91, 0.35, end * 1.27, 0.28, 0.7, 0.73, 0x19212e)
      part(bulb, side * 0.64, 0.8, 2, 0.45, 0.23, 0.06, 0xffedbd)
      part(bulb, side * 0.64, 0.8, -2, 0.45, 0.23, 0.06, 0xff432d)
    }
  }
  function render(first, look, pitch, dt) {
    const p = s.hero
    const distance = s.driving ? gameSpec.camera.vehicleDistance : gameSpec.camera.distance
    const outside = camera.update(dt, {
      body: p, eye: ground(p.x, p.z) + (s.driving ? 1.48 : gameSpec.character.eye + p.y + (p.support || 0)),
      yaw: Math.PI - p.yaw - look, pitch, third: !first, horizontal: true,
      distance, elevation: distance * gameSpec.camera.elevation,
      occupied: s.blocked, height: ground,
    })
    first = !outside
    stream.update(p)
    monitor.event('setores', {
      ativos: loaded - removed,
      fila: stream.backlog,
      carregados: loaded,
      removidos: removed,
      ms: buildMs,
      totalMs: totalBuildMs,
    })
    buildMs = 0
    monitor.mark('streaming')
    const weather = s.climate?.state
    const wet = s.rain,
      dark = s.night
    const far=(wet?125:195)-(weather?.fog??0)*100
    updateSceneAtmosphere(scene,{color:dark?0x182447:wet?0x94abb9:0xffdfba,near:Math.min(gameSpec.visuals.fog.near,far*.80),far,heightOrigin:ground(s.car.x,s.car.z),time:weather?.windTravel??s.time})
    display.gl.setClearColor(scene.fog.color)
    light.sun.intensity = dark ? 0.36 : wet ? 1.1 : 2.7
    light.hemisphere.intensity = dark ? 0.64 : 1.8
    windows.emissive.set(dark ? 0x574328 : 0x181818)
    sky.rain.value = weather?.rain ?? Number(wet)
    light.update(s.time)
    rain({ time: s.time, windTravel: s.time, wind: 1, rain: Number(wet), ...weather, day: Number(!dark) }, 0)
    road.opacity = wet ? 0.68 : 1
    beam.intensity = dark || wet ? 155 : 0
    const c = s.car
    beam.position.set(c.x + 2 * Math.sin(c.yaw), ground(c.x, c.z) + 1, c.z + 2 * Math.cos(c.yaw))
    beam.target.position.set(
      c.x + 17 * Math.sin(c.yaw),
      ground(c.x + 17 * Math.sin(c.yaw), c.z + 17 * Math.cos(c.yaw)),
      c.z + 17 * Math.cos(c.yaw),
    )
    solid.mesh.count = bulb.mesh.count = 0
    for (const cell of stream.values()) {
      if (!cell) continue
      cell.mirror.visible = wet
      for (const i of [-1, 1])
        for (const j of [-1, 1]) {
          const go = green(i !== j, s.time)
          bulb(
            cell.ox + i * 7.5,
            ground(cell.ox + i * 7.5, cell.oz + j * 7.5) + (go ? 3.6 : 4.4),
            cell.oz + j * 7.5,
            0.78,
            0.42,
            0.78,
            go ? 0x42ff98 : 0xff3824,
          )
        }
    }
    for (const b of barriers) {
      solid(b.x, ground(b.x, b.z) + 0.56, b.z, 3.2, 1.12, 1, 0xff6026)
      solid(b.x, ground(b.x, b.z) + 0.7, b.z, 3.24, 0.28, 1.04, 0xffffff)
    }
    const colors = [0xf47858, 0x40bfbb, 0xffc445, 0x4886ba, 0xe1ddd0]
    if (!(first && s.driving)) auto(c, 0xff632e)
    else
      solid(
        c.x + 1.45 * Math.sin(c.yaw),
        ground(c.x, c.z) + 0.91,
        c.z + 1.45 * Math.cos(c.yaw),
        1.85,
        0.16,
        1.1,
        0xff632e,
        c.yaw,
      )
    for (const b of s.cars) if (dist(b, p) < 158) auto(b, colors[b.id.id % 5])
    if (s.job === 1) auto(s.goal, 0xae54fd)
    ring.position.set(s.goal.x, ground(s.goal.x, s.goal.z) + 0.24, s.goal.z)
    for (const b of [solid, bulb]) {
      b.mesh.instanceMatrix.needsUpdate = true
      if (b.mesh.instanceColor) b.mesh.instanceColor.needsUpdate = true
    }
    monitor.mark('instâncias')
    cam.updateMatrixWorld()
    driver.visible = first && s.driving
    if (s.driving) {
      driver.position.set(c.x, ground(c.x, c.z) + 1.48, c.z)
      driver.rotation.y = c.yaw + Math.PI
      driver.updateMatrixWorld(true)
    }
    people.update(s, first, dt, s.driving ? driver : cam)
    monitor.event('humanosVisíveis', people.active + Number(!first && !s.driving))
    monitor.mark('animação humana')
    display.render(scene)
    if (display.probesEnabled)
      display.updateProbes(scene, { rain: Number(wet), day: Number(!dark) },
        new T.Vector3(p.x, ground(p.x, p.z) + 4.15, p.z))
  }
  return {
    display,
    render,
    stream,
    map,
    ...(__TEST__ ? { people, cam } : {}),
    resize: () => display.resize(),
    get cells() {
      return loaded - removed
    },
  }
}
