import { daylight, dispose, Display } from '@travessia/engine/graphics'
import * as T from '@travessia/engine/three'

export function probe() {
  const report = []
  for (const quality of [0, 1, 2]) {
    const display = new Display(document.createElement('canvas'), { quality })
    // Compare shadow-composition paths at the same fixed pixel grid. The
    // real-time adaptive controller is tested independently, and a timing
    // threshold between these sequential A/B draws would change dimensions.
    display.adapt = () => 1
    const gl = display.gl
    const ctx = gl.getContext()
    // Fixed geometry, light direction, material and projection for both paths.
    function world(depthComposition) {
      const scene = new T.Scene()
      scene.background = new T.Color(0x293149)
      scene.fog = new T.FogExp2(0x293149, 0.02)
      const sky = {
        starDir: { value: new T.Vector3(0.5, 1, 0.7).normalize() },
        rain: { value: 0 },
      }
      const rig = daylight(scene, {
        sky,
        quality,
        depthComposition,
        span: 18,
        range: 22,
        color: 0xfff8ef,
        fill: 0x8899bb,
        ground: 0x394051,
      })
      const floor = new T.Mesh(
        new T.PlaneGeometry(60, 60).rotateX(-Math.PI / 2),
        new T.MeshPhongMaterial({ color: 0x8e9d80 }),
      )
      floor.receiveShadow = true
      scene.add(floor)
      const make = (x, y, z, staticShadow, alpha = false) => {
        const mat = new T.MeshPhongMaterial({ color: 0xdab597, side: T.DoubleSide })
        if (alpha) {
          const pixels = new Uint8Array(4 * 4 * 4).fill(255)
          for (let n = 0; n < 16; n++) pixels[n * 4 + 3] = (n + (n >> 2)) % 2 ? 255 : 0
          const map = new T.DataTexture(pixels, 4, 4)
          map.needsUpdate = true
          mat.map = map
          mat.alphaTest = 0.5
        }
        const mesh = new T.Mesh(
          alpha ? new T.PlaneGeometry(3, 3) : new T.BoxGeometry(1.7, 3, 1.6),
          mat,
        )
        mesh.castShadow = mesh.receiveShadow = true
        mesh.userData.staticShadow = staticShadow
        mesh.position.set(x, y, z)
        scene.add(mesh)
        return mesh
      }
      const trunk = make(-1, 1.5, 0, true)
      const foliage = make(-0.4, 3, -0.5, true, true)
      const actor = make(1, 1.5, 0.7, false)
      return { scene, rig, actor, trunk, foliage, sky }
    }
    const worlds = ['blit', 'draw'].map(world)
    display.cam.position.set(3, 5, 9)
    display.cam.lookAt(0, 0.65, 0)
    let copies = 0,
      seeds = 0,
      stateQueries = 0,
      composing = false
    const oldCopy = gl.copyTextureToTexture.bind(gl)
    const oldRender = gl.render.bind(gl)
    const getParameter = ctx.getParameter.bind(ctx)
    ctx.getParameter = (p) => {
      if (
        composing &&
        [
          ctx.UNPACK_ROW_LENGTH,
          ctx.UNPACK_IMAGE_HEIGHT,
          ctx.UNPACK_SKIP_PIXELS,
          ctx.UNPACK_SKIP_ROWS,
          ctx.UNPACK_SKIP_IMAGES,
        ].includes(p)
      )
        stateQueries++
      return getParameter(p)
    }
    gl.copyTextureToTexture = (...args) => {
      if (!args[0].isDepthTexture) return oldCopy(...args)
      copies++
      composing = true
      try {
        return oldCopy(...args)
      } finally {
        composing = false
      }
    }
    gl.render = (mesh, cam) => {
      if (mesh.material?.name !== 'Travessia · composição de profundidade')
        return oldRender(mesh, cam)
      seeds++
      composing = true
      try {
        return oldRender(mesh, cam)
      } finally {
        composing = false
      }
    }
    const channels = []
    const snapshots = []
    for (let frame = 0; frame < 6; frame++) {
      if (frame === 4) {
        display.cam.position.x += 8
        display.cam.lookAt(0, 0.65, 0)
      }
      const results = worlds.map(({ scene, rig, actor, trunk, foliage, sky }) => {
        if (frame === 3) {
          // Move the sun and explicitly invalidate the cached static layer.
          sky.starDir.value.set(-0.6, 1, 0.4).normalize()
          rig.invalidate()
        }
        if (frame === 5) {
          scene.remove(trunk, foliage)
          rig.invalidate()
        }
        actor.position.x = 1 - frame * 0.55
        actor.position.z = 0.7 - frame * 0.4
        rig.update(frame * 0.1)
        const prev = [copies, seeds, stateQueries]
        display.present(scene)
        const image = new Uint8Array(ctx.drawingBufferWidth * ctx.drawingBufferHeight * 4)
        ctx.readPixels(
          0,
          0,
          ctx.drawingBufferWidth,
          ctx.drawingBufferHeight,
          ctx.RGBA,
          ctx.UNSIGNED_BYTE,
          image,
        )
        const fog = new Uint8Array(rig.fog.width * rig.fog.height * 4)
        gl.readRenderTargetPixels(rig.fog, 0, 0, rig.fog.width, rig.fog.height, fog)
        if (ctx.getError() !== 0)
          throw Error('Erro WebGL na qualidade ' + quality + ' quadro ' + frame)
        channels.push([copies - prev[0], seeds - prev[1], stateQueries - prev[2]])
        return { image, fog }
      })
      function diff(a, b) {
        if (a.length !== b.length) throw Error('Comparação A/B com tamanhos diferentes: ' + a.length + ' / ' + b.length)
        let max = 0,
          n = 0,
          sum = 0
        for (let k = 0; k < a.length; k++) {
          const d = Math.abs(a[k] - b[k])
          max = Math.max(max, d)
          sum += d
          n += Number(d > 1)
        }
        return { max, mean: sum / a.length, largerThanOne: n, len: a.length }
      }
      const image = diff(results[0].image, results[1].image),
        fog = diff(results[0].fog, results[1].fog)
      snapshots.push({ image, fog })
    }
    // Keep the fixture nontrivial: fog data must contain lit volume.
    const { rig } = worlds[1]
    const fog = new Uint8Array(rig.fog.width * rig.fog.height * 4)
    gl.readRenderTargetPixels(rig.fog, 0, 0, rig.fog.width, rig.fog.height, fog)
    report.push({ quality, channels, snapshots, lit: fog.some((n) => n > 0) })
    for (const w of worlds) {
      w.scene.add(w.trunk, w.foliage)
      dispose(w.scene)
    }
    ctx.getParameter = getParameter
    gl.copyTextureToTexture = oldCopy
    gl.render = oldRender
    display.dispose()
  }
  return report
}
