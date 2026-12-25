import { boom } from './camera.js'
import * as T from 'three'
import { Art, dispose, PI } from './arte.js'
import { makeLevel } from './cenarios.js'
import { hands, model } from './personagens.js'
import { angle, ground, clamp, turn } from './mundo.js'

const palette = { holy: '#ffdf8c', ice: '#6cdcff', fire: '#ff892f', enemy: '#ff331a' }
const smooth = (x) => x * x * (3 - 2 * x)
// Project the warning footprint once. Scaling it as the attack charges
// would lift the outer edge off slopes and submerge it on river banks.
function warning(field, attack) {
  const geo = new T.RingGeometry(0, attack.r, 64, 20)
  geo.rotateX(-PI / 2)
  const p = geo.attributes.position
  for (let k = 0; k < p.count; k++) {
    const x = attack.x + p.getX(k),
      z = attack.z + p.getZ(k)
    let y = field.height(x, z)
    if (field.depth(x, z) > 0) y = Math.max(y, field.surface(x))
    p.setY(k, y + 0.105)
  }
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: { charge: { value: 0 } },
    vertexShader: `varying vec2 radial;
    void main(){
      radial=uv*2.-1.;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader: `varying vec2 radial;
    uniform float charge;
    void main(){
      float d=length(radial);
      float strength=d>.965?1.:(d<charge?.38:.055);
      gl_FragColor=vec4(1.,.042,.008,strength);
      #include <colorspace_fragment>
    }`,
  })
  const circle = new T.Mesh(geo, mat)
  circle.position.set(attack.x, 0, attack.z)
  circle.userData.own = true
  return circle
}

export class View {
  constructor(canvas, tex, settings) {
    this.tex = tex
    this.settings = settings
    const gl = (this.gl = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    }))
    gl.autoClear = false
    gl.shadowMap.type = T.PCFShadowMap
    this.cam = new T.PerspectiveCamera(settings.fov, 1, 0.045, 365)
    this.weaponCam = new T.PerspectiveCamera(63, 1, 0.016, 6)
    this.resize()
  }
  resize() {
    const w = innerWidth,
      h = innerHeight,
      budget = [0.65, 1.35, 2.55][this.settings.quality] * 1e6
    this.gl.setPixelRatio(Math.min(devicePixelRatio, Math.sqrt(budget / (w * h))))
    this.gl.setSize(w, h, false)
    for (const c of [this.cam, this.weaponCam]) {
      c.aspect = w / h
      c.updateProjectionMatrix()
    }
  }
  build(g) {
    const shared = new Set([
      this.tex.sky,
      this.tex.light,
      ...this.tex.tiles,
      ...Object.values(this.tex.plants).map((a) => a.tex),
      ...this.tex.cast,
      ...this.tex.armor,
    ])
    if (this.scene) {
      dispose(this.scene, shared)
      dispose(this.weapons, shared)
    }
    this.gl.shadowMap.enabled = this.settings.quality === 2
    this.game = g
    const scene = (this.scene = new T.Scene()),
      art = (this.art = new Art(this.tex))
    this.weapons = new T.Scene()
    this.weapons.add(new T.HemisphereLight(0xe4f4ff, 0xc18268, 1.5))
    const key = new T.DirectionalLight(0xffd2a0, 2.3)
    key.position.set(-4, 6, 3)
    this.weapons.add(key)
    this.animateLevel = makeLevel(scene, art, g, this.gl.shadowMap.enabled)
    const start = scene.children.length
    this.arm = 1
    this.models = [g.p, ...g.friends, ...g.mobs].map((m) => ({
      m,
      run: model(scene, art, m, g.field),
    }))
    this.animateActors = art.dynamic(scene, scene.children.slice(start))
    this.hands = hands(art, this.weapons)
    this.animateHands = art.dynamic(this.weapons, this.weapons.children.slice(2))
    this.projectiles = new Map()
    this.pool = []
    this.age = 0
    this.novaT = 0
    this.nova = art.mesh(scene, 'ring', '!#7be5ff', 0, 0, 0)
    this.nova.rotation.x = PI / 2
    this.nova.visible = false
    const geo = new T.BufferGeometry()
    this.pos = new Float32Array(3 * 340)
    this.col = new Float32Array(3 * 340)
    geo.setAttribute('position', new T.BufferAttribute(this.pos, 3))
    geo.setAttribute('color', new T.BufferAttribute(this.col, 3))
    this.parts = new T.Points(
      geo,
      new T.PointsMaterial({
        size: 0.162,
        vertexColors: true,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        map: this.tex.light,
      }),
    )
    this.parts.frustumCulled = false
    scene.add(this.parts)
  }
  sparks({ at, kind, n }) {
    const y =
      at.from && at.vy !== undefined
        ? at.y
        : ground(this.game.field, at.x, at.z) + (at.y || 0) + (at.boss ? 2 : 1)
    for (let k = 0; k < n && this.pool.length < 340; k++) {
      const a = Math.random() * PI * 2,
        r = 2 + Math.random() * 4
      this.pool.push({
        x: at.x,
        y,
        z: at.z,
        dx: Math.cos(a) * r,
        dy: Math.random() * 6 - 1,
        dz: Math.sin(a) * r,
        life: 0.3 + Math.random() * 0.54,
        c: new T.Color(palette[kind]),
      })
    }
  }
  effects(dt) {
    const g = this.game,
      a = this.art,
      live = new Set([...g.shots, ...g.warnings])
    for (const [item, obj] of this.projectiles)
      if (!live.has(item)) {
        obj.removeFromParent()
        obj.traverse((o) => {
          if (o.isSprite || o.userData.own) o.material.dispose()
          if (o.userData.own) o.geometry.dispose()
        })
        this.projectiles.delete(item)
      }
    for (const b of live) {
      let m = this.projectiles.get(b)
      if (!m) {
        if (b.r) {
          m = warning(g.field, b)
          this.scene.add(m)
        } else {
          m = a.mesh(this.scene, 'ball', '!' + palette[b.kind], b.x, b.y, b.z, 0.149)
          a.glow(m, palette[b.kind], 0, 0, 0, 16, 1)
          m.add(new T.PointLight(palette[b.kind], 3.4, 3))
        }
        this.projectiles.set(b, m)
      }
      if (b.r) m.material.uniforms.charge.value = 1 - b.life / 1.65
      else {
        m.position.set(b.x, b.y, b.z)
        if (dt > 0) this.sparks({ at: b, kind: b.kind, n: 2 })
      }
    }
    this.pool = this.pool.filter((v) => (v.life -= dt) > 0)
    for (const [j, v] of this.pool.entries()) {
      v.x += v.dx * dt
      v.z += v.dz * dt
      v.y += v.dy * dt
      v.dy -= dt * 10
      this.pos.set([v.x, v.y, v.z], j * 3)
      this.col.set([v.c.r * v.life * 3, v.c.g * v.life * 3, v.c.b * v.life * 3], j * 3)
    }
    this.parts.geometry.setDrawRange(0, this.pool.length)
    for (const attr of Object.values(this.parts.geometry.attributes)) attr.needsUpdate = true
    this.nova.visible = this.novaT > 0
    if (this.nova.visible) {
      this.novaT -= dt
      this.nova.scale.setScalar(7 * (1 - this.novaT / 0.5))
    }
  }
  burst(p) {
    this.novaT = 0.5
    this.nova.position.set(p.x, ground(this.game.field, p.x, p.z) + 0.3, p.z)
  }
  camera(dt, film) {
    const g = this.game,
      p = g.p,
      cam = this.cam,
      i = g.i
    const pos = (x, y, z) => new T.Vector3(x, y + ground(g.field, x, z), z)
    this.outside = !!film
    let fov = this.settings.fov
    if (film) {
      const k = smooth(clamp(film.progress, 0, 1))
      const m = g.boss || g.questNPC || g.guide
      if (film.exit) {
        cam.position.copy(pos(0, 2.2 + k * 1.8, -37 - k * 7))
        cam.lookAt(pos(0, 3.2 + k * 7, -48))
      } else if (film.part === 0) {
        const z = 34 - k * 13
        cam.position.copy(pos(2.7 - k * 5, 8.5 - k * 4.4, z))
        cam.lookAt(pos(0, [2.1, 2.8, 1, 7, 4.6, 2, 5, 9][i], -11))
      } else {
        const height = m.boss ? 3.23 : 1.59
        cam.position.copy(
          pos(m.x + 0.79 - k * 1.39, height + 0.16, m.z + (m.boss ? 7 : 3.7) - k * 1.76),
        )
        cam.lookAt(pos(m.x, height - 0.075, m.z))
      }
      fov = film.part === 1 ? 44 : 68
    } else {
      const sway =
        this.settings.motion && p.y < 0.01 ? Math.min(0.038, p.moving * 0.005) * Math.sin(p.cycle) : 0
      const hit = this.settings.motion ? Math.max(0, p.hurt) * Math.sin(this.age * 58) * 0.045 : 0
      cam.position.set(p.x, g.eye(p) + sway + hit, p.z)
      cam.rotation.set(p.pitch + hit, -p.yaw, hit + sway * 0.12, 'YXZ')
      if (this.settings.third) {
        const back = new T.Vector3(0.64, 0.59, 3.36).applyQuaternion(cam.quaternion)
        const stop = boom(g, back.x, back.y, back.z)
        this.arm = Math.min(stop, this.arm + (1 - this.arm) * (1 - Math.exp(-dt * 6)))
        this.outside = this.arm > 0.24
        if (this.outside) {
          const aim = new T.Vector3(0, 0, -10).applyQuaternion(cam.quaternion).add(cam.position)
          cam.position.set(p.x, g.eye(p), p.z).addScaledVector(back, this.arm)
          cam.lookAt(aim)
        }
      }
      if (!this.outside) {
        const forward = Math.max(0, -p.pitch) * 0.238
        const x = Math.sin(p.yaw) * forward,
          z = -Math.cos(p.yaw) * forward
        const safe = forward ? boom(g, x, 0, z) : 1
        cam.position.x += x * safe
        cam.position.z += z * safe
      }
      if (this.settings.motion) fov += p.dash > 0 ? 9 : Math.max(0, p.moving - 5) * 1.4
    }
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov += clamp(dt * 10, 0, 1) * (fov - cam.fov)
      cam.updateProjectionMatrix()
    }
    cam.updateMatrixWorld()
  }
  project(o, h) {
    const g = this.game
    const point = new T.Vector3(o.x, ground(g.field, o.x, o.z) + h, o.z).project(this.cam)
    return {
      x: (point.x * 0.5 + 0.5) * innerWidth,
      y: (0.5 - point.y * 0.5) * innerHeight,
      visible: point.z < 1 && point.z > 0 && Math.abs(point.x) < 0.96 && Math.abs(point.y) < 0.9,
      side: Math.sign(turn(g.p.yaw, angle(g.p, o))),
    }
  }
  draw(dt, film, speakFace = -1, jaw = 0) {
    this.age += dt
    const t = this.age,
      g = this.game,
      gl = this.gl
    this.camera(dt, film)
    this.animateLevel(t, dt, this.cam)
    for (const { run, m } of this.models) {
      const speaking = m !== g.p && m.face === speakFace
      run(t, speaking ? jaw : 0, speaking, m !== g.p || this.outside)
    }
    this.effects(dt)
    this.hands(g.p, t)
    this.animateActors()
    this.animateHands()
    gl.clear()
    gl.render(this.scene, this.cam)
    if (!this.outside && !film && g.mode !== 'dead' && g.mode !== 'talk' && g.i !== 7) {
      gl.clearDepth()
      gl.render(this.weapons, this.weaponCam)
    }
  }
}
