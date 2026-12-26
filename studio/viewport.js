import * as T from '@travessia/engine/three'
import { Display, streakBatch } from '@travessia/engine/graphics'
import {
  actors,
  bodyMesh,
  jacket,
  clipMixer,
  eyeDrawRange,
  humanRig,
  humanHead,
  portraitTextures,
  landMotion,
} from '@travessia/engine/humans'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { sweepCamera, turn } from '@travessia/engine'
import { extent } from './world.js'

const colors = { block: 0x8aa6b9, ball: 0xf6bd66, target: 0xf0745c, platform: 0x7d9e9a }
const geometries = {
  block: new T.BoxGeometry(1, 1, 1),
  ball: new T.SphereGeometry(0.5, 24, 16),
  target: new T.CylinderGeometry(0.5, 0.5, 1, 24),
  platform: new T.BoxGeometry(2, 0.18, 2),
}

export async function loadGLB(buffer) {
  const view = new DataView(buffer)
  if (
    view.byteLength < 20 ||
    view.getUint32(0, true) !== 0x46546c67 ||
    view.getUint32(4, true) !== 2 ||
    view.getUint32(8, true) !== view.byteLength ||
    view.getUint32(16, true) !== 0x4e4f534a ||
    view.getUint32(12, true) > view.byteLength - 20
  )
    throw Error('Arquivo GLB inválido.')
  const doc = JSON.parse(
    new TextDecoder().decode(new Uint8Array(buffer, 20, view.getUint32(12, true))),
  )
  if ([...(doc.buffers ?? []), ...(doc.images ?? [])].some((part) => part.uri != null))
    throw Error('Use um GLB com as malhas e texturas embutidas.')
  const { scene } = await new GLTFLoader().parseAsync(buffer, '')
  const box = new T.Box3().setFromObject(scene)
  const size = box.getSize(new T.Vector3())
  const max = Math.max(size.x, size.y, size.z)
  if (!(max > 0 && Number.isFinite(max))) throw Error('O GLB não tem uma malha visível.')
  const center = box.getCenter(new T.Vector3())
  const root = new T.Group()
  scene.scale.setScalar(1 / max)
  scene.position.set(-center.x / max, -box.min.y / max, -center.z / max)
  root.add(scene)
  return root
}

