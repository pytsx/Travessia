import * as T from 'three'

// Sparse, analytic specular probes, independent of the diffuse GI atlas.
// Sky radiance remains the live heavens(ray,world). Cache the dominant local
// point-source lobe at each node, never an extra scene draw or GPU readback.
// This approximation has no geometry/visibility information. Its only use is
// the missing fraction of a degraded planar capture.
const spacing = 8
const vectors = () => Array.from({ length: 4 }, () => new T.Vector3())
export function specularEnvironment(scene) {
  const centers = vectors(), directions = vectors(), colors = vectors()
  const uniforms = {
    localProbeCenter: {value:centers}, localProbeDirection: {value:directions},
    localProbeColor: {value:colors},
  }
  let slot = 0, power = 0, next = 0, last = -Infinity
  const delta = new T.Vector3()
  function incident(o) {
    if (!o.isPointLight || o.intensity <= 0) return
    delta.setFromMatrixPosition(o.matrixWorld).sub(centers[slot])
    const d = Math.max(.5, delta.length())
    if (delta.y <= 0 || (o.distance && d >= o.distance)) return
    const cutoff = o.distance ? (1-(d/o.distance)**4)**2 : 1
    const intensity = cutoff * o.intensity / d**o.decay
    const score = intensity * Math.max(o.color.r,o.color.g,o.color.b)
    if (score <= power) return
    power = score
    directions[slot].copy(delta).normalize()
    colors[slot].set(o.color.r,o.color.g,o.color.b).multiplyScalar(Math.min(intensity,1))
  }
  function reset() {
    for (const c of colors) c.setScalar(0)
    next = 0
    last = -Infinity
  }
  function update(frame, eye, plane) {
    if (frame-last>8) reset()
    if (frame < next || Math.abs(plane.normal.y)<.01) return
    last = frame
    next = frame+2
    slot = (slot+1)%4
    // Parity anchors every slot in world space across cell boundaries.
    const baseX = Math.floor(eye.x/spacing), baseZ = Math.floor(eye.z/spacing)
    const x = (baseX+((slot-baseX)&1))*spacing
    const z = (baseZ+(((slot>>1)-baseZ)&1))*spacing
    const n = plane.normal
    centers[slot].set(x,-(plane.constant+n.x*x+n.z*z)/n.y,z)
    colors[slot].setScalar(0)
    power = 0
    scene.traverseVisible(incident)
  }
  return {uniforms, update, reset}
}

export const localSpecularGLSL = `
#ifdef LOCAL_SPECULAR
uniform vec3 localProbeCenter[4],localProbeDirection[4],localProbeColor[4];
vec3 localSpecular(vec3 worldPoint, vec3 ray, float rough) {
  vec3 radiance=vec3(0.);
  for(int i=0;i<4;i++){
    vec3 d=abs(worldPoint-localProbeCenter[i]);
    vec3 w=max(vec3(0.),vec3(1.)-d/vec3(${spacing}.0,3.,${spacing}.0));
    float lobe=pow(max(0.,dot(ray,localProbeDirection[i])),mix(96.,12.,clamp(rough,0.,1.)));
    radiance+=localProbeColor[i]*w.x*w.y*w.z*lobe;
  }
  return radiance;
}
#endif
`
