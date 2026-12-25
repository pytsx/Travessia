import * as T from '@travessia/engine/three'
import { Display, atmosphereDome, volume, waterSurface, dispose } from '@travessia/engine/graphics'
import { random, noise } from '@travessia/engine'
import { ocean, liner, ice } from './voyage.js'
import { yard } from '../assets/yard.js'

function ripples() {
  const n = 256,
    buf = new Uint8Array(n * n * 4)
  for (let k = 0; k < 2; k++) {
    const sample = noise(1912 + k)
    for (let i = 0; i < n * n; i++) {
      const x = (i % n) / n,
        z = Math.floor(i / n) / n
      const f = (u, v) => sample(u * 23, v * 23) * 0.68 + sample(u * 65, v * 65) * 0.32
      buf[4 * i + k] =
        128 +
        124 *
          ((1 - z) * ((1 - x) * f(x, z) + x * f(x - 1, z)) +
            z * ((1 - x) * f(x, z - 1) + x * f(x - 1, z - 1)))
    }
  }
  const tex = new T.DataTexture(buf, n, n)
  tex.minFilter = T.LinearMipMapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.generateMipmaps = true
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.needsUpdate = true
  return tex
}
function icebergs(scene) {
  const rnd = random(1912)
  const geo = new T.DodecahedronGeometry(1, 1)
  const out = new T.Group(),
    light = new T.Color('#dcffff'),
    dark = new T.Color('#295780')
  for (const { x, z, r } of ice) {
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
      const m = new T.Mesh(
        stone,
        new T.MeshPhongMaterial({ flatShading: true, vertexColors: true, shininess: 45 }),
      )
      const size = j ? r * 0.49 : r
      m.position.set(x + (j ? (rnd() - 0.5) * r : 0), -0.37, z + (j ? (rnd() - 0.5) * r : 0))
      m.rotation.y = rnd() * 6.28
      m.scale.set(size, size * (j ? 1.82 : 0.84), size)
      out.add(m)
    }
  }
  scene.add(out)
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
    const moon = new T.DirectionalLight(0xb3d9ff, 2.1)
    moon.position.set(2, 6, -8)
    scene.add(moon, new T.HemisphereLight(0xb9dcff, 0x54718a, 1.38))
    const key = new T.DirectionalLight(0xffd7a3, 1.08)
    key.position.set(1, 2, 5)
    scene.add(key)
    this.ship = a.ship()
    scene.add(this.ship)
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
    this.rafts = game.pending.map((g) => {
      const raft = a.dinghy(g.people)
      scene.add(raft)
      return {
        raft,
        g,
        position: new T.Vector3(g.x + 2, 3, g.z),
        color: new T.Color(2, 0.065, 0.012),
      }
    })
    Object.assign(this, a.launch())
    scene.add(this.boat)
    const lamp = new T.PointLight(0xffb958, 1.4, 4)
    lamp.position.set(0.37, 1.44, -0.25)
    this.boat.add(lamp)
    const beams = (this.beams = Array.from({ length: 4 }, () => ({
      position: new T.Vector3(),
      color: new T.Color(2.6, 0.88, 0.17),
    })))
    const geo = new T.PlaneGeometry(650, 650, 256, 256)
    geo.rotateX(-Math.PI / 2)
    // Concentrate samples on the navigable patch, keep the horizon continuous.
    const p = geo.attributes.position
    const stretch = (x) => x * 0.54 + 0.46 * x * Math.pow(x / 325, 8)
    for (let i = 0; i < p.count; i++) p.setXYZ(i, stretch(p.getX(i)), 0, stretch(p.getZ(i)))
    geo.setAttribute('depth', new T.BufferAttribute(new Float32Array(p.count).fill(5), 1))
    this.water = waterSurface(scene, {
      geometry: geo,
      field: ocean,
      sky: this.sky.uniforms,
      deep: 0x021325,
      shallow: 0x347789,
      ripples: ripples(),
      roughness: 0.36,
      current: [0.3, 0.12],
      lights: [
        ...beams,
        ...this.rafts,
        { position: new T.Vector3(-103, 8, 57), color: new T.Color(0.14, 2.4, 1.5) },
      ],
    })
    icebergs(scene)
  }
  draw(g, t, menu, look, third) {
    const cam = this.display.cam,
      b = g.boat
    this.sky.animate(t)
    this.ship.position.set(liner.x, -g.sinking * 6, liner.z)
    this.ship.rotation.z = -0.033 - g.sinking * 0.156
    this.ship.rotation.x = 0.027 + 0.009 * Math.sin(t * 0.3)
    this.ship.updateMatrixWorld()
    for (let j = 0; j < 4; j++)
      this.beams[j].position.set((j - 1.5) * 20, 12, 7).applyMatrix4(this.ship.matrixWorld)
    for (const { puff, x, offset, seed } of this.smoke) {
      const life = (offset + t * 0.061) % 1
      puff.position.set(x - 24 * life, 29 + life * 9 + Math.sin(seed + t) * life, life * 6)
      puff.scale.setScalar(6 + life * 19)
      puff.material.opacity = 0.55 * (1 - life)
    }
    for (const { raft, g: point, color } of this.rafts) {
      raft.visible = g.pending.some((v) => v.name === point.name)
      color.r = raft.visible ? 1.6 + 0.55 * Math.sin(t * 4) : 0
      color.g = raft.visible ? 0.065 : 0
      const tilt = ocean.float({ ...point, yaw: Math.PI / 2 }, t, 5, 2)
      raft.position.set(point.x, tilt.height, point.z)
      raft.rotation.set(tilt.roll, 0.25 * Math.sin(t * 0.43), tilt.pitch, 'YXZ')
    }
    this.support.position.y = ocean.at(-103, 57, t) * 0.42
    const s = Math.sin(b.yaw),
      c = Math.cos(b.yaw)
    this.water.update(t, { x: b.x, z: b.z, strength: Math.abs(b.speed) / 10.5, dx: s, dz: -c })
    this.boat.visible = !menu
    const { height, pitch, roll } = ocean.float(b, t, 6, 2.3)
    this.boat.position.set(b.x, height, b.z)
    this.boat.rotation.set(pitch + b.speed * 0.004, -b.yaw, roll - 0.006 * b.rudder * b.speed, 'YXZ')
    this.wheel.rotation.z = -b.rudder * 1.24
    if (menu) {
      cam.position.set(41 + Math.sin(t * 0.11) * 3, 6.9, 83)
      cam.lookAt(-55, 10, -24)
    } else if (third) {
      const yaw = b.yaw + look.yaw
      cam.position.set(
        b.x - Math.sin(yaw) * 10,
        height + 4.5 - look.pitch * 4,
        b.z + Math.cos(yaw) * 10,
      )
      cam.lookAt(b.x, height + 1.9, b.z)
    } else {
      cam.position.set(0, 1.75, 0.52).applyQuaternion(this.boat.quaternion).add(this.boat.position)
      cam.rotation.set(
        -0.124 + look.pitch + pitch * 0.46,
        -b.yaw - look.yaw,
        roll * 0.43 - 0.006 * b.rudder * b.speed,
        'YXZ',
      )
    }
    this.display.present(this.scene)
  }
  dispose() {
    this.sky.uniforms.clouds.value.dispose()
    this.water.mesh.material.uniforms.ripples.value.dispose()
    dispose(this.scene)
    this.display.dispose()
  }
}