export function viewport(canvas, assets) {
  const display = new Display(canvas, { fov: 60, far: 180 })
  const { gl, cam } = display
  const scene = new T.Scene()
  scene.background = new T.Color(0x172733)
  scene.fog = new T.Fog(0x172733, 43, 105)
  const orbit = new OrbitControls(cam, canvas)
  orbit.target.set(0, 0.6, 0)
  cam.position.set(8, 9, 13)
  orbit.maxPolarAngle = Math.PI * 0.495
  orbit.minDistance = 1.6
  orbit.maxDistance = 60
  orbit.update()
  const sun = new T.DirectionalLight(0xffe2b5, 2.2)
  sun.position.set(-8, 14, 6)
  scene.add(sun, new T.HemisphereLight(0xc4dffc, 0x50514a, 1.7))
  const terrain = new T.Mesh(
    undefined,
    new T.ShaderMaterial({
      uniforms: { contact: { value: new T.Vector3(0, 0, 0) }, contour: { value: 0 } },
      vertexShader: `varying vec3 p;
      void main() { p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
      fragmentShader: `varying vec3 p; uniform float contour; uniform vec3 contact;
      float grid(vec2 pos) {
        vec2 w = max(fwidth(pos), vec2(.0001));
        vec2 d = abs(fract(pos - .5) - .5) / w;
        return 1. - min(1., min(d.x, d.y));
      }
      void main() {
        vec3 col = mix(vec3(.067,.098,.113), vec3(.098,.153,.155), clamp((p.y+3.)/6.,0.,1.)*contour);
        col += vec3(.042,.06,.069)*grid(p.xz) + vec3(.052,.08,.09)*grid(p.xz/5.);
        col = mix(col, vec3(.18,.33,.40), .65*max(1.-smoothstep(.025,.065,abs(p.x)), 1.-smoothstep(.025,.065,abs(p.z))));
        col = mix(col, vec3(.027,.051,.075), smoothstep(14.,56.,length(cameraPosition-p)));
        vec2 delta=p.xz-contact.xy;
        col*=1.-contact.z*exp(-dot(delta,delta)*7.);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
    }),
  )
  scene.add(terrain)
  const objects = new T.Group()
  scene.add(objects)
  const indicator = new T.Box3Helper(new T.Box3(), 0xffd584)
  indicator.visible = false
  scene.add(indicator)
  const ray = new T.Raycaster()
  const mouse = new T.Vector2()
  const projectiles = streakBatch(200)
  const amber = new T.Color(0xffa443)
  const tail = new T.Vector3()
  scene.add(projectiles.mesh)
  const visuals = new Map()
  let actorData, portraits, selected, player
  const viewOffset = new T.Vector3()
  const playerEye = new T.Vector3()
  const editPosition = new T.Vector3()

  function makeHead(rig, owned) {
    const skin = new T.MeshLambertMaterial({ color: 0xbf9277 })
    const { head, neck, detail } = humanHead(rig, { skin, texture: portraits[0], face: 0 })
    const hair = new T.Mesh(
      new T.SphereGeometry(1, 22, 14, 0, Math.PI * 2, 0, 1.95),
      new T.MeshLambertMaterial({ color: 0x33251e }),
    )
    hair.scale.set(0.119, 0.15, 0.121)
    hair.position.set(0, 0.003, -0.039)
    hair.rotation.x = -0.32
    head.add(hair)
    owned.push(skin, hair.geometry, hair.material)
    detail.traverse((obj) => {
      if (obj.isMesh) owned.push(obj.geometry, obj.material)
    })
    return { head, neck }
  }
  function dressed(rig, owned, blue) {
    const coat = new T.Color(blue ? 0x386586 : 0x487962),
      trousers = new T.Color(0x313746)
    const skin = new T.Color(0xbf9277),
      shoes = new T.Color(0x211f23)
    const mesh = bodyMesh(rig.root, rig.skeleton, actorData.man, {
      omit: (x, y) => y > 1.02 && y < 1.4 && Math.abs(x) < 0.19,
      color: (x, y) =>
        y < 0.13 ? shoes : y < 0.99 ? trousers : y > 1.54 || Math.abs(x) > 0.65 ? skin : coat,
    })
    const suit = jacket(rig, { color: coat, trousers, trim: new T.Color(0xd4b27b) })
    owned.push(mesh.geometry, mesh.material, suit.geometry, suit.material, rig.skeleton)
    return { mesh, suit }
  }
  function removeObj(visual) {
    objects.remove(visual.root)
    for (const disposable of visual.owned) disposable.dispose()
  }
  function put(e, foundation) {
    const root = new T.Group()
    const owned = []
    let animate
    if (e.kind === 'actor') {
      const rig = humanRig(root, actorData.man)
      dressed(rig, owned, false)
      makeHead(rig, owned)
      const mixer = clipMixer(rig.root, { idle: actorData.clips.idle })
      animate = (time) => mixer.pose({ idle: 1 }, time)
      animate(0)
    } else if (e.kind === 'glb') root.add(clone(assets.get(e.asset).model))
    else {
      const material = new T.MeshStandardMaterial({ color: colors[e.kind], roughness: 0.76 })
      owned.push(material)
      const mesh = new T.Mesh(geometries[e.kind], material)
      mesh.position.y = e.kind === 'platform' ? 0.09 : 0.5
      root.add(mesh)
      if (foundation) {
        const footing = new T.Mesh(geometries.block, material)
        footing.scale.set(2, foundation.height / e.scale, 2)
        footing.position.y = -footing.scale.y / 2
        root.add(footing)
      }
    }
    root.userData.id = e.id
    root.scale.setScalar(e.scale)
    root.rotation.y = T.MathUtils.degToRad(e.kind === 'platform' ? 0 : e.yaw)
    objects.add(root)
    visuals.set(e.id, { root, owned, animate })
  }
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    gl.setDrawingBufferSize(w, h, Math.min(devicePixelRatio, 1.5, Math.sqrt(1.7e6 / (w * h))))
    cam.aspect = w / h
    cam.updateProjectionMatrix()
  }
  new ResizeObserver(resize).observe(canvas)

  return {
    async prepareActor() {
      if (!actorData) [actorData, portraits] = await Promise.all([actors(), portraitTextures()])
    },
    resize,
    beginPlayer(field) {
      if (player) this.endPlayer()
      const root = new T.Group()
      scene.add(root)
      const rig = humanRig(root, actorData.man)
      const owned = []
      const { mesh, suit } = dressed(rig, owned, true)
      const floor = (x, z) => {
        let y = field.height(x, z)
        for (const o of player.supports)
          if (
            o.walkable &&
            o.top <= player.root.position.y + 0.025 &&
            Math.hypot(x - o.x, z - o.z) < o.r
          )
            y = Math.max(y, o.top)
        return y
      }
      player = {
        root,
        mesh,
        suit,
        supports: [],
        owned,
        ...makeHead(rig, owned),
        field,
        range: eyeDrawRange(mesh, 1.45),
        animation: landMotion(rig, actorData.clips, floor, true),
        third: false,
        lastTime: 0,
      }
      editPosition.copy(cam.position)
      orbit.enabled = false
    },
    endPlayer() {
      if (!player) return
      scene.remove(player.root)
      for (const disposable of player.owned) disposable.dispose()
      terrain.material.uniforms.contact.value.z = 0
      player = undefined
      cam.position.copy(editPosition)
      orbit.enabled = true
      orbit.update()
    },
    turnCamera() {
      if (player) player.third = !player.third
    },
    rebuild(doc, { field, foundations }) {
      terrain.geometry.dispose()
      const geo = new T.PlaneGeometry(extent * 2, extent * 2, field.resolution, field.resolution)
      geo.rotateX(-Math.PI / 2)
      const positions = geo.attributes.position
      for (let i = 0; i < positions.count; i++)
        positions.setY(i, field.height(positions.getX(i), positions.getZ(i)))
      terrain.geometry = geo
      terrain.material.uniforms.contour.value = Number(doc.relief === 'hills')
      for (const visual of visuals.values()) removeObj(visual)
      visuals.clear()
      for (const e of doc.entities) put(e, foundations.get(e.id))
    },
    select(id) {
      selected = id
    },
    pick(event, mode) {
      const box = canvas.getBoundingClientRect()
      mouse.set(
        (2 * (event.clientX - box.left)) / box.width - 1,
        1 - (2 * (event.clientY - box.top)) / box.height,
      )
      ray.setFromCamera(mouse, cam)
      if (mode === 'ground') return ray.intersectObject(terrain, false)[0]?.point
      let obj = ray.intersectObject(objects, true)[0]?.object
      while (obj && obj.parent !== objects) obj = obj.parent
      return obj?.userData.id
    },
    focus(id) {
      const visual = visuals.get(id)
      const target = visual
        ? new T.Vector3().copy(visual.root.position).add(new T.Vector3(0, 0.5, 0))
        : new T.Vector3(0, 0.6, 0)
      cam.position.add(target).sub(orbit.target)
      orbit.target.copy(target)
      orbit.update()
    },
    aim() {
      const direction = cam.getWorldDirection(new T.Vector3())
      const point = (player ? playerEye : cam.position).clone().addScaledVector(direction, 0.5)
      return { point, direction }
    },
    draw(sim, time, body) {
      if (player && body) {
        const { root, mesh, range, animation, field, third } = player
        const ground = field.height(body.x, body.z)
        root.position.set(body.x, ground + body.y, body.z)
        const dt = Math.max(0, time - player.lastTime)
        player.supports = sim.colliders()
        terrain.material.uniforms.contact.value.set(body.x, body.z, 0.65 / (1 + body.y * 3))
        const delta = turn(body.yaw, body.travel ?? body.yaw)
        const offset =
          third && body.moving > 0.1
            ? Math.abs(delta) > Math.PI * 0.65
              ? delta - Math.sign(delta) * Math.PI
              : delta
            : 0
        player.offset = ((player.offset || 0) - offset) * Math.exp(-dt * 13) + offset
        body.facing = body.yaw + player.offset
        root.rotation.y = Math.PI - body.facing
        playerEye.set(body.x, ground + body.y + 1.65, body.z)
        cam.position.copy(playerEye)
        cam.rotation.set(body.pitch, -body.yaw, 0, 'YXZ')
        if (third) {
          viewOffset.set(0.64, -0.32, 4.65).applyQuaternion(cam.quaternion)
          const stop = sweepCamera(
            body,
            playerEye.y,
            player.supports,
            field.height,
            viewOffset.x,
            viewOffset.y,
            viewOffset.z,
          )
          cam.position.addScaledVector(viewOffset, stop)
        }
        const external = third && cam.position.distanceToSquared(playerEye) > 0.35
        player.head.visible = player.neck.visible = external
        cam.updateMatrixWorld()
        player.suit.visible = external
        mesh.geometry.setDrawRange(0, external ? Infinity : range.arms)
        animation.pose(dt, time, body, true, external ? undefined : cam)
        player.lastTime = time
      }
      for (const { id, x, y, z } of sim.positions()) {
        const visual = visuals.get(id)
        visual.root.position.set(x, y, z)
        visual.animate?.(time)
      }
      const visual = visuals.get(selected)
      indicator.visible = !!visual && !player
      if (visual) indicator.box.setFromObject(visual.root)
      projectiles.begin()
      for (const shot of sim.shots) {
        const trail = Math.min(0.025, shot.age)
        tail.set(shot.x - shot.vx * trail, shot.y - shot.vy * trail, shot.z - shot.vz * trail)
        projectiles.segment(tail, shot, 0.025, amber, 0.95, 0.09)
      }
      for (const hit of sim.impacts)
        projectiles.point(hit, 0.13 + 0.7 * (0.24 - hit.life), amber, hit.life / 0.24)
      projectiles.end()
      if (!player) orbit.update()
      display.present(scene)
    },
  }
}
