import * as T from '@travessia/engine/three'
import { Display } from '@travessia/engine/graphics'
import { animals } from './trial.js'
import { coat } from './coat.js'

// Same vertices and diagonal as terrainGrid and the Rapier height field.
function ground(field) {
  const vertices = [],
    faces = [],
    lines = [],
    colors = []
  const { step, resolution: n, heights } = field
  const point = (i, j) => [step * (i - n / 2), heights[i + j * (n + 1)], step * (j - n / 2)]
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      vertices.push(...point(i, j))
      const k = i + j * (n + 1)
      if (i < n && j < n) faces.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2)
      const c = new T.Color((Math.floor(i / 4) + Math.floor(j / 4)) % 2 ? 0x8b9e99 : 0x899c98)
      colors.push(c.r, c.g, c.b)
      if (i < n && j % 4 === 0) lines.push(...point(i, j), ...point(i + 1, j))
      if (j < n && i % 4 === 0) lines.push(...point(i, j), ...point(i, j + 1))
    }
  const model = new T.BufferGeometry()
  model.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  model.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  model.setIndex(faces)
  model.computeVertexNormals()
  const mesh = new T.Mesh(model, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }))
  mesh.receiveShadow = true
  const grid = new T.BufferGeometry()
  grid.setAttribute('position', new T.Float32BufferAttribute(lines, 3))
  const marks = new T.LineSegments(
    grid,
    new T.LineBasicMaterial({ color: 0xe7f5ed, transparent: true, opacity: 0.29 }),
  )
  marks.position.y = 0.002
  mesh.add(marks)
  return mesh
}

function pane(session, animal, index) {
  const scene = new T.Scene()
  scene.background = new T.Color(0xdbeae2)
  scene.fog = new T.Fog(0xdbeae2, 5.9, 9)
  const sun = new T.DirectionalLight(0xffe8cc, 2.27)
  sun.position.set(-2, 5, 3.2)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -2.65, right: 2.65, top: 2.65, bottom: -2.65, near: 0.1, far: 14 })
  sun.shadow.mapSize.set(512, 512)
  sun.shadow.normalBias = 0.006
  sun.shadow.bias = -0.0003
  const rim = new T.DirectionalLight(0xfff0cb, 1.48)
  rim.position.set(2, 2, -1)
  const { rig } = session.views[index]
  const skin = coat(rig, animals[animal].recipe, animal)
  scene.add(rig.root, ground(session.field), sun, rim, new T.HemisphereLight(0xfff5ea, 0xa69a8c, 1.62))
  const rings = session.states[index].legs.map(() => {
    const ring = new T.Mesh(
      new T.RingGeometry(0.084, 0.103, 24),
      new T.MeshBasicMaterial({ color: 0xdfff7a, side: T.DoubleSide }),
    )
    scene.add(ring)
    return ring
  })
  const tilt = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -Math.PI / 2)
  return {
    scene,
    draw(feet) {
      for (const [i, l] of session.states[index].legs.entries()) {
        const ring = rings[i]
        ring.visible = feet && l.planted
        ring.position.copy(l.contact)
        ring.position.y += 0.005
        ring.quaternion.copy(l.rotation).multiply(tilt)
      }
    },
    dispose() {
      skin.dispose()
      scene.traverse((o) => {
        o.geometry?.dispose()
        o.material?.dispose()
      })
      sun.shadow.dispose()
    },
  }
}

export function stage(canvas, count = 2) {
  const display = new Display(canvas, { fov: 31, far: 22 })
  display.adapt = () => 1
  const { gl, cam } = display
  const w = __TEST__ ? 544 : 736,
    h = (w * 5) / 8
  gl.setDrawingBufferSize(w * count, h, 1)
  gl.shadowMap.enabled = true
  cam.aspect = w / h
  cam.position.set(-5.14, 1.56, 1.21)
  cam.lookAt(0, 0.55, 0.09)
  cam.updateProjectionMatrix()
  let panes = []
  function clear() {
    for (const p of panes) p.dispose()
    panes = []
  }
  return {
    bind(session, name) {
      clear()
      panes = session.views.map((_, i) => pane(session, count === 2 && !i ? 'fox' : name, i))
    },
    draw(feet) {
      let calls = 0
      gl.setScissorTest(true)
      for (const [i, p] of panes.entries()) {
        gl.setViewport(i * w, 0, w, h)
        gl.setScissor(i * w, 0, w, h)
        p.draw(feet)
        display.present(p.scene)
        calls += gl.info.render.calls
      }
      gl.setScissorTest(false)
      return calls
    },
    gl,
    dispose() {
      clear()
      display.dispose()
    },
  }
}
