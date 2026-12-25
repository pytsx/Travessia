import { Vector2, ACESFilmicToneMapping } from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'

// Run the real shared world path once including reflection, culling and fog.
export function composerTrial(gl) {
  const composer = new EffectComposer(gl)
  const size = gl.getDrawingBufferSize(new Vector2())
  composer.setPixelRatio(1)
  composer.setSize(size.x, size.y)
  let ao
  return {
    reset() {},
    present(renderer, scene, camera, quality, overlay, overlayCam, drawWorld) {
      if (!ao) {
        ao = new GTAOPass(scene, camera, size.x, size.y)
        composer.addPass(ao)
        composer.addPass(new UnrealBloomPass(size, 0.2, 0.4, 1))
        composer.addPass(new OutputPass())
      }
      ao.scene = scene
      ao.camera = camera
      const original = gl.getRenderTarget(),
        tone = gl.toneMapping
      try {
        gl.setRenderTarget(composer.readBuffer)
        drawWorld(scene, gl, camera, quality)
        if (overlay) {
          gl.clearDepth()
          gl.render(overlay, overlayCam)
        }
        gl.toneMapping = ACESFilmicToneMapping
        composer.render(1 / 60)
      } finally {
        gl.toneMapping = tone
        gl.setRenderTarget(original)
      }
    },
    dispose() {
      for (const pass of composer.passes) pass.dispose()
      composer.dispose()
    },
  }
}
