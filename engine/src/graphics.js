import { PostProcess, postSupported } from './post.js'
import { renderWorld } from './reflection.js'
import * as T from 'three'
export * from './sectors.js'
export * from './meshes.js'
export * from './sky.js'
export { daylight } from './daylight.js'
export * from './water.js'
export class Display {
  constructor(
    canvas,
    { fov = 70, near = 0.045, far = 365, quality = 1, postprocessing = true } = {},
  ) {
    this.gl = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    })
    this.gl.autoClear = false
    this.gl.shadowMap.type = T.PCFShadowMap
    this.cam = new T.PerspectiveCamera(fov, 1, near, far)
    this.quality = quality
    this.onRestore = () => this.post?.reset()
    canvas.addEventListener('webglcontextrestored', this.onRestore)
    this.setPostprocessing(postprocessing)
    this.resize()
  }
  resize(quality = this.quality, ...extra) {
    this.quality = quality
    const w = innerWidth,
      h = innerHeight,
      budget = [0.65, 1.35, 2.55][quality] * 1e6
    this.gl.setPixelRatio(Math.min(devicePixelRatio, Math.sqrt(budget / (w * h))))
    this.gl.setSize(w, h, false)
    for (const cam of [this.cam, ...extra]) {
      cam.aspect = w / h
      cam.updateProjectionMatrix()
    }
  }
  get postprocessing() {
    return !!this.post
  }
  setPostprocessing(enabled) {
    if (enabled && postSupported(this.gl)) this.post ??= new PostProcess()
    else if (this.post) {
      this.post.dispose()
      this.post = null
    }
    return !!this.post
  }
  present(scene, overlay, overlayCam) {
    if (this.post)
      return this.post.present(
        this.gl,
        scene,
        this.cam,
        this.quality,
        overlay,
        overlayCam,
        renderWorld,
      )
    renderWorld(scene, this.gl, this.cam, this.quality)
    if (overlay) {
      this.gl.clearDepth()
      this.gl.render(overlay, overlayCam)
    }
  }
  dispose() {
    this.gl.domElement.removeEventListener('webglcontextrestored', this.onRestore)
    this.post?.dispose()
    this.gl.dispose()
  }
}
export { waveTexture } from './ripples.js'
export { pointLightVolumes, splitInstances } from './lighting.js'
export { staticScenery } from './scenery.js'
export { weather } from './weather.js'
