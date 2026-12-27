import { wetFinish, sectors } from '@travessia/engine/graphics'
import { waterSurface } from '@travessia/engine/graphics'
import * as T from '@travessia/engine/three'
import { extent, resolution } from './relevo.js'
import {finishSteps} from '@travessia/engine'
import { clamp } from './mundo.js'

function* soilSteps(scene, a, game, lights) {
  const { field: f, i } = game,
    n = resolution
  const geo = new T.PlaneGeometry(extent * 2, extent * 2, n, n)
  geo.rotateX(-Math.PI / 2)
  const { position: p, uv } = geo.attributes
  const mask = new Float32Array(p.count * 3)
  yield
  for (let k = 0; k < p.count; k++){if(k>0&&k%4096===0)yield;p.setY(k,f.heights[k])}
  yield
  geo.computeVertexNormals()
  yield
  const normal = geo.attributes.normal
  for (let k = 0; k < p.count; k++) {
    if(k>0&&k%2048===0)yield
    const x = p.getX(k),
      z = p.getZ(k)
    uv.setXY(k, x / 5, z / 5)
    const bank = f.bank(x, z),
      path = Math.abs(x - f.path(z))
    const trail = 1 - clamp((path - 1.14 + 0.23 * Math.sin(x * 4.2 + z * 1.6)) * 0.83, 0, 1)
    const cliff = clamp((0.977 - normal.getY(k)) * 3.5, 0, 1)
    mask[3 * k] = Math.max(cliff, 1 - clamp((bank - 0.5) / 2.8, 0, 1), trail * 0.76)
    mask[3 * k + 1] = clamp((bank + 0.3) * 0.85, 0, 1)
    mask[3 * k + 2] = 0.86 + 0.25 * trail + 0.1 * Math.cos(z * 0.41 + x * 0.38)
  }
  // Stamp contact shadows locally, independent of the number of grid vertices.
  let stamped=0
  for (const o of game.obstacles) {
    if(++stamped%24===0)yield
    const scale = n / (2 * extent),
      u = (o.x + extent) * scale,
      v = (o.z + extent) * scale
    for (let j = Math.floor(v) - 6; j <= v + 6; j++)
      for (let k = Math.floor(u) - 6; k <= u + 6; k++) {
        const d = ((j - v) ** 2 + (k - u) ** 2) / (scale * scale)
        mask[3 * (j * (n + 1) + k) + 2] *= 1 - 0.74 * Math.exp(-d / (o.r * o.r * 3 + 0.55))
      }
  }
  yield
  geo.setAttribute('color', new T.BufferAttribute(mask, 3))
  const tile = a.tex.tiles[[6, 4, 4, 1, 4, 6, 3, 3][i]]
  const material = new T.MeshPhongMaterial({
    map: tile,
    bumpMap: tile,
    bumpScale: i === 3 ? 0.055 : 0.19,
    vertexColors: true,
    color: [0xe6c2a8, 0xfba887, 0xe5a49a, 0x9ccaea, 0xffe0bf, 0xfffacc, 0x8f9ad8, 0xfff4e7][i],
    shininess: i === 3 ? 75 : 10,
    specular: i === 3 ? 0x44729b : 0x191914,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.rockTex = { value: a.tex.tiles[i === 3 ? 1 : 5] }
    shader.uniforms.trailTex = { value: a.tex.tiles[i >= 6 ? 3 : 4] }
    // Reuse the sampled height across a 2×2 fragment quad. The tile and
    // bump map have identical coordinates, so no additional taps are needed.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      T.ShaderChunk.normal_fragment_maps.replace(
        'dHdxy_fwd()',
        'bumpScale*vec2(dFdx(sampledDiffuseColor.r), dFdy(sampledDiffuseColor.r))',
      ),
    )
    shader.fragmentShader =
      'uniform sampler2D rockTex,trailTex;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
 // Use the footprint of the pixel for the low-frequency colour layers.
 // Keep the anisotropic tile at full detail for the actual surface normals.
 vec2 dx=dFdx(vMapUv),dy=dFdy(vMapUv);
 float footprint=.5*log2(max(1e-12,max(dot(dx,dx),dot(dy,dy))));
 float grainLevel=footprint+log2(float(textureSize(rockTex,0).x)*.67);
 vec3 grain=textureLod(rockTex,vMapUv.yx*.67,grainLevel).rgb;
 float edge=smoothstep(.18,.87,vColor.r+grain.g*.44-.09);
 vec3 grit=vec3(0.),large=vec3(0.);
 if(edge>0.&&vColor.r<1.)grit=textureLod(trailTex,vMapUv*1.26,footprint+log2(float(textureSize(trailTex,0).x)*1.26)).rgb;
 if(edge<1.)large=textureLod(map,vMapUv.yx*.293,footprint+log2(float(textureSize(map,0).x)*.293)).rgb;
 diffuseColor.rgb=mix(diffuseColor.rgb*(.75+large*1.2),mix(grit*1.58,grain*vec3(1.08,.96,.86),smoothstep(.74,1.,vColor.r))*diffuse,edge);
 diffuseColor.rgb*=vColor.b*mix(vec3(.33,.46,.45),vec3(1.),vColor.g);
 `,
      )
  }
  const surface = a.mesh(scene, geo, material, 0, 0, 0)
  surface.castShadow = false
  yield
  const cull = sectors(surface, n, n, 6, 6, false, 0, lights)
  yield
  const wet = wetFinish(...[surface.material].flat())
  return (...args) => {
    wet(game.environment.wet)
    cull(...args)
  }
}
function current(scene, a, game, sky) {
  const { field: f, i } = game,
    geo = new T.PlaneGeometry(1, 1, 396, 48),
    p = geo.attributes.position
  const depth = []
  for (let j = 0; j < p.count; j++) {
    const x = p.getX(j) * 138,
      z = f.river(x) - p.getY(j) * (f.radius(x) + 1.9) * 2
    p.setXYZ(j, x, f.surface(x), z)
    depth.push(Math.max(0, f.surface(x) - f.bed(x, z)))
  }
  geo.setAttribute('depth', new T.Float32BufferAttribute(depth, 1))
  const surface = waterSurface(scene, {
    geometry: geo,
    grid: { columns: 396, rows: 48, padding: 0.25 },
    sky,
    ripples: a.tex.water,
    plane: new T.Plane(new T.Vector3(0.012, 1, 0).normalize(), 0),
    current: f.current,
    frozen: f.frozen,
    roughness: f.frozen ? 0.18 : 0.31,
    field: f.swell,
    deep: [0x08373d, 0x530f09, 0x45132a, 0x6198bb, 0x185958, 0x087679, 0x283998, 0x65a6b7][i],
    shallow: [0x61948e, 0xf45b15, 0xc96a48, 0xd1f3ff, 0x8ac6ac, 0x65d9bc, 0x81bbeb, 0xf2edd0][i],
  })
  surface.mesh.renderOrder = -1
  return (t, camera) => {
    surface.cull(camera)
    const contacts = []
    for (const m of [game.p, ...game.friends, ...game.mobs]) {
      const depth = f.submerged(m, t, game.climate.state.swell)
      if (depth > 0.01 && m.hp > 0)
        contacts.push({
          x: m.x,
          z: m.z,
          strength: Math.min(1.42, 0.18 + m.moving * 0.27 + Math.abs(m.vy) * 0.14),
        })
    }
    surface.update(t, null, contacts)
  }
}
function crossing(env, a, game) {
  const f = game.field,
    stone = a.mat(game.i >= 4 ? '#aa9b7a' : '#534646'),
    gold = '@#ba8951'
  for (const x of [-1.78, 1.78]) {
    const at = (z) => [x, f.deck(z) - 0.27, z]
    for (let k = -6; k < 6; k += 3) {
      a.beam(env, [x, -0.34, f.crossing + k], at(f.crossing + k + 1.5), 0.112, stone, 'rod')
      a.beam(env, [x, -0.34, f.crossing + k + 3], at(f.crossing + k + 1.5), 0.112, stone, 'rod')
    }
  }
  for (let j = 0; j < 32; j++) {
    const z = f.crossing - 7.75 + j * 0.5
    for (let k = 0; k < 8; k++) {
      const cap = f.deck(z) - (1.99 * (k + 0.5)) / 8
      if (cap < -0.19) continue
      const sideBlock = a.mesh(
        env,
        'box',
        k % 2 ? stone : '#665847',
        0,
        cap - 0.21,
        z,
        4.1 + 0.7 * (k + 1),
        0.42,
        0.497,
      )
      sideBlock.rotation.x = Math.atan((f.deck(z - 0.25) - f.deck(z + 0.25)) * 2)
    }
    const block = a.mesh(
      env,
      'box',
      j % 3 ? stone : '#635345',
      0,
      f.deck(z) - 0.19,
      z,
      4.15,
      0.38,
      0.493,
    )
    block.rotation.x = Math.atan((f.deck(z - 0.25) - f.deck(z + 0.25)) * 2)
    for (const side of [-1, 1]) {
      const x = side * 2
      const cap = a.mesh(env, 'box', '#38251f', x, f.deck(z) + 0.065, z, 0.18, 0.16, 0.51)
      cap.rotation.x = block.rotation.x
      if (j % 6 === 0) {
        a.mesh(env, 'rod', stone, x, f.deck(z) - 1.02, z, 0.19, 3.33, 0.19)
        a.mesh(env, 'rod', gold, x, f.deck(z) + 0.59, z, 0.22, 0.079, 0.22)
      }
    }
  }
}
export function landscape(scene,env,a,game,sky,lights){return finishSteps(landscapeSteps(scene,env,a,game,sky,lights))}
export function* landscapeSteps(scene, env, a, game, sky, lights) {
  const cull = yield* soilSteps(scene, a, game, lights)
  crossing(env, a, game);yield
  const water = current(scene, a, game, sky);yield
  return (t, camera) => {
    water(game.time, camera)
    cull(camera)
  }
}
