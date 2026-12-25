import { monitor } from '@travessia/engine'
import { Display } from '@travessia/engine/graphics'
import { boom } from './camera.js'
import * as T from '@travessia/engine/three'
import { Art, dispose, PI } from './arte.js'
import { makeLevel } from './cenarios.js'
import { Cast } from './elenco.js'
import { hands } from './personagens.js'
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
    this.display = new Display(canvas, settings)
    this.gl = this.display.gl
    this.cam = this.display.cam
    this.weaponCam = new T.PerspectiveCamera(63, 1, 0.016, 6)
    this.resize()
  }
  resize() {
    this.display.resize(this.settings.quality, this.weaponCam)
  }
  build(g, deferred = false) {
    // A retry keeps the world, shaders, terrain and actor pools resident.
    if (
      this.game === g &&
      this.builtField === g.field &&
      this.builtQuality === this.settings.quality
    ) {
      this.cast.hero.actor = g.p
      this.cast.friends.forEach((s, i) => (s.actor = g.friends[i]))
      this.pool.length = 0
      this.novaT = 0
      this.arm = 1
      return
    }
    this.builtField = g.field
    this.builtQuality = this.settings.quality
    const shared = new Set([
      this.tex.sky,
      this.tex.light,
      ...this.tex.tiles,
      ...Object.values(this.tex.plants).map((a) => a.tex),
      ...this.tex.cast,
      ...this.tex.armor,
    ])
    if (this.scene) {
      this.cast.restore()
      dispose(this.scene, shared)
      dispose(this.weapons, shared)
    }
    this.game = g
    const scene = (this.scene = new T.Scene()),
      art = (this.art = new Art(this.tex))
    this.weapons = new T.Scene()
    this.weapons.add(new T.HemisphereLight(0xe4f4ff, 0xc18268, 1.5))
    const key = new T.DirectionalLight(0xffd2a0, 2.3)
    key.position.set(-4, 6, 3)
    this.weapons.add(key)
    this.animateLevel = makeLevel(scene, art, g, this.settings.quality)
    this.arm = 1
    this.cast = new Cast(scene, art, g)
    this.hands = hands(art, this.weapons)
    this.animateHands = art.dynamic(this.weapons, this.weapons.children.slice(2))
    // This camera uses hand-local coordinates and its own key light.
    this.weapons.traverse((o) => {
      o.receiveShadow = false
    })
    this.live = new Set()
    this.projectiles = new Map()
    // A fixed light budget avoids compiling a new shader for every bolt count.
    this.spellLight = new T.PointLight(0xffffff, 0, 3)
    scene.add(this.spellLight)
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
    const jobs = this.cast.preparation()
    jobs.push(() => {
      this.cast.warm(this.display)
      this.animateLevel.daylight?.invalidate()
    })
    if (deferred) return jobs
    for (const job of jobs) job()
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
      live = this.live
    live.clear()
    for (const b of g.shots) live.add(b)
    for (const b of g.warnings) live.add(b)
    for (const [item, obj] of this.projectiles)
      if (!live.has(item)) {
        obj.removeFromParent()
        obj.traverse((o) => {
          if (o.isSprite || o.userData.own) o.material.dispose()
          if (o.userData.own) o.geometry.dispose()
        })
        this.projectiles.delete(item)
      }
    this.spellLight.intensity = 0
    let closest = Infinity
    for (const b of live) {
      let m = this.projectiles.get(b)
      if (!m) {
        if (b.r) {
          m = warning(g.field, b)
          this.scene.add(m)
        } else {
          m = a.mesh(this.scene, 'ball', '!' + palette[b.kind], b.x, b.y, b.z, 0.149)
          a.glow(m, palette[b.kind], 0, 0, 0, 16, 1)
        }
        this.projectiles.set(b, m)
      }
      if (b.r) m.material.uniforms.charge.value = 1 - b.life / 1.65
      else {
        m.position.set(b.x, b.y, b.z)
        const d = m.position.distanceToSquared(this.cam.position)
        if (d < closest) {
          closest = d
          this.spellLight.position.copy(m.position)
          this.spellLight.color.set(palette[b.kind])
          this.spellLight.intensity = 3.4
        }
        if (dt > 0) this.sparks({ at: b, kind: b.kind, n: 2 })
      }
    }
    monitor.mark('projéteis: visual')
    if (!this.pool.length && this.novaT <= 0) {
      this.parts.geometry.setDrawRange(0, 0)
      this.nova.visible = false
      return
    }
    let count = 0
    for (const v of this.pool) {
      if ((v.life -= dt) <= 0) continue
      this.pool[count] = v
      const j = 3 * count++
      v.x += v.dx * dt
      v.z += v.dz * dt
      v.y += v.dy * dt
      v.dy -= dt * 10
      this.pos[j] = v.x
      this.pos[j + 1] = v.y
      this.pos[j + 2] = v.z
      v.c.toArray(this.col, j)
      for (let c = j; c < j + 3; c++) this.col[c] *= v.life * 3
    }
    this.pool.length = count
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
        this.settings.motion && p.y < 0.01
          ? Math.min(0.038, p.moving * 0.005) * Math.sin(p.cycle)
          : 0
      const hit = this.settings.motion ? Math.max(0, p.hurt) * Math.sin(this.age * 58) * 0.045 : 0
      const rig = g.view,
        pitch = clamp(p.pitch + rig.pitch, -1.49, 1.49)
      const h = g.eye(p)
      this.eyeHeight =
        this.eyeHeight == null || Math.abs(this.eyeHeight - h) > 0.7 || p.y > 0
          ? h
          : h + (this.eyeHeight - h) * Math.exp(-dt * 20)
      cam.position.set(p.x, this.eyeHeight + sway + hit, p.z)
      fov -= rig.zoom * 16
      cam.rotation.set(pitch + hit, -p.yaw - rig.yaw, hit + sway * 0.12, 'YXZ')
      if (
        this.settings.third ||
        rig.free ||
        Math.abs(rig.yaw) > 0.03 ||
        Math.abs(rig.pitch) > 0.03
      ) {
        // At a steep pitch a fixed shoulder offset can swing the projected
        // heading sideways when the boom retracts against the ground.
        const shoulder = Math.cos(pitch + hit) ** 2
        const back = new T.Vector3(
          0.64 * shoulder * rig.shoulder,
          (0.59 - 0.37 * rig.zoom) * shoulder,
          rig.distance(p.moving),
        ).applyQuaternion(cam.quaternion)
        const stop = boom(g, back.x, back.y, back.z)
        this.arm = Math.min(stop, this.arm + (1 - this.arm) * (1 - Math.exp(-dt * 6)))
        this.outside = this.arm > 0.24
        if (this.outside) {
          const aim = new T.Vector3(0, 0, -10).applyQuaternion(cam.quaternion).add(cam.position)
          cam.position.set(p.x, this.eyeHeight, p.z).addScaledVector(back, this.arm)
          cam.lookAt(aim)
        }
      }
      if (!this.outside) {
        const forward = Math.max(0, -pitch) * 0.238
        const x = Math.sin(p.yaw + rig.yaw) * forward,
          z = -Math.cos(p.yaw + rig.yaw) * forward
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
      g = this.game
    monitor.event('mapa', g.i)
    monitor.event('inimigos', g.mobs.length)
    monitor.event('chuva', g.climate.state.rain)
    monitor.event('npcVivos', g.mobs.reduce((n, m) => n + Number(m.hp > 0), 0) + g.friends.length)
    monitor.event('projeteisAtivos', g.shots.length)
    monitor.event('projeteisHostis', g.shots.reduce((n, b) => n + Number(b.kind === 'enemy'), 0))
    monitor.event('avisosAtaque', g.warnings.length)
    this.camera(dt, film)
    monitor.mark('câmera')
    this.effects(dt)
    monitor.mark('partículas')
    monitor.event('particulasAtivas', this.pool.length)
    this.animateLevel(t, dt, this.cam)
    monitor.mark('cenário')
    this.cast.draw(t, this.cam, this.outside, speakFace, jaw)
    monitor.mark('personagens')
    const showHands = !this.outside && !film && g.mode === 'play'
    if (showHands) {
      this.hands(g.p, t)
      this.animateHands()
    }
    this.display.present(this.scene, showHands && this.weapons, this.weaponCam)
  }
}
