import { Display } from '@travessia/engine/graphics'
import * as T from '@travessia/engine/three'

// A matte wall with a 16 cm relief, later turned into a bright emitter.
// Read linear values before tone mapping so display settings do not affect assertions.
export function probe() {
  const canvas = document.createElement('canvas'),
    d = new Display(canvas, { postprocessing: true })
  const scene = new T.Scene(),
    p = d.post,
    gl = d.gl,
    c = gl.getContext()
  const wall = new T.Mesh(new T.PlaneGeometry(20, 20), new T.MeshBasicMaterial())
  const box = new T.Mesh(new T.BoxGeometry(1.2, 1.2, 0.16), new T.MeshBasicMaterial())
  scene.add(wall, box)
  wall.position.z = -3
  box.position.z = -2.92
  wall.material.color.setScalar(0.12)
  box.material.color.setScalar(0.12)
  function sample(t, channel = 0) {
    const data = new Float32Array(t.width * t.height * 4)
    gl.setRenderTarget(t)
    c.readPixels(0, 0, t.width, t.height, c.RGBA, c.FLOAT, data)
    gl.setRenderTarget(null)
    let min = Infinity,
      max = -Infinity
    for (let i = channel; i < data.length; i += 4) {
      min = Math.min(min, data[i])
      max = Math.max(max, data[i])
    }
    return [min, max]
  }
  d.present(scene)
  const ao = sample(p.ao),
    base = sample(p.near),
    normal = sample(p.meters[1 - p.index])[0]
  box.material.color.setRGB(4.5, 2.2, 0.8)
  d.present(scene)
  const bright = sample(p.bright),
    hdr = sample(p.world),
    halo = sample(p.near),
    far = sample(p.far)
  wall.material.color.setScalar(0.009)
  box.material.color.setScalar(0.009)
  p.previous.time -= 0.1
  d.present(scene)
  const adapt = sample(p.meters[1 - p.index])[0]
  d.cam.position.z += 2.5
  d.present(scene)
  const dark = sample(p.meters[1 - p.index])[0]
  // A 0.35-pixel line against a distant wall is missed on the last
  // sample. Its partial coverage must survive in the accumulated image.
  d.cam.position.z = 0
  wall.position.z = -150
  wall.scale.setScalar(40)
  wall.material.color.setScalar(1)
  const pixel = 200 / (canvas.height * d.cam.projectionMatrix.elements[5])
  box.position.set(0, 0.5 * pixel, -100)
  box.scale.set(80, (0.35 * pixel) / 1.2, 1)
  for (let i = 0; i < 8; i++) d.present(scene)
  const single = sample(p.world)[0]
  const accumulated = sample(p.history[1 - p.index])[0]
  gl.setSize(233, 129, false)
  d.present(scene)
  const size = [p.world.width, p.world.depthTexture.image.width, p.samples]
  d.adapt = () => 0.75
  for (let i = 0; i < 8; i++) d.present(scene)
  const rebuilt = p.history[1 - p.index]
  const reconstructed = [p.world.width, rebuilt.width, rebuilt.height, ...sample(rebuilt)]
  d.cam.rotation.y = 1.2
  d.present(scene)
  const afterCut = p.u.historyWeight.value,
    error = c.getError()
  d.dispose()
  return {
    ao,
    base,
    normal,
    bright,
    hdr,
    halo,
    far,
    adapt,
    dark,
    single,
    accumulated,
    size,
    reconstructed,
    afterCut,
    error,
  }
}
