import * as T from 'three'

// World-space, camera-facing capsules. A zero-length segment is a soft point.
// Radius is in metres. Both endpoints use their own projected depth, so the
// ribbon stays attached when its ends are at different distances.
export function streakBatch(capacity, {mode = 'additive'} = {}) {
  if (!Number.isInteger(capacity) || capacity < 1) throw new RangeError('capacity')
  if (!['additive','alpha'].includes(mode)) throw new RangeError('streak blend mode')
  const geometry = new T.InstancedBufferGeometry()
  geometry.setAttribute(
    'position',
    new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3),
  )
  geometry.setIndex([0, 1, 2, 2, 1, 3])
  const stride = 12
  const data = new Float32Array(capacity * stride)
  const buffer = new T.InstancedInterleavedBuffer(data, stride).setUsage(T.DynamicDrawUsage)
  for (const [name, offset] of [
    ['startRadius', 0],
    ['endRadius', 4],
    ['tint', 8],
  ])
    geometry.setAttribute(name, new T.InterleavedBufferAttribute(buffer, 4, offset))
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: mode === 'alpha' ? T.NormalBlending : T.AdditiveBlending,
    vertexShader: `
    attribute vec4 startRadius,endRadius,tint;
    varying vec4 shade;
    varying vec2 coord;
    varying float span;
    void main(){
      vec3 a=(modelViewMatrix*vec4(startRadius.xyz,1.)).xyz;
      vec3 b=(modelViewMatrix*vec4(endRadius.xyz,1.)).xyz;
      bool ortho=projectionMatrix[3][3]==1.;
      float nearZ=ortho?(-1.-projectionMatrix[3][2])/projectionMatrix[2][2]
                       :-projectionMatrix[3][2]/(projectionMatrix[2][2]-1.);
      // Clip the centreline before projecting its tangent.
      if(a.z>nearZ && b.z>nearZ){gl_Position=vec4(2.,2.,2.,1.);return;}
      if(a.z>nearZ) a=mix(a,b,(nearZ-a.z)/(b.z-a.z));
      if(b.z>nearZ) b=mix(b,a,(nearZ-b.z)/(a.z-b.z));
      vec2 delta=ortho?b.xy-a.xy:b.xy/(-b.z)-a.xy/(-a.z);
      float len=length(delta);
      vec2 axis=len<1.e-6?vec2(1.,0.):delta/len;
      float u=position.x*.5+.5;
      float r=mix(startRadius.w,endRadius.w,u);
      vec3 p=mix(a,b,u);
      p.xy+=r*(axis*position.x+vec2(-axis.y,axis.x)*position.y);
      gl_Position=projectionMatrix*vec4(p,1.);
      span=len*(ortho?1.:min(-a.z,-b.z))/max(.00001,.5*(startRadius.w+endRadius.w));
      coord=vec2(u*span+position.x,position.y);
      shade=tint;
    }`,
    fragmentShader: `
    varying vec4 shade;
    varying vec2 coord;
    varying float span;
    void main(){
      vec2 offset=vec2(coord.x-clamp(coord.x,0.,span),coord.y);
      float rr=dot(offset,offset);
      float glow=pow(max(0.,1.-rr),3.);
      float core=exp(-32.*rr);
      ${mode === 'alpha'
        ? 'gl_FragColor=vec4(shade.rgb,shade.a*sqrt(max(0.,1.-rr)));'
        : 'gl_FragColor=vec4(shade.rgb*(1.+core*.6),clamp(shade.a*(glow*.42+core),0.,1.));'}
      #include <colorspace_fragment>
    }`,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.userData.excludeReflection = true
  geometry.instanceCount = 0
  const stats = { count: 0, dropped: 0, capacity }
  function segment(a, b, radius, color, opacity = 1, endRadius = radius) {
    if (stats.count === capacity) {
      stats.dropped++
      return false
    }
    const i = stride * stats.count++
    data[i] = a.x
    data[i + 1] = a.y
    data[i + 2] = a.z
    data[i + 3] = radius
    data[i + 4] = b.x
    data[i + 5] = b.y
    data[i + 6] = b.z
    data[i + 7] = endRadius
    data[i + 8] = color.r
    data[i + 9] = color.g
    data[i + 10] = color.b
    data[i + 11] = opacity
    return true
  }
  return {
    mesh,
    stats,
    segment,
    point(at, radius, color, opacity) {
      return segment(at, at, radius, color, opacity)
    },
    begin() {
      stats.count = stats.dropped = 0
    },
    end() {
      geometry.instanceCount = stats.count
      buffer.clearUpdateRanges()
      if (!stats.count) return
      buffer.addUpdateRange(0, stats.count * stride)
      buffer.needsUpdate = true
    },
  }
}
