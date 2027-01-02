import * as T from 'three'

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
