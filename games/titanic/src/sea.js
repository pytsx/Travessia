import { monitor } from '@travessia/engine'
import { passengers } from './survivors.js'
import * as T from '@travessia/engine/three'
import {
  Display,
  passFilter,
  wetFinish,
  surfaceEffects,
  rigidScenery,
  daylight,
  weather,
  atmosphereDome,
  volume,
  waveTexture,
  waterSurface,
  dispose,
} from '@travessia/engine/graphics'
import { random, sweepCamera, worldStream } from '@travessia/engine'
import { ocean, liner, ice, obstacles } from './voyage.js'
import { yard } from '../assets/yard.js'

function icebergs(scene) {
  const rnd = random(1912)
  const geo = new T.DodecahedronGeometry(1, 1)
  const rocks = new T.Group(),
    light = new T.Color('#dcffff'),
    dark = new T.Color('#295780')
  const mat = new T.MeshPhongMaterial({ flatShading: true, vertexColors: true, shininess: 45 })
  for (let j = 0; j < 4; j++) {
    const stone = geo.clone(),
      pos = stone.attributes.position,
      colors = []
    for (let k = 0; k < pos.count; k++) {
      const u = pos.getX(k),
        v = pos.getY(k),
        w = pos.getZ(k)
      const h = v * (0.85 + 0.32 * Math.cos(u * 5 + w * 7 + j))
      pos.setXYZ(k, u + 0.21 * v, h, w)
      colors.push(
        ...dark
          .clone()
          .lerp(light, Math.min(1, Math.max(0, h + 0.14)))
          .toArray(),
      )
    }
    stone.computeVertexNormals()
    stone.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    const part = new T.InstancedMesh(stone, mat, ice.length)
    part.castShadow = part.receiveShadow = true
    rocks.add(part)
  }
  const m = new T.Object3D()
  // Preserve the original random sequence and the four deformations per berg.
  for (const [i, { x, z, r }] of ice.entries()) {
    for (let j = 0; j < 4; j++) {
      const size = j ? r * 0.49 : r
      m.position.set(x + (j ? (rnd() - 0.5) * r : 0), -0.37, z + (j ? (rnd() - 0.5) * r : 0))
      m.rotation.y = rnd() * 6.28
      m.scale.set(size, size * (j ? 1.82 : 0.84), size)
      m.updateMatrix()
      rocks.children[j].setMatrixAt(i, m.matrix)
    }
  }
  scene.add(rocks)
  rigidScenery(scene, rocks)
}
// Only small, non-colliding drift ice streams. Navigation uses permanent bergs.
function driftIce(scene) {
  const stream = worldStream({
    size: 24,
    radius: 2,
    seed: 1912,
    loadSector(key, { x, z, seed, lod }) {
      const rand = random(seed),
        items = []
      for (const berg of ice) {
        if (Math.floor(berg.x / 24) !== x || Math.floor(berg.z / 24) !== z) continue
        for (let j = 0; j < (lod ? 4 : 12); j++) {
          const angle = rand() * 6.28,
            d = berg.r + 1 + rand() * 6
          items.push({
            x: berg.x + Math.cos(angle) * d,
            z: berg.z + Math.sin(angle) * d,
            r: 0.15 + rand() * 0.53,
            angle,
          })
        }
      }
      return items
    },
    sampleTerrain: (x, z, t, swell) => ocean.at(x, z, t, swell),
  })
  const mesh = new T.InstancedMesh(
    new T.DodecahedronGeometry(),
    new T.MeshStandardMaterial({ color: 0xa9d5e9, roughness: 0.32 }),
    ice.length * 12,
  )
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  mesh.userData.mirrorCull = passFilter(mesh)
  mesh.addEventListener('dispose', () => stream.dispose())
  scene.add(mesh)
  const o = new T.Object3D()
  return (boat, t, swell) => {
    stream.update(boat)
    mesh.count = 0
    for (const group of stream.values())
      for (const { x, z, r, angle } of group) {
        o.position.set(x, stream.sampleTerrain(x, z, t, swell), z)
        o.rotation.set(0.12 * Math.sin(t + angle), angle, 0.1 * Math.cos(t + angle))
        o.scale.set(r, r * 0.42, r * 0.8)
        o.updateMatrix()
        mesh.setMatrixAt(mesh.count++, o.matrix)
      }
    mesh.visible = mesh.count > 0
    mesh.instanceMatrix.needsUpdate = true
  }
}
export class Sea {
  constructor(canvas, game) {
    this.display = new Display(canvas, { quality: 1, far: 540 })
    const scene = (this.scene = new T.Scene())
    const a = yard()
    scene.fog = new T.FogExp2(0x183349, 0.0047)
    this.sky = atmosphereDome(scene, {
      clouds: volume(),
      pole: 0x030a20,
      horizon: 0x447696,
      glow: 0xe2f6ff,
      cloudDark: 0x080d1c,
      cloudLight: 0x305379,
      starDir: [0.045, 0.365, -1],
      night: 1,
      cover: 0.52,
      offset: 0.48,
    })
    const beam = (this.search = {
      position: new T.Vector3(),
      direction: new T.Vector3(),
      length: 89,
      spread: 0.06,
      power: 2.45,
    })
    this.moon = daylight(scene, {
      sky: this.sky.uniforms,
      quality: this.display.quality,
      span: 80,
      range: 120,
      color: 0xadcdff,
      intensity: 3.48,
      fill: 0xb1d6ff,
      ground: 0x577496,
      ambient: 1.05,
      strength: 0.158,
      beam,
    })
    const key = new T.DirectionalLight(0xffcf91, 0.82)
    key.position.set(1, 2, 5)
    scene.add(key)
    this.applyWeather = weather(scene, {
      sky: this.sky,
      rig: this.moon,
      quality: this.display.quality,
      fill: key,
      nightPalette: true,
      flashes: !matchMedia('(prefers-reduced-motion: reduce)').matches,
    })
    this.ship = a.ship()
    scene.add(this.ship)
    // The silhouette comes from the hull, decks, bridge and funnels. Exclude
    // sub-texel trim from the depth pass, while keeping it in both views.
    this.ship.traverse((o) => {
      if (o.isInstancedMesh && o.geometry.type === 'CylinderGeometry') {
        const m = new T.Matrix4()
        let maxRadius = 0
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, m)
          const e = m.elements
          maxRadius = Math.max(maxRadius, Math.hypot(e[0], e[1], e[2]))
        }
        if (maxRadius < 0.1) o.castShadow = false
      }
    })
    rigidScenery(scene, this.ship)
    a.glow(this.ship, '#e1f4ff', 38, 18.35, 7, 9, 0.98)
    this.smoke = []
    const rng = random(784)
    for (let k = 0; k < 3; k++)
      for (let j = 0; j < 11; j++) {
        const puff = a.glow(this.ship, '#273549', 0, 0, 0, 1)
        puff.material.blending = T.NormalBlending
        this.smoke.push({ puff, x: (k - 1.5) * 15.9 - 1.6, offset: j / 11, seed: rng() * 8 })
      }
    this.support = a.tender()
    this.support.rotation.y = Math.PI / 2
    this.support.position.set(-103, 0, 57)
    scene.add(this.support)
    rigidScenery(scene, this.support)
    this.lean = 0
    this.lastDraw = 0
    this.ready = false
    this.loaded = passengers(scene, a, game).then((update) => {
      this.passengers = update
      // Use a nearby swimmer to exercise the detailed rig before the first rescue.
      const p = game.survivors[0]
      const eye = this.display.cam.clone()
      eye.position.set(p.x, 1.9, p.z + 9)
      eye.lookAt(p.x, 0.35, p.z)
      this.boat.visible = true
      update({ ...game, boat: { ...game.boat, x: p.x, z: p.z + 9 } }, 0, this.boat, false)
      this.drift(game.boat, 0, game.climate.state.swell)
      this.display.prime(scene, eye)
      this.water.mesh.material.uniforms.mirrorActive.value = 0
      this.moon.invalidate()
      this.ready = true
    })
    this.signals = Array.from({ length: 3 }, () => ({
      position: new T.Vector3(),
      color: new T.Color(0, 0, 0),
    }))
    Object.assign(this, a.launch())
    scene.add(this.boat)
    const lamp = new T.PointLight(0xffad52, 1.68, 4)
    lamp.position.set(0.37, 1.44, -0.25)
    this.boat.add(lamp)
    const beams = (this.beams = Array.from({ length: 4 }, () => ({
      position: new T.Vector3(),
      color: new T.Color(2.6, 0.88, 0.17),
    })))
    const geo = new T.PlaneGeometry(650, 650, 192, 192)
    geo.rotateX(-Math.PI / 2)
    // Concentrate samples on the navigable patch, keep the horizon continuous.
    const p = geo.attributes.position
    const stretch = (x) => x * 0.09 + 1.38 * x * Math.pow(x / 325, 2)
    for (let i = 0; i < p.count; i++) p.setXYZ(i, stretch(p.getX(i)), 0, stretch(p.getZ(i)))
    geo.setAttribute('depth', new T.BufferAttribute(new Float32Array(p.count).fill(5), 1))
    this.water = waterSurface(scene, {
      geometry: geo,
      grid: { columns: geo.parameters.widthSegments, rows: geo.parameters.heightSegments },
      field: ocean,
      sky: this.sky.uniforms,
      deep: 0x021325,
      shallow: 0x347789,
      ripples: waveTexture(),
      follow: true,
      shore: ice,
      roughness: 0.32,
      current: [0.3, 0.12],
      lights: [
        ...beams,
        ...this.signals,
        { position: new T.Vector3(-103, 8, 57), color: new T.Color(0.14, 2.4, 1.5) },
      ],
    })
    // Share the planks and bands across all floating cargo.
    const plank = new T.BoxGeometry(0.77, 0.59, 0.69)
    const strap = new T.BoxGeometry(0.054, 0.605, 0.705)
    const oak = new T.MeshPhongMaterial({ color: 0x96603a })
    const iron = new T.MeshPhongMaterial({ color: 0x272833 })
    this.cargo = new T.InstancedMesh(plank, oak, game.debris.length)
    this.bands = new T.InstancedMesh(strap, iron, 2 * game.debris.length)
    for (const mesh of [this.cargo, this.bands]) mesh.userData.mirrorCull = passFilter(mesh)
    this.cargo.name = 'Carga à deriva'
    this.crate = new T.Object3D()
    this.cargo.frustumCulled = this.bands.frustumCulled = false
    scene.add(this.cargo, this.bands)
    const finishes = [oak, iron]
    this.boat.traverse((o) => {
      if (o.material?.isMeshPhongMaterial && o.material.map) finishes.push(o.material)
    })
    this.wet = wetFinish(...finishes)
    this.spray = surfaceEffects(scene)
    icebergs(scene)
    this.drift = driftIce(scene)
    this.drift(game.boat, 0, game.climate.state.swell)
  }
  draw(g, t, menu, look, third) {
    const cam = this.display.cam,
      b = g.boat
    const climate = g.climate.state
    this.applyWeather(climate)
    this.wet(g.environment.wet)
    this.spray(g.environment)
    this.drift(g.boat, t, climate.swell)
    monitor.mark('clima e gelo')
    if (menu) this.sky.animate(t)
    this.moon.uniforms.beamPower.value = this.search.power * (1 - 0.79 * climate.day)
    this.moon.update(t)
    this.ship.position.set(liner.x, -g.sinking * 6, liner.z)
    this.ship.rotation.z = -0.033 - g.sinking * 0.156
    this.ship.rotation.x = 0.027 + 0.009 * Math.sin(t * 0.3)
    this.ship.updateWorldMatrix(true, false)
    const search = this.search
    search.position.set(38, 18.35, 7).applyMatrix4(this.ship.matrixWorld)
    search.direction
      .set(-16 + Math.sin(t * 0.23) * 32, 0, 30 + 7 * Math.cos(t * 0.36))
      .sub(search.position)
      .normalize()
    for (let j = 0; j < 4; j++)
      this.beams[j].position.set((j - 1.5) * 20, 12, 7).applyMatrix4(this.ship.matrixWorld)
    for (const { puff, x, offset, seed } of this.smoke) {
      const life = (offset + t * 0.061) % 1
      puff.position.set(
        x - 24 * life * (1 + 0.35 * climate.storm),
        29 + life * 9 + Math.sin(seed + t) * life,
        life * 6,
      )
      puff.scale.setScalar(6 + life * 19)
      puff.material.opacity = 0.55 * (1 - life)
    }
    this.signals.forEach((light, i) => {
      const p = g.pending[i]
      if (p) light.color.setRGB(0.92 + 0.35 * Math.sin(t * 4), 0.035, 0.002)
      else light.color.setRGB(0, 0, 0)
      if (p) light.position.set(p.x, ocean.at(p.x, p.z, t, climate.swell) + 0.57, p.z)
    })
    this.support.position.y = ocean.at(-103, 57, t, climate.swell) * 0.42
    const s = Math.sin(b.yaw),
      c = Math.cos(b.yaw)

    this.boat.visible = !menu
    const { height, pitch, roll } = g.pose
    this.boat.position.set(b.x, height, b.z)
    this.boat.rotation.set(
      pitch + b.speed * 0.004,
      -b.yaw,
      roll - 0.006 * b.rudder * b.speed,
      'YXZ',
    )
    this.wheel.rotation.z = -b.rudder * 1.24
    this.boat.updateWorldMatrix(true, false)
    monitor.event('chuva', climate.rain)
    monitor.event('aBordo', g.people)
    monitor.mark('navio e lancha')
    const contacts = this.passengers?.(g, t, this.boat, menu) ?? []
    monitor.mark('personagens')
    for (let i = 0; i < g.debris.length; i++) {
      const item = g.debris[i],
        crate = this.crate
      const yaw = i * 1.92 + 0.08 * Math.sin(t + i)
      const { height, pitch, roll } = ocean.float(
        { x: item.x, z: item.z, yaw: -yaw },
        t,
        0.69,
        0.77,
        climate.swell,
      )
      crate.position.set(item.x, height + 0.067, item.z)
      crate.rotation.set(pitch, yaw, roll, 'YXZ')
      crate.updateMatrix()
      this.cargo.setMatrixAt(i, crate.matrix)
      crate.translateX(-0.25)
      crate.updateMatrix()
      this.bands.setMatrixAt(i * 2, crate.matrix)
      crate.translateX(0.5)
      crate.updateMatrix()
      this.bands.setMatrixAt(i * 2 + 1, crate.matrix)
      const speed = Math.hypot(item.vx, item.vz)
      if (speed > 0.25) contacts.push({ x: item.x, z: item.z, strength: Math.min(1, speed * 0.22) })
    }
    this.cargo.instanceMatrix.needsUpdate = this.bands.instanceMatrix.needsUpdate = true
    monitor.mark('carga')
    const sign = b.speed < 0 ? -1 : 1
    this.water.update(
      t,
      {
        x: b.x,
        z: b.z,
        strength: menu ? 0 : Math.abs(b.speed) / 10.5,
        dx: s * sign,
        dz: -c * sign,
      },
      contacts,
    )
    this.camera(g, t, menu, look, third)
    this.water.cull(cam)
    monitor.mark('água e câmera')
    this.display.present(this.scene)
    if (this.display.probesEnabled)
      this.display.updateProbes(this.scene, climate, new T.Vector3(b.x, 4.15, b.z), menu)
  }
  camera(g, t, menu, look, third) {
    const cam = this.display.cam,
      b = g.boat
    const { height, pitch, roll } = g.pose
    if (menu) {
      cam.position.set(41 + Math.sin(t * 0.11) * 3, 6.9, 83)
      cam.lookAt(-55, 10, -24)
    } else if (third) {
      const yaw = b.yaw + look.yaw
      const radius = 10 + Math.abs(b.speed) * 0.18
      const dx = -Math.sin(yaw) * radius,
        dz = Math.cos(yaw) * radius,
        dy = 2.6 - look.pitch * 4
      const stop = sweepCamera(b, height + 1.9, obstacles, () => 0, dx, dy, dz)
      const elapsed = Math.max(0, t - this.lastDraw) || 0
      this.arm = Math.min(stop, 1 - (1 - (this.arm ?? 1)) * Math.exp(-6 * elapsed))
      cam.position.set(b.x + dx * this.arm, height + 1.9 + dy * this.arm, b.z + dz * this.arm)
      cam.lookAt(b.x, height + 1.9, b.z)
    } else {
      const target = g.pending.length ? Math.max(0, Math.min(1, (12 - g.range) / 7)) : 0
      const dt = t - this.lastDraw
      this.lean += (target - this.lean) * (dt < 0 ? 1 : 1 - Math.exp(-dt * 6))
      const lean = this.lean
      cam.position
        .set(0, 1.99 + lean * 0.33, 0.34 - lean * 0.67)
        .applyQuaternion(this.boat.quaternion)
        .add(this.boat.position)
      cam.rotation.set(
        -0.124 - lean * 0.124 + look.pitch + pitch * 0.46,
        -b.yaw - look.yaw,
        roll * 0.43 - 0.006 * b.rudder * b.speed,
        'YXZ',
      )
    }
    this.lastDraw = t
    cam.updateMatrixWorld()
  }
  dispose() {
    this.sky.uniforms.clouds.value.dispose()
    this.water.mesh.material.uniforms.ripples.value.dispose()
    dispose(this.scene)
    this.display.dispose()
  }
}
