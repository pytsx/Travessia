import { createIndirectLighting } from './indirect.js'
export { createIndirectLighting }
import { monitor } from './diagnostics.js'
import { profiler, framePanel } from './performance.js'
import { resolution } from './resolution.js'
import { PostProcess, postSupported } from './post.js'
import { validatePostProfile } from './post-profile.js'
import { renderWorld } from './reflection.js'
import * as T from 'three'
export * from './sectors.js'
export { followCamera } from './follow-camera.js'
export { sceneLighting } from './pipeline.js'
export { streakBatch } from './streaks.js'
export { instanceStream, passFilter } from './instances.js'
export * from './meshes.js'
export * from './sky.js'
export { daylight } from './daylight.js'
export * from './water.js'
export class Display {
  static forGame(canvas, spec, settings = {}) {
    const name = new URLSearchParams(globalThis.location?.search).get('look')
    const profile = name && Object.hasOwn(spec.visuals.postProfiles ?? {}, name) ? spec.visuals.postProfiles[name] : null
    const display = new Display(canvas, { ...spec.visuals, fov: spec.camera.fov, ...settings, postProfile: profile })
    if (spec.visuals.exposure !== 1) display.gl.toneMapping = T.LinearToneMapping
    display.gl.toneMappingExposure = spec.visuals.exposure
    return display
  }
  constructor(
    canvas,
    { fov = 70, near = 0.045, far = 365, quality = 1, postprocessing = false, postProfile = null } = {},
  ) {
    this.gl = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    })
    this.backend = 'webgl2'
    const flags = new URLSearchParams(globalThis.location?.search)
    this.probesEnabled = flags.get('gi') === '1'
    if (flags.get('fps') === '1') this.panel = framePanel(canvas)
    if (flags.get('profile') === '1' || flags.get('fps') === '1')
      this.profile = profiler(this.gl.getContext())
    this.scale = 1
    this.adapt = resolution()
    this.gl.autoClear = false
    this.gl.shadowMap.type = T.PCFShadowMap
    this.cam = new T.PerspectiveCamera(fov, 1, near, far)
    this.quality = quality
    this.onRestore = () => this.post?.reset()
    canvas.addEventListener('webglcontextrestored', this.onRestore)
    this.postProfile = validatePostProfile(postProfile)
    this.setPostprocessing(postprocessing)
    this.resize()
  }
  resize(quality = this.quality, ...extra) {
    if (!Number.isInteger(quality) || quality < 0 || quality > 2) throw new RangeError('quality')
    if (quality !== this.quality) {
      this.adapt = resolution()
      this.scale = 1
    }
    this.quality = quality
    const w = innerWidth,
      h = innerHeight,
      budget = [0.65, 1.35, 2.55][quality] * 1e6
    this.gl.setDrawingBufferSize(
      w,
      h,
      (this.post ? 1 : this.scale) * Math.min(devicePixelRatio, Math.sqrt(budget / (w * h))),
    )
    for (const cam of [this.cam, ...extra]) {
      cam.aspect = w / h
      cam.updateProjectionMatrix()
    }
  }
  get postprocessing() {
    return !!this.post
  }
  setPostprocessing(enabled) {
    if (enabled && postSupported(this.gl)) this.post ??= new PostProcess(this.postProfile)
    else if (this.post) {
      this.post.dispose()
      this.post = null
    }
    if (this.scale < 1) this.resize()
    return !!this.post
  }
  setPostProfile(value) {
    this.postProfile = validatePostProfile(value)
    this.post?.setProfile(this.postProfile)
  }
  updateProbes(scene, state, observer, safe = false) {
    if (!this.probesEnabled) return
    if (scene !== this.probeScene) {
      this.probes?.dispose()
      this.probeScene = scene
      this.probes = createIndirectLighting(scene, this, { enabled: true })
    }
    this.probeState = state
    this.probeCenter = observer
    this.probes.update({ rain: state.rain, day: state.day, safe }, observer)
    monitor.event('sondas', { ...this.probes.stats })
  }
  prepareProbe() {
    if (this.probes && !this.probes.stats.active) this.updateProbes(this.probeScene, this.probeState, this.probeCenter, true)
  }
  async loadProbes() {
    const current = this.probes
    while (current && current === this.probes && ['pending', 'baking'].includes(current.stats.status)) {
      this.prepareProbe()
      if (current.stats.status !== 'baking') break
      await new Promise(requestAnimationFrame)
    }
  }
  // Execute real depth, mirror and color draws before play. compileAsync alone
  // cannot warm driver pipelines specialized by attachment format.
  prime(scene, camera) {
    const gl = this.gl,
      previous = gl.getRenderTarget()
    const target = new T.WebGLRenderTarget(64, 36, {
      type: this.post ? T.HalfFloatType : T.UnsignedByteType,
    })
    const rain = scene.getObjectByName('Rain')
    const visible = rain?.visible
    try {
      if (rain) rain.visible = true
      gl.setRenderTarget(target)
      renderWorld(scene, gl, camera, this.quality)
      // Three compiles linear output for offscreen targets. Direct presentation
      // uses a separate sRGB program, including for a first storm or new actor.
      if (!this.post) {
        gl.setRenderTarget(null)
        gl.compile(scene, camera)
        // A linked program does not warm the driver's multisample pipeline.
        // Exercise the actual default attachment during loading, then erase
        // the small tile before the browser can composite the frame.
        const viewport = gl.getViewport(new T.Vector4())
        const scissor = gl.getScissor(new T.Vector4())
        const enabled = gl.getScissorTest()
        try {
          gl.setViewport(0, 0, 64, 36)
          gl.setScissor(0, 0, 64, 36)
          gl.setScissorTest(true)
          gl.clear()
          gl.render(scene, camera)
        } finally {
          gl.clear()
          gl.setScissorTest(enabled)
          gl.setScissor(scissor)
          gl.setViewport(viewport)
        }
      }
    } finally {
      if (rain) rain.visible = visible
      gl.setRenderTarget(previous)
      target.dispose()
    }
  }
  setQuality(profile) {
    this.resize(profile)
  }
  present(scene, overlay, overlayCam, camera = this.cam) {
    monitor.mark('preparação visual')
    this.profile?.begin()
    try {
      const next = this.adapt?.(performance.now())
      if (next !== this.scale) {
        monitor.event('escala', next)
        this.scale = next
        if (!this.post) this.resize()
      }
      if (this.post)
        return this.post.present(
          this.gl,
          scene,
          camera,
          this.quality,
          overlay,
          overlayCam,
          renderWorld,
          this.scale,
        )
      renderWorld(scene, this.gl, camera, this.quality)
      if (overlay) {
        this.gl.clearDepth()
        this.gl.render(overlay, overlayCam)
      }
    } finally {
      this.profile?.end()
      if (monitor.active) {
        const row = monitor.active
        row.width = this.gl.domElement.width
        row.height = this.gl.domElement.height
        row.post = !!this.post
        row.programs = this.gl.info.programs.length
        monitor.mark(this.post ? 'pós-processamento' : 'sobreposição')
      }
    }
  }
  render(scene, camera = this.cam) {
    return this.present(scene, undefined, undefined, camera)
  }
  dispose() {
    this.probes?.dispose()
    this.probeScene = this.probeState = this.probeCenter = this.probes = null
    this.gl.domElement.removeEventListener('webglcontextrestored', this.onRestore)
    this.post?.dispose()
    this.profile?.dispose()
    this.panel?.dispose()
    this.gl.dispose()
  }
}
export { waveTexture } from './ripples.js'
export { pointLightVolumes, splitInstances } from './lighting.js'
export { staticScenery, rigidScenery } from './scenery.js'
export { weather, rainfall } from './weather.js'

// Metallic props receive direct highlights and a broad sky/ground reflection.
// The uniform references follow the same light used by the diffuse pass.
export function alloy(color) {
  const mat = new T.MeshStandardMaterial({ color, roughness: 0.36, metalness: 0.54 })
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
#if NUM_HEMI_LIGHTS > 0
vec3 reflected=reflect(-normalize(vViewPosition),normal);
float skyFactor=smoothstep(-.52,.52,dot(reflected,hemisphereLights[0].direction));
vec3 env=mix(hemisphereLights[0].groundColor,hemisphereLights[0].skyColor,skyFactor);
outgoingLight+=env*material.specularColor*.22;
#endif
#include <opaque_fragment>`,
    )
  }
  return mat
}

export { occluder } from './occlusion.js'
export { brushTransform, surfaceEffects, wetFinish } from './surface.js'
