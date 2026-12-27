import { NormalBlending } from 'three'

// The HDR scene's alpha lane is reserved for surface AO confidence; its
// color, depth, lighting, and blended RGB remain native Three.js outputs.
// Negative confidence metadata cannot be confused with ordinary [0,1] alpha.
// Only an explicitly registered HDR scene target may carry this metadata.
const targets = new WeakMap(), attached = new WeakSet()
export function withCutoutAOTarget(target, scene, render) {
  const previous = targets.get(target)
  targets.set(target, scene)
  try { return render() }
  finally {
    if (previous) targets.set(target, previous)
    else targets.delete(target)
  }
}
export const isHDRWorldTarget=(target,scene)=>targets.get(target)===scene
function eligible(material) {
  return material?.alphaTest > 0 && !material.transparent &&
    material.blending === NormalBlending && material.depthWrite && material.colorWrite &&
    material.opacity === 1 && !material.alphaHash &&
    (material.isMeshLambertMaterial || material.isMeshPhongMaterial ||
      material.isMeshStandardMaterial || material.isMeshBasicMaterial)
}

// Authored thin alpha-cutout surfaces can have unreliable screen-space
// tangent planes. The caller declares their confidence, rather than changing
// hard alpha-test coverage, shadow/depth passes, or global AO strength.
// No change to materials in direct, reflection, transmission, or other targets.
export function attachCutoutAOConfidence(material, confidence) {
  if (!eligible(material) || !Number.isFinite(confidence) || confidence < 0 || confidence > 1 ||
      attached.has(material)) throw new TypeError('Invalid opaque cutout AO confidence')
  const beforeCompile = material.onBeforeCompile, beforeRender = material.onBeforeRender
  const oldKey = material.customProgramCacheKey, key = oldKey.call(material)
  const enabled = { value: false }, amount = { value: confidence }
  material.customProgramCacheKey = () => key + '-cutout-ao-confidence-v1'
  material.onBeforeCompile = function(shader, renderer) {
    beforeCompile.call(this, shader, renderer)
    const marker = '#include <dithering_fragment>'
    if (!shader.fragmentShader.includes(marker)) throw new Error('Missing cutout AO metadata output seam')
    shader.uniforms.cutoutAOEnabled = enabled
    shader.uniforms.cutoutAOConfidence = amount
    shader.fragmentShader = 'uniform bool cutoutAOEnabled;uniform float cutoutAOConfidence;\n' +
      shader.fragmentShader.replace(marker, marker +
        '\nif(cutoutAOEnabled)gl_FragColor.a=cutoutAOConfidence-1.;')
  }
  material.onBeforeRender = function(renderer, scene, ...args) {
    beforeRender.call(this, renderer, scene, ...args)
    enabled.value = targets.get(renderer.getRenderTarget()) === scene && eligible(this)
  }
  attached.add(material)
  material.needsUpdate = true
  return () => {
    if (!attached.delete(material)) return
    material.onBeforeCompile = beforeCompile
    material.onBeforeRender = beforeRender
    material.customProgramCacheKey = oldKey
    material.needsUpdate = true
  }
}
