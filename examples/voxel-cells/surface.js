import * as T from '@travessia/engine/three'

// Shared optical treatment for both views of this three-layer example.
// Keep the engine's groups, original typed arrays, physics and leases. The
// only new attribute is a visual interpolation of nearby positive samples.
export function blendTerrain(group, field, cellSize) {
  const palette = group.children[0].material
  const result = new T.MeshStandardMaterial({ roughness: 1, metalness: 0 })
  const vary = 'varying vec3 cellWeights, site, siteNormal;\n'
  result.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute vec3 strata;\n' +
      vary +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ncellWeights = strata; site = position; siteNormal = normal;',
      )
    let declarations = '',
      samples = ''
    palette.forEach((mat, i) => {
      for (const [key, value] of Object.entries({
        albedo: mat.map,
        orm: mat.roughnessMap,
        bump: mat.normalMap,
      })) {
        declarations += 'uniform sampler2D ' + key + i + ';\n'
        shader.uniforms[key + i] = { value }
      }
      const map = mat.map
      declarations += 'uniform mat3 uvCell' + i + ';\n'
      const transform = new T.Matrix3().setUvTransform(0, 0, map.repeat.x, map.repeat.y, map.rotation, 0, 0)
      shader.uniforms['uvCell' + i] = { value: transform }
      samples += `
        if (cellWeights[${i}] > 0.0001) {
          mat3 uvFrame = uvCell${i};
          vec2 ax=(uvFrame*vec3(site.zy,1.)).xy;
          vec2 ay=(uvFrame*vec3(site.xz,1.)).xy;
          vec2 az=(uvFrame*vec3(site.xy,1.)).xy;
          vec3 gain = tri * cellWeights[${i}];
          soil += gain.x*texture2D(albedo${i},ax).rgb + gain.y*texture2D(albedo${i},ay).rgb + gain.z*texture2D(albedo${i},az).rgb;
          rough += dot(gain,vec3(texture2D(orm${i},ax).g,texture2D(orm${i},ay).g,texture2D(orm${i},az).g));
          vec2 bx=texture2D(bump${i},ax).xy*2.-1.;
          vec2 by=texture2D(bump${i},ay).xy*2.-1.;
          vec2 bz=texture2D(bump${i},az).xy*2.-1.;
          relief += ${mat.normalScale.x.toFixed(3)} * (gain.x*vec3(0.,bx.y,bx.x)+gain.y*vec3(by.x,0.,by.y)+gain.z*vec3(bz,0.));
        }\n`
    })
    shader.fragmentShader =
      vary +
      declarations +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
        vec3 tri=pow(abs(normalize(siteNormal)),vec3(4.));
        tri/=max(.0001,tri.x+tri.y+tri.z);
        vec3 soil=vec3(0.), relief=vec3(0.);
        float rough=0.;
        ${samples}
        diffuseColor.rgb *= soil;`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
        .replace(
          '#include <normal_fragment_maps>',
          `
        vec3 grad = mat3(viewMatrix)*relief;
        normal=normalize(normal+grad-normal*dot(grad,normal));`,
        )
  }
  result.customProgramCacheKey = () => 'cedro-pbr-v1'
  const origin = field.position(0, 0, 0)
  function update(source) {
    const samples = new Map(),
      weights = new Map()
    function blend(x, y, z) {
      const key = x + ',' + y + ',' + z
      if (weights.has(key)) return weights.get(key)
      const p = [x, y, z].map((v, i) => (v - origin[i]) / cellSize),
        low = p.map(Math.floor)
      const w = [0, 0, 0]
      for (let i = 0; i < 8; i++) {
        const a = low[0] + (i & 1),
          b = low[1] + ((i >> 1) & 1),
          c = low[2] + ((i >> 2) & 1)
        const idx = a + 128 * b + 16384 * c
        if (!samples.has(idx)) samples.set(idx, source.sample(a, b, c))
        const [d, m] = samples.get(idx)
        if (d > 0) w[m] += (1 - Math.abs(a - p[0])) * (1 - Math.abs(b - p[1])) * (1 - Math.abs(c - p[2]))
      }
      const total = w[0] + w[1] + w[2]
      if (!(total > 0)) throw Error('Missing material at crossing')
      const v = w.map((a) => a / total)
      weights.set(key, v)
      return v
    }
    for (const mesh of group.children) {
      if (mesh.material === result) continue
      const { geometry } = mesh,
        positions = geometry.attributes.position.array
      const strata = new Float32Array(positions.length)
      for (let i = 0; i < positions.length; i += 3)
        strata.set(blend(positions[i], positions[i + 1], positions[i + 2]), i)
      geometry.setAttribute('strata', new T.BufferAttribute(strata, 3))
      mesh.material = result
    }
  }
  return { update, dispose: () => result.dispose() }
}
