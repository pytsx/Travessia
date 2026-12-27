// Browser evidence only. Three independent Game instances and native Cast
// slots. No changes to body, weather, camera or materials in the application.
import * as T from '@travessia/engine/three'
import { fixedStep } from '@travessia/engine'
import { Game } from '../../games/divina-comedia/src/jogo.js'
import { fresh } from '../../games/divina-comedia/src/memoria.js'
import { Art, atlas } from '../../games/divina-comedia/src/arte.js'
import { Cast } from '../../games/divina-comedia/src/elenco.js'
import { bindGuide, guideIntent } from '../../games/divina-comedia/src/guide-behavior.js'
async function init() {
  const textures = await atlas()
  const renderer = new T.WebGLRenderer({
    canvas: document.querySelector('canvas'),
    antialias: true,
    preserveDrawingBuffer: true,
  })
  renderer.setSize(1248, 460)
  const cameras = []
  for (const mode of ['original', 'guide', 'guide-weather']) {
    const game = new Game({ ...fresh('Luz', true), seeds: { 0: 234890 } })
    bindGuide(game, mode)
    game.climate.set('storm')
    await game.prepareMotion()
    const scene = new T.Scene()
    scene.background = new T.Color(0x343f42)
    const sun = new T.DirectionalLight(0xffe6c6, 2.6)
    sun.position.set(-2, 4, 5)
    const rim = new T.DirectionalLight(0xb9e1ff, 3)
    rim.position.set(1, 3, -2)
    scene.add(sun, rim, new T.HemisphereLight(0xfff2dd, 0xaca9a4, 1.65))
    const cast = new Cast(scene, new Art(textures), game),
      slot = cast.friends[0]
    const g = game.guide,
      h = game.field.height(g.x, g.z)
    const camera = new T.PerspectiveCamera(31, 416 / 460, 0.02, 20)
    camera.position.set(g.x - 0.6, h + 1.53, g.z + 1.38)
    camera.lookAt(g.x, h + 1.54, g.z)
    cameras.push({ game, scene, camera, slot, cast })
  }
  let tick = 0
  renderer.setScissorTest(true)
  window.run = (n) => {
    const frames = []
    for (const [i, { game, scene, camera, slot, cast }] of cameras.entries()) {
      for (let j = 0; j < n; j++) {
        game.tick(fixedStep)
        if (tick + j >= 395) cast.show(slot, game.guide, game.time, true, false, 0)
      }
      cast.updateBatches()
      renderer.setViewport(416 * i, 0, 416, 460)
      renderer.setScissor(416 * i, 0, 416, 460)
      renderer.render(scene, camera)
      const head = slot.group.getObjectByName('Head')
      const g = game.guide
      frames.push({
        pose: head.getWorldQuaternion(new T.Quaternion()).toArray(),
        pitch: slot.pose.lookPitch,
        position: [g.x, g.y, g.z, g.yaw],
        camera: camera.matrixWorld.toArray(),
        state: guideIntent(game, g)?.state ?? 'original',
      })
    }
    tick += n
    const pulse = cameras[0].game.climate.state.flash
    document.querySelector('#tick').textContent =
      'Tick ' + tick + '    /    clarão ' + Math.round(100 * pulse) + '%'
    document.querySelector('#action').textContent =
      frames[2].state === 'sky' ? 'Alerta · olhar para o alto' : 'Atenção ao viajante'
    return { frames, tick, pulse, gl: renderer.getContext().getError() }
  }
}
init().catch((e) => console.error(e.stack))
