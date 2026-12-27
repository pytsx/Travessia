import * as T from '@travessia/engine/three'
import { Display } from '@travessia/engine/graphics'
import { random } from '../../engine/src/physics.js'
import { foxSkin } from './skin.js'
import recipe from './fox.json' with { type: 'json' }

function clearing(scene) {
  const rng = random(372)
  const ground = new T.Group()
  scene.add(ground)
  const field = new T.Mesh(new T.PlaneGeometry(50, 50), new T.MeshStandardMaterial({ color: 0x9d9c69 }))
  field.rotation.x = -Math.PI / 2
  field.receiveShadow = true
  ground.add(field)
  const parts = []
  function add(geometry, color, x, y, z) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    g.deleteAttribute('uv')
    const rgb = new T.Color(color).toArray()
    g.setAttribute(
      'color',
      new T.Float32BufferAttribute(
        Array.from({ length: g.attributes.position.count * 3 }, (_, i) => rgb[i % 3]),
        3,
      ),
    )
    parts.push(g.translate(x, y, z))
  }
  const trees = []
  for (let i = 0; i < 110; i++) {
    const x = 2.4 + rng() * 13,
      z = (rng() - 0.5) * 23,
      s = 0.5 + rng()
    const start = parts.length
    add(new T.CylinderGeometry(0.075 * s, 0.14 * s, 5, 7), 0x46393a, x, 2.49, z)
    for (let j = 0; j < 3; j++) {
      add(
        new T.ConeGeometry((0.86 - j * 0.12) * s, 1.9 * s, 7),
        [0x173f39, 0x29554b, 0x345e50][j],
        x,
        (1.6 + j * 0.66) * s,
        z,
      )
    }
    for (let j = start; j < parts.length; j++) trees.push(z)
  }
  for (let i = 0; i < 85; i++) {
    const x = 1.75 + rng() * 4.3,
      z = (rng() - 0.5) * 13,
      s = 0.08 + rng() * 0.52
    add(new T.DodecahedronGeometry(s).scale(1.4, 0.72, 1), rng() > 0.45 ? 0x47543b : 0x686955, x, 0, z)
  }
  for (let i = 0; i < 900; i++) {
    const x = (rng() - 0.27) * 6,
      z = (rng() - 0.5) * 10
    const edge = Math.abs(x) + 0.12 * Math.sin(z * 4)
    if (edge < 0.77) continue
    const s = (0.03 + rng() * 0.15) * Math.min(edge - 0.5, 1)
    const color = rng() < 0.1 ? 0xe2ad48 : rng() > 0.54 ? 0x717735 : 0x9c9e44
    for (let j = -1; j <= 1; j++) {
      add(
        new T.ConeGeometry(0.16 * s, 1.7 * s, 4).rotateX(j * 0.5 + 0.1),
        color,
        x,
        s * 0.62,
        z + 0.2 * j * s,
      )
    }
  }
  for (let i = 0; i < 110; i++) {
    const x = (rng() - 0.5) * 2.5,
      z = (rng() - 0.5) * 7
    add(
      new T.IcosahedronGeometry(0.011 + rng() * 0.014).scale(0.94, 0.17, 1.65).rotateY(rng() * 6),
      rng() > 0.37 ? 0x76734f : 0xd5a849,
      x,
      0,
      z,
    )
  }
  const forest = new T.Mesh(
    T.mergeGeometries(parts),
    new T.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
    }),
  )
  ground.add(forest)
  // Trees grow vertically even when the support plane is inclined.
  const positions = forest.geometry.attributes.position
  const base = positions.clone()
  function incline(grade) {
    ground.rotation.x = -Math.atan(grade)
    const sin = Math.sin(ground.rotation.x),
      cos = Math.cos(ground.rotation.x)
    let i = 0
    for (const [j, pivot] of trees.entries()) {
      const end = i + parts[j].attributes.position.count
      for (; i < end; i++) {
        const y = base.getY(i),
          z = base.getZ(i) - pivot
        positions.setY(i, y * cos + z * sin)
        positions.setZ(i, pivot + z * cos - y * sin)
      }
    }
    positions.needsUpdate = true
    forest.geometry.computeVertexNormals()
    forest.geometry.computeBoundingSphere()
  }
  return { ground, incline }
}

export function stage(canvas) {
  const display = new Display(canvas, { fov: 27, far: 40 })
  const { cam, gl } = display
  display.adapt = () => 1
  gl.shadowMap.enabled = true
  gl.setDrawingBufferSize(1280, 720, 1)
  cam.aspect = 16 / 9
  cam.position.set(-5.23, 1.38, 1.19)
  cam.lookAt(0, 0.51, 0.12)
  cam.updateProjectionMatrix()
  const scene = new T.Scene()
  scene.background = new T.Color(0xcedfcc)
  scene.fog = new T.FogExp2(0xc4dbcc, 0.071)
  scene.add(new T.HemisphereLight(0xfff5e3, 0x92837a, 1.67))
  const sun = new T.DirectionalLight(0xffecd4, 2.36)
  sun.position.set(-2, 5, 4)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, near: 0.5, far: 13 })
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.normalBias = 0.006
  sun.shadow.bias = -0.00028
  scene.add(sun)
  const rim = new T.DirectionalLight(0xffd9a5, 1.68)
  rim.position.set(2, 1, -2)
  scene.add(rim)
  const { ground, incline } = clearing(scene)
  const rings = Array.from({ length: 4 }, () => {
    const ring = new T.Mesh(
      new T.RingGeometry(0.078, 0.09, 28),
      new T.MeshBasicMaterial({ color: 0xceff8a, side: T.DoubleSide }),
    )
    ring.rotation.x = -Math.PI / 2
    ground.add(ring)
    return ring
  })
  let skin
  function bind(session, grade) {
    skin?.dispose()
    const { rig } = session.pilot
    skin = foxSkin(rig, recipe)
    scene.add(rig.root)
    incline(grade)
  }
  function draw(state, contacts) {
    const cos = Math.cos(ground.rotation.x)
    for (const [i, l] of state.legs.entries()) {
      rings[i].visible = contacts && l.planted
      rings[i].position.set(l.contact.x, 0.003, l.contact.z / cos)
    }
    display.present(scene)
    return gl.info.render
  }
  function dispose() {
    skin?.dispose()
    ground.traverse((node) => {
      node.geometry?.dispose()
      node.material?.dispose()
    })
    sun.shadow.dispose()
    display.dispose()
  }
  return { bind, draw, dispose, gl }
}
