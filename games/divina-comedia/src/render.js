import { monitor, sweepCamera } from '@travessia/engine'
import { Display, followCamera } from '@travessia/engine/graphics'
import { gameSpec } from '../game.js'
import * as T from '@travessia/engine/three'
import { Art, dispose, PI } from './arte.js'
import { makeLevel } from './cenarios.js'
import { Cast } from './elenco.js'
import { angle, ground, clamp, turn } from './mundo.js'
import { magicEffects } from './magia.js'
import { rankPreviewActor } from './rank-vignette.js'
const smooth = (x) => x * x * (3 - 2 * x)
// Project the warning footprint once. Scaling it as the attack charges
// would lift the outer edge off slopes and submerge it on river banks.
const warningColors = { fire: 0xff3916, bolt: 0x839dff, pull: 0x41f7bd, drain: 0xff346c }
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
    uniforms: {
      charge: { value: 0 },
      danger: {
        value: new T.Color(
          warningColors[attack.colour] ??
            (attack.fissure ? 0x3acbff : attack.imprint ? 0xce6eff : 0xff3916),
        ),
      },
    },
    vertexShader: `varying vec2 radial;
    void main(){
      radial=uv*2.-1.;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader: `varying vec2 radial;
    uniform float charge;
    uniform vec3 danger;
    void main(){
      float d=length(radial);
      float strength=d>.965?1.:(d<charge?.38:.055);
      gl_FragColor=vec4(danger,strength);
      #include <colorspace_fragment>
    }`,
  })
  const circle = new T.Mesh(geo, mat)
  circle.position.set(attack.x, 0, attack.z)
  return circle
}

export class View {
  constructor(canvas, tex, settings) {
    this.tex = tex
    this.settings = settings
    this.display = Display.forGame(canvas, gameSpec, settings)
    this.gl = this.display.gl
    this.cam = this.display.cam
    this.follow = followCamera(this.cam, gameSpec.camera)
    this.resize()
  }
  resize() {
    this.display.resize(this.settings.quality)
  }
  build(g, deferred = false) {
    this.endRankVignette()
    // A retry keeps the world, shaders, terrain and actor pools resident.
    if (
      this.game === g &&
      this.builtField === g.field &&
      this.builtQuality === this.settings.quality
    ) {
      this.cast.hero.actor = g.p
      this.cast.friends.forEach((s, i) => (s.actor = g.friends[i]))
      this.magic.reset()
      this.follow.reset()
      return
    }
    this.builtField = g.field
    this.builtQuality = this.settings.quality
    const shared = new Set([
      this.tex.sky,
      this.tex.light,
      ...this.tex.tiles,
      ...Object.values(this.tex.plants).map((a) => a.tex),
      ...this.tex.armor,
    ])
    if (this.scene) {
      this.magic.dispose()
      this.cast.restore()
      dispose(this.scene, shared)
    }
    this.game = g
    const scene = (this.scene = new T.Scene()),
      art = (this.art = new Art(this.tex))
    this.animateLevel = makeLevel(scene, art, g, this.settings.quality)
    this.follow.reset()
    this.cast = new Cast(scene, art, g)
    this.age = 0
    this.warnings = new Map()
    this.magic = magicEffects(scene, this.cast.hero.group, this.settings.quality, this.cast.hero.run.viewmodel)
    const jobs = this.cast.preparation()
    jobs.push(() => {
      this.cast.warm(this.display)
      this.animateLevel.daylight?.invalidate()
    })
    if (deferred) return jobs
    for (const job of jobs) job()
  }
  sparks(data) {
    this.magic.sparks(this.game.field, data)
  }
  burst(p) {
    this.magic.burst(p)
  }
  effects(dt) {
    const g = this.game
    for (const [item, circle] of this.warnings) {
      if (g.warnings.includes(item)) continue
      circle.removeFromParent()
      circle.geometry.dispose()
      circle.material.dispose()
      this.warnings.delete(item)
    }
    for (const item of g.warnings) {
      let circle = this.warnings.get(item)
      if (!circle) {
        circle = warning(g.field, item)
        this.scene.add(circle)
        this.warnings.set(item, circle)
      }
      circle.material.uniforms.charge.value =
        1 - item.life / (item.colour ? 1.35 + item.delay : 1.65)
    }
    this.magic.draw(g, this.cam, this.age, dt)
    monitor.mark('projéteis: visual')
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
      } else if (film.part === 0 && g.trial && [1, 2, 3, 5, 6, 7].includes(i)) {
        // Move from a chapter landmark toward the guide in the next shot.
        const subject = i === 1 ? g.mount.vehicle : g.items[0]
        const x = subject.x,
          z = subject.z
        const radius = i === 7 ? 7 : 5
        const sweep = (i % 2 ? 1 : -1) * (k - 0.5) * 1.3
        cam.position.copy(
          pos(x + radius * Math.sin(sweep), 3.6 - 1.4 * k, z + radius * Math.cos(sweep)),
        )
        cam.lookAt(pos(x, i === 1 ? 0.96 : 1.45, z))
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
      const rig = g.view
      const pitch = clamp(p.pitch + rig.pitch, -1.49, 1.49)
      const hit = this.settings.motion ? Math.max(0, p.hurt) * Math.sin(this.age * 58) * 0.045 : 0
      const shoulder = Math.cos(pitch + hit) ** 2
      if (this.settings.motion) fov += p.dash > 0 ? 9 : Math.max(0, p.moving - 5) * 1.4
      this.outside = this.follow.update(dt, {
        body: p, eye: g.eye(p), yaw: p.yaw + rig.yaw, pitch, fov, zoom: rig.zoom,
        third: this.settings.third || rig.free || Math.abs(rig.yaw) > 0.03 || Math.abs(rig.pitch) > 0.03,
        shoulder: gameSpec.camera.shoulder * shoulder * rig.shoulder,
        elevation: (0.59 - 0.37 * rig.zoom) * shoulder,
        distance: rig.distance(p.moving, gameSpec.camera.distance), aimDistance: 10,
        forward: rig.eyeOffset(pitch, p.moving, dt), motion: this.settings.motion, hit,
        obstacles: g.obstacles, height: g.field.cameraHeight,
      })
      return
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
  beginRankVignette(){
    this.endRankVignette()
    const g=this.game,p=g.p,eye=g.eye(p)
    const original=this.cam.clone(),camera=this.cam.clone()
    let shot=null
    // Prefer a safe front close-up of the raised hands. Try both sides and
    // the rear if an actual obstacle blocks the view. Never move the actor.
    for(const offset of [.26,-.26,.9,-.9,1.65,-1.65,Math.PI]){
      const yaw=p.yaw+offset,dx=Math.sin(yaw)*1.9,dz=-Math.cos(yaw)*1.9,dy=.06
      const safe=sweepCamera(p,eye,g.obstacles,g.field.cameraHeight,dx,dy,dz)
      if(safe*Math.hypot(dx,dz)>=1.25){shot={dx:dx*safe,dz:dz*safe,dy:dy*safe};break}
    }
    const light=new T.PointLight(0xffdca6,0,4,2)
    this.scene.add(light)
    // Tiny presentation-only crystals use the actual animated palm sockets,
    // never a simulated spell or a secondary rig.
    const accent=new T.Group(),geometry=new T.OctahedronGeometry(.020)
    const material=new T.MeshBasicMaterial({color:0xa4eaff,transparent:true,opacity:0,depthWrite:false,toneMapped:false})
    const crystals=Array.from({length:6},()=>{const mesh=new T.Mesh(geometry,material);accent.add(mesh);return mesh})
    const fills=[new T.PointLight(0x91ddff,0,1.2,2),new T.PointLight(0x91ddff,0,1.2,2)]
    accent.add(...fills);accent.visible=false;this.scene.add(accent)
    this.rankView={original,camera,shot,light,outside:this.outside,accent,geometry,material,crystals,fills}
    this.display.post?.reset()
  }
  drawRankVignette(frame){
    if(!this.rankView||!frame)return
    const g=this.game,p=g.p,eye=g.eye(p),{original,camera,shot,light,outside}=this.rankView
    camera.position.copy(original.position);camera.quaternion.copy(original.quaternion)
    camera.fov=original.fov;camera.aspect=this.cam.aspect
    let full=outside
    if(shot){
      const k=frame.cameraBlend
      const desired=new T.Vector3(p.x+shot.dx,eye+shot.dy+frame.lift*.72,p.z+shot.dz)
      const aim=new T.Vector3(p.x,eye-.36+frame.lift,p.z)
      camera.position.copy(desired);camera.lookAt(aim)
      const rotation=camera.quaternion.clone()
      camera.position.copy(original.position).lerp(desired,k)
      const dx=camera.position.x-p.x,dy=camera.position.y-eye,dz=camera.position.z-p.z
      const safe=sweepCamera(p,eye,g.obstacles,g.field.cameraHeight,dx,dy,dz)
      camera.position.set(p.x+dx*safe,eye+dy*safe,p.z+dz*safe)
      camera.quaternion.copy(original.quaternion).slerp(rotation,k)
      camera.fov=original.fov+(48-original.fov)*k
      full=Math.hypot(camera.position.x-p.x,camera.position.z-p.z)>.7
    }
    camera.updateProjectionMatrix();camera.updateMatrixWorld()
    light.position.copy(camera.position)
    light.color.setHex(frame.id==='ice'?0xd4efff:0xffdca6)
    light.intensity=(frame.id==='ice'?4.5:3.8)*frame.darkness
    this.cast.rankPreview(rankPreviewActor(p,frame),this.age,frame.elapsed,camera,full)
    const hands=this.cast.hero.run.viewmodel
    const {accent,material,crystals,fills}=this.rankView,eyeMode=!!hands?.active
    const root=eyeMode?hands.root:this.cast.hero.group,accentScene=eyeMode?hands.scene:this.scene
    if(accent.parent!==accentScene)accentScene.add(accent)
    // Ramp up only during the actual gesture; a small halo of ice sits just
    // beyond each open palm, leaving palm/finger silhouette unoccluded.
    const reveal=frame.id==='ice'&&frame.gesturing?Math.sin(Math.PI*Math.min(1,Math.max(0,(frame.elapsed-.42)/1.42))):0
    accent.visible=reveal>.01
    material.opacity=.68*reveal
    const cam=eyeMode?hands.camera:camera
    const horizontal=new T.Vector3().setFromMatrixColumn(cam.matrixWorld,0)
    const vertical=new T.Vector3().setFromMatrixColumn(cam.matrixWorld,1)
    const faceX=root.getObjectByName('head')?.getWorldPosition(new T.Vector3()).project(cam).x??0
    for(const [i,name] of ['Chama','Chama suporte'].entries()){
      const socket=root.getObjectByName(name)
      const palm=socket?.getWorldPosition(new T.Vector3())
      fills[i].intensity=palm?1.2*reveal:0
      if(palm)fills[i].position.copy(palm).addScaledVector(vertical,.07)
      for(let j=0;j<3;j++){
        const mesh=crystals[i*3+j]
        mesh.visible=!!palm
        if(!palm)continue
        // Place the crystals away from the face in camera space, not by
        // anatomical left/right (which reverses in an oblique view).
        const side=palm.clone().project(cam).x>=faceX?1:-1
        mesh.position.copy(palm).addScaledVector(horizontal,side*(.09+.033*j)).addScaledVector(vertical,.045+.025*Math.sin(j*2.15+frame.elapsed*3))
        mesh.rotation.set(j*.73+frame.elapsed*.55,i+j*.41,side*.25)
        mesh.scale.set(.65+.10*j,.95+.12*j,.65+.10*j)
      }
    }
    // Render the real frozen scene. No draw/age/effects/climate/probe update.
    this.display.present(this.scene,hands?.active?hands.scene:undefined,hands?.camera,camera)
  }
  endRankVignette(){
    if(!this.rankView)return
    const {light,accent,geometry,material,fills}=this.rankView
    light.removeFromParent();light.dispose()
    accent.removeFromParent();geometry.dispose();material.dispose();for(const fill of fills)fill.dispose()
    this.cast?.endRankPreview()
    this.rankView=null
    this.display.post?.reset()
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
    monitor.event(
      'projeteisHostis',
      g.shots.reduce((n, b) => n + Number(b.kind === 'enemy'), 0),
    )
    monitor.event('avisosAtaque', g.warnings.length)
    this.camera(dt, film)
    monitor.mark('câmera')
    this.cast.draw(t, this.cam, this.outside, speakFace, jaw)
    monitor.mark('personagens')
    this.effects(dt)
    monitor.mark('partículas')
    monitor.event('particulasAtivas', this.magic.stats.count)
    this.animateLevel(t, dt, this.cam)
    monitor.mark('cenário')
    const hands = this.cast.hero.run.viewmodel
    this.display.present(this.scene, hands?.active ? hands.scene : undefined, hands?.camera)
    if (this.display.probesEnabled) {
      const { x, z } = g.p
      this.display.updateProbes(
        this.scene,
        g.climate.state,
        new T.Vector3(x, ground(g.field, x, z) + 4.15, z),
      )
    }
  }
}
