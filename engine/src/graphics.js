import {withFogSkyRadiance} from './fog-sky-radiance.js'
import {renderSceneAtmosphere} from './atmosphere-runtime.js'
import {layerFogUniforms} from './layered-fog.js'
import { createIndirectLighting } from './indirect.js'
export { createIndirectLighting }
import { monitor } from './diagnostics.js'
import { rendererResourceEstimate } from './diagnostic-resources.js'
import { profiler, framePanel } from './performance.js'
import { resolution } from './resolution.js'
import { PostProcess, postSupported } from './post.js'
import { createCameraOptics } from './camera-optics.js'
import { createOpticalTargetResolver } from './optical-targets.js'
export { createOpticalTargetResolver, registerOpticalObject, registeredOpticalObjects } from './optical-targets.js'
export { createCameraOptics, opticalProfile } from './camera-optics.js'
import { renderWorld } from './reflection.js'
import * as T from 'three'
import {canvasBackbuffer} from './canvas-size.js'
export {canvasBackbuffer} from './canvas-size.js'
export * from './sectors.js'
export { terrainHorizon } from './terrain-horizon.js'
export { followCamera } from './follow-camera.js'
export { createCameraImpact, projectileRecoil } from './camera-impact.js'
export { createCameraTension, createCameraChargeTension } from './camera-tension.js'
export { createCameraGait } from './camera-gait.js'
export { createCameraSlope } from './camera-slope.js'
export { createCameraTerrainStability } from './camera-terrain-stability.js'
export { projectedAreaMarker, createAreaMarkerLayer } from './area-markers.js'
export { sceneLighting } from './pipeline.js'
export { streakBatch } from './streaks.js'
export { instanceStream, passFilter } from './instances.js'
export * from './vegetation.js'
export { attachCutoutAOConfidence } from './cutout-ao.js'
export * from './meshes.js'
export * from './sky.js'
export {defineCloudProfile,sampleCloudProfile,defineStormAppearance,sampleStormAppearance,defineRainFogDensity,sampleRainFogDensity} from './cloud-profile.js'
export * from './atmosphere-visibility.js'
export * from './atmosphere-runtime.js'
export { daylight } from './daylight.js'
export * from './water.js'
export {configureReflections, invalidateReflections} from './reflection-budget.js'
export class Display {
  static forGame(canvas, spec, settings = {}) {
    const display = new Display(canvas, { ...spec.visuals, fov: spec.camera.fov, ...settings })
    if (spec.visuals.exposure !== 1) display.gl.toneMapping = T.LinearToneMapping
    display.gl.toneMappingExposure = spec.visuals.exposure
    return display
  }
  constructor(
    canvas,
    { fov = 70, near = 0.045, far = 365, quality = 1, postprocessing = false, opticalProfile = {}, depthOfField = false, focusMode = 'fixed', motionBlur = false, motion = true, surfaceSize } = {},
  ) {
    if(surfaceSize!==undefined&&typeof surfaceSize!=='function')throw TypeError('surfaceSize')
    this.surfaceSize=surfaceSize
    this.gl = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    })
    this.resizeBackbuffer=canvasBackbuffer(this.gl)
    this.backend = 'webgl2'
    const flags = new URLSearchParams(globalThis.location?.search)
    this.probesEnabled = flags.get('gi') === '1'
    if (flags.get('fps') === '1') this.panel = framePanel(canvas)
    if (flags.get('profile') === '1' || flags.get('fps') === '1')
      this.profile = profiler(this.gl.getContext(),monitor,{passes:flags.get('gpuPasses')==='1'})
    this.scale = 1
    this.adapt = resolution()
    this.gl.autoClear = false
    this.gl.shadowMap.type = T.PCFShadowMap
    this.cam = new T.PerspectiveCamera(fov, 1, near, far)
    this.quality = quality
    this.optics = createCameraOptics(opticalProfile)
    this.opticalTargetResolver = createOpticalTargetResolver()
    this.opticalTargets = null
    this.opticalPrefs = { depthOfField, focusMode, motionBlur, reducedMotion: !motion, paused: false }
    this.opticalTime = performance.now()
    this.onRestore = () => this.post?.reset()
    canvas.addEventListener('webglcontextrestored', this.onRestore)
    this.setPostprocessing(postprocessing)
    this.resize()
    if(typeof __TEST__!=='undefined'&&__TEST__){
      // Capture the next real application frame; no extra draw or override
      // is present in a release build. Test-only native fallback for A/B.
      Object.defineProperty(canvas,'__atmosphereProof',{configurable:true,value:Object.freeze({capture:(native=false)=>new Promise((resolve,reject)=>{
        if(this.atmosphereProof)reject(Error('Atmosphere capture already pending'))
        else this.atmosphereProof={native,resolve,reject}
      })})})
    }
  }
  resize(quality = this.quality, ...extra) {
    if (!Number.isInteger(quality) || quality < 0 || quality > 2) throw new RangeError('quality')
    if (quality !== this.quality) {
      this.adapt = resolution()
      this.scale = 1
    }
    this.quality = quality
    // A docked host supplies CSS logical extent and its unscaled pixel ratio.
    // The same owner handles host reactivation, ResizeObserver and adaptation.
    // A hidden surface is temporarily unavailable, never a full-window fallback.
    const surface=this.surfaceSize?.()
    if(this.surfaceSize&&!surface)return
    let w,h,resized=true
    if(surface){
      const {width,height,pixelRatio}=surface
      if(![width,height,pixelRatio].every(n=>Number.isFinite(n)&&n>0))throw RangeError('surfaceSize')
      w=width;h=height
      resized=this.resizeBackbuffer(w,h,(this.post?1:this.scale)*pixelRatio)
    }else{
      // Existing fullscreen game budget and backing behavior unchanged.
      w=innerWidth;h=innerHeight
      const budget=[0.65,1.35,2.55][quality]*1e6
      // The same backing store is used across fullscreen scene visits.
      // Avoid identical canvas attribute assignments at each visit.
      resized=this.resizeBackbuffer(w,h,(this.post?1:this.scale)*Math.min(devicePixelRatio,Math.sqrt(budget/(w*h))))
    }
    for (const cam of [this.cam, ...extra]) {
      if(!surface||resized||cam.aspect!==w/h){cam.aspect=w/h;cam.updateProjectionMatrix()}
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
    if (this.scale < 1) this.resize()
    return !!this.post
  }
  setOpticalTargets(targets, visibility) {
    this.opticalTargets={targets,visibility}
  }
  setOpticalPreferences(prefs = {}) {
    if(Object.hasOwn(prefs,'focusMode')){
      if(!['fixed','dynamic'].includes(prefs.focusMode))throw RangeError('optical focus mode')
      this.opticalPrefs.focusMode=prefs.focusMode
    }
    for (const key of ['depthOfField', 'motionBlur', 'reducedMotion', 'paused']) {
      if (Object.hasOwn(prefs,key)) {
        if (typeof prefs[key] !== 'boolean') throw TypeError('optical preference ' + key)
        this.opticalPrefs[key] = prefs[key]
      }
    }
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
      previous = gl.getRenderTarget(),
      face = gl.getActiveCubeFace?.() ?? 0,
      mip = gl.getActiveMipmapLevel?.() ?? 0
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
          withFogSkyRadiance(scene,gl,camera,()=>gl.render(scene,camera))
        } finally {
          gl.clear()
          gl.setScissorTest(enabled)
          gl.setScissor(scissor)
          gl.setViewport(viewport)
        }
      }
    } finally {
      if (rain) rain.visible = visible
      // Preserve the exact attachment owned by a caller of the prewarm,
      // including cube faces, array layers and nonzero mip levels.
      gl.setRenderTarget(previous, face, mip)
      target.dispose()
    }
  }
  setQuality(profile) {
    this.resize(profile)
  }
  present(scene, overlay, overlayCam, camera = this.cam) {
    if(typeof __TEST__!=='undefined'&&__TEST__&&this.atmosphereProof){
      const request=this.atmosphereProof;this.atmosphereProof=null
      const weather=()=>({density:scene.fog?.density??null,near:scene.fog?.near??null,far:scene.fog?.far??null,color:scene.fog?.color.toArray()??null})
      const before=weather();let optical
      const draw=()=>{optical={shape:layerFogUniforms.layerFogShape.value.toArray(),field:layerFogUniforms.layerFogField.value.toArray(),base:layerFogUniforms.layerFogBase.value.toArray(),offset:layerFogUniforms.layerFogOffset.value.toArray()};Display.prototype.presentScene.call(this,scene,overlay,overlayCam,camera)}
      try{this.post?.reset();if(request.native)draw();else renderSceneAtmosphere(scene,draw)
        request.resolve({before,after:weather(),optical,png:this.gl.domElement.toDataURL('image/png'),glError:this.gl.getContext().getError()})
      }catch(error){request.reject(error);throw error}finally{this.post?.reset()}
      return
    }
    return renderSceneAtmosphere(scene,()=>Display.prototype.presentScene.call(this,scene,overlay,overlayCam,camera))
  }
  presentScene(scene, overlay, overlayCam, camera) {
    monitor.mark('preparação visual')
    this.profile?.begin()
    monitor.mark('GPU: consulta anterior')
    const row=monitor.active
    const beforePrograms=row?this.gl.info.programs.length:0
    try {
      const next = this.adapt?.(performance.now())
      if (next !== undefined && next !== this.scale) {
        monitor.event('escala', next)
        this.scale = next
        if (!this.post) this.resize()
      }
      monitor.mark('render: resolução')
      // Direct rendering has no HDR optics. Preserve its minimal renderer
      // contract and do not run gaze/ramp work when the feature is absent.
      const targetSource=this.opticalTargets
      this.opticalTargets=null
      if (this.post) {
        const now=performance.now()
        const optical=this.optics.update(Math.max(0,(now-this.opticalTime)*.001),{...this.opticalPrefs,quality:this.quality})
        this.opticalTime=now
        const semantic=optical.enabled&&optical.aperture>0&&optical.farFocus===null&&!optical.focus&&targetSource
          ?this.opticalTargetResolver.sample(camera,targetSource.targets,now*.001,{clearSegment:targetSource.visibility})
          :null
        if(!targetSource||optical.farFocus!==null||optical.focus)this.opticalTargetResolver.reset()
        monitor.mark('render: óptica')
        return this.post.present(
          this.gl,
          scene,
          camera,
          this.quality,
          overlay,
          overlayCam,
          renderWorld,
          this.scale,
          optical,
          this.opticalPrefs.paused,
          semantic,
          this.profile?.stages,
        )
      }
      monitor.mark('render: óptica')
      const gpu=this.profile?.stages
      renderWorld(scene,this.gl,camera,this.quality,undefined,gpu)
      if (overlay) {
        this.gl.clearDepth()
        if(gpu)gpu.pass('hands',()=>this.gl.render(overlay,overlayCam));else this.gl.render(overlay, overlayCam)
      }
    } finally {
      if(!this.post)monitor.mark('sobreposição')
      this.profile?.end()
      monitor.mark('GPU: fechar consulta')
      if (monitor.active) {
        const row = monitor.active
        row.width = this.gl.domElement.width
        row.height = this.gl.domElement.height
        row.post = !!this.post
        row.quality = this.quality
        row.internalWidth = this.post ? this.post.world.width : row.width
        row.internalHeight = this.post ? this.post.world.height : row.height
        row.scale = this.scale
        row.backend = this.backend
        row.depthOfField = !!(this.post && this.opticalPrefs.depthOfField)
        row.motionBlur = !!(this.post && this.opticalPrefs.motionBlur)
        row.programs = this.gl.info.programs.length
        // Cache size delta is a clue, not timing of compilation or a GPU query.
        row.programsBefore = beforePrograms
        row.programsDelta = row.programs-beforePrograms
        row.geometries = this.gl.info.memory.geometries
        row.textures = this.gl.info.memory.textures
        if(monitor.wantsResources){
          try{monitor.resources(rendererResourceEstimate(this.gl,scene,{post:this.post,overlay}))}
          catch{monitor.resources({status:'unavailable'})}
          finally{monitor.mark('diagnóstico: recursos')}
        }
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
  // Fragment-only hook. Replacing this hook drops the batching guarantee.
  mat.onBeforeCompile.rigidInstances = true
  return mat
}

export { occluder } from './occlusion.js'
export { brushTransform, surfaceEffects, wetFinish } from './surface.js'

export { terrainSurfaceSteps, stageTerrainSurfaceEdit, terrainBlendMaterial } from './terrain-surface.js'

export { shallowWaterSurface } from './shallow-water-surface.js'

export { terrainSectorSteps, createTerrainResidency } from './terrain-sector.js'
