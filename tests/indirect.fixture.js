import { Display, daylight } from '@travessia/engine/graphics'
import * as T from '@travessia/engine/three'

export async function probe(sampleMs = 0) {
  const opened = performance.now()
  const canvas = document.createElement('canvas')
  const display = new Display(canvas, { quality: 1, fov: 45 })
  display.adapt = () => 1
  const scene = new T.Scene()
  scene.background = new T.Color(0x373945)
  const rig = daylight(scene, {
    sky: { starDir: { value: new T.Vector3(1, 1, 0.5).normalize() }, rain: { value: 0 } },
    span: 18,
    range: 22,
    color: 0xffffff,
    fill: 0xffffff,
    ground: 0xffffff,
    ambient: 0.75,
    strength: 0,
  })
  display.cam.position.set(0, 2, 7)
  display.cam.lookAt(0, 1.5, 0)
  function box(x, y, z, w, h, d, color) {
    const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshLambertMaterial({ color }))
    mesh.position.set(x, y, z)
    mesh.castShadow = mesh.receiveShadow = true
    scene.add(mesh)
    return mesh
  }
  box(0, -0.1, 0, 7, 0.2, 6, 0xbababa)
  box(0, 2, -2.6, 7, 4, 0.2, 0xbababa)
  box(-3.1, 2, 0, 0.2, 4, 5, 0xff1910)
  box(3.1, 2, 0, 0.2, 4, 5, 0x174cff)
  const bounce = new T.PointLight(0xffffff, 6, 3)
  bounce.position.set(2.1, 1.9, 0.4)
  scene.add(bounce)
  box(0, 1.3, -0.6, 0.15, 2.6, 3.8, 0x888888)
  const ball = new T.Mesh(
    new T.SphereGeometry(0.75, 40, 24),
    new T.MeshStandardMaterial({ color: 0xeeeeee, roughness: 1 }),
  )
  ball.position.set(-1.5, 0.8, 0)
  ball.receiveShadow = true
  ball.userData.excludeProbes = true
  scene.add(ball)
  function draw() {
    display.render(scene)
    const gl = display.gl.getContext()
    const data = new Uint8Array(canvas.width * canvas.height * 4)
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, data)
    if (gl.getError()) throw Error('WebGL error')
    return { data, url: canvas.toDataURL() }
  }
  async function measure() {
    const frame = () => new Promise(requestAnimationFrame)
    const submit = [],
      intervals = []
    const summarize = (values) => {
      values.sort((a, b) => a - b)
      const at = (p) => values[Math.ceil(values.length * p) - 1]
      return { median: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1) }
    }
    for (let i = 0; i < 20; i++) {
      await frame()
      display.render(scene)
    }
    let last = await frame()
    const start = last
    do {
      const t = performance.now()
      display.render(scene)
      submit.push(performance.now() - t)
      const now = await frame()
      intervals.push(now - last)
      last = now
    } while (last - start < sampleMs)
    return {
      elapsedMs: last - start,
      frames: intervals.length,
      frameMs: summarize(intervals),
      submitMs: summarize(submit),
      over33Percent: (100 * intervals.filter((n) => n > 1000 / 30).length) / intervals.length,
      heapBytes: performance.memory?.usedJSHeapSize ?? null,
    }
  }
  const before = draw()
  const report = { revision: T.REVISION, before: before.url }
  report.openMs = performance.now() - opened
  if (sampleMs) report.control = await measure()
  if (__PROBES__) {
    const gi = createGI(scene, display, { enabled: true, size: [5, 3, 4], intensity: 0.65 })
    const observer = new T.Vector3(0, 1.7, 0)
    for (let i = 0; i < 18; i++) gi.update({ safe: true }, observer)
    report.stats = { ...gi.stats }
    const after = draw()
    report.after = after.url
    if (sampleMs) report.withProbes = await measure()
    ball.position.x = 1.5
    const moved = draw()
    report.textures = []
    for (let i = 0; i < 3; i++) {
      gi.invalidate()
      observer.x = i % 2 ? -0.15 : 0.15
      for (let j = 0; j < 18; j++) gi.update({ safe: true }, observer)
      draw()
      report.textures.push(display.gl.info.memory.textures)
    }
    report.rebuilds = gi.stats.rebuilds
    gi.dispose()
    const control = draw()
    function delta(a, b, x) {
      const sums = [0, 0, 0]
      for (let i = x - 12; i < x + 12; i++)
        for (let j = 48; j < 72; j++) {
          const k = (j * canvas.width + i) * 4
          for (let c = 0; c < 3; c++) sums[c] += (a.data[k + c] - b.data[k + c]) / 576
        }
      return sums
    }
    report.left = delta(after, before, 103)
    report.right = delta(moved, control, 217)
    ball.position.x = -1.5
    report.restored = draw().data.every((v, i) => before.data[i] === v)
  }
  rig.dispose()
  display.dispose()
  return report
}
