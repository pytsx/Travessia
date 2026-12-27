import { worldStream } from '@travessia/engine'
import {
  brushTransform,
  splitInstances,
  instanceStream,
  passFilter,
  sceneAtmosphereDensity,
} from '@travessia/engine/graphics'
import * as T from '@travessia/engine/three'
import pack from '../assets/flora.gz'
import { random } from './mundo.js'

export async function plants() {
  const stream = new Blob([pack]).stream().pipeThrough(new DecompressionStream('gzip'))
  const assets = await new Response(stream).json()
  await Promise.all(
    Object.values(assets).map(async (a) => {
      const img = new Image()
      img.src = 'data:image/webp;base64,' + a.tex
      await img.decode()
      a.tex = new T.Texture(img)
      a.tex.flipY = false
      a.tex.wrapS = a.tex.wrapT = T.RepeatWrapping
      a.tex.colorSpace = T.SRGBColorSpace
      a.tex.needsUpdate = true
    }),
  )
  return assets
}

function geometry([data, indices], kind) {
  const geo = new T.BufferGeometry(),
    verts = [],
    uv = [],
    weights = []
  const tree = kind === 'wood' || kind === 'leaf'
  for (let k = 0; k < data.length; k += 5) {
    const [x, y, z, u, v] = data.slice(k, k + 5)
    verts.push(x, y, z)
    uv.push(u, v)
    const a = Math.max(0, tree ? y / 4.6 : kind === 'grass' ? y / 0.06 : y / 1.65)
    weights.push(a * a)
  }
  geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setAttribute('bend', new T.Float32BufferAttribute(weights, 1))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}
const amplitudes = { grass: 0.021, bush: 0.15, wood: 0.09, leaf: 0.09 }
function wind(mat, kind, clock, gustScale) {
  const amplitude = amplitudes[kind]
  mat.customProgramCacheKey = () => kind
  mat.onBeforeCompile = (s) => {
    s.uniforms.seasonTime = clock
    s.uniforms.gustScale = gustScale
    s.vertexShader =
      'uniform float seasonTime,gustScale;attribute float bend;\n' +
      s.vertexShader.replace(
        '#include <project_vertex>',
        `
 vec4 mvPosition=instanceMatrix*vec4(transformed,1.);
 vec2 site=mvPosition.xz;
 float t=seasonTime;
 float gust=.68+.32*sin(dot(site,vec2(.107,.083))-t*1.17);
 float wave=sin(dot(site,vec2(.27,.18))-t*2.18)+.33*sin(site.x*.79-t*3.61);
 float flutter=${kind === 'wood' ? '0.' : 'sin(dot(site,vec2(3.41,2.18))-t*6.1)*.18'};
 float sway=${amplitude}*bend*gustScale*gust*(.7+wave+flutter);
 mvPosition.xyz+=vec3(sway,-abs(sway)*.12,sway*.43);
 mvPosition=modelViewMatrix*mvPosition;
 gl_Position=projectionMatrix*mvPosition;
 `,
      )
  }
}
export function flora(scene, assets, game, high, volumes) {
  const { field: f, i } = game,
    rand = random(game.seed ^ 927489),
    clock = { value: 0 },
    gustScale = { value: 1 }
  const streams = new Map()
  const sets = { wood: [], leaf: [], stone: [], grass: [], bush: [] },
    obj = new T.Object3D()
  const patches = new Map()
  function plant(kind, x, y, z, sx, sy, sz, angle, r) {
    if (kind === 'grass') {
      const key = Math.floor(x / 8) + ',' + Math.floor(z / 8)
      if (!patches.has(key)) patches.set(key, [])
      patches.get(key).push(x, y, z, sx, sy, angle, r)
      return
    }
    sets[kind].push(descriptor(x, y, z, sx, sy, sz, angle, r))
  }
  function descriptor(x, y, z, sx, sy, sz, angle, r) {
    obj.position.set(x, y, z)
    obj.rotation.y = angle
    obj.scale.set(sx, sy, sz)
    obj.updateMatrix()
    return {
      x,
      z,
      m: obj.matrix.clone(),
      bounds: new T.Sphere(new T.Vector3(x, y + r * 0.67, z), r),
    }
  }
  for (const { x, y, z, r, h, kind, spin } of game.scenery) {
    if (kind === 'rock')
      plant('stone', x, y - 0.27 * h, z, 10 * r, 8 * h, 6.7 * r, spin, Math.max(r, h) * 1.6)
    if (kind === 'tree' || kind === 'cypress') {
      const w = ((0.54 + r * 0.56) * h) / 4.5
      plant('wood', x, y - 0.28, z, w, h / 4.5, w, spin, h * 0.86)
      if (i === 5 || rand() < 0.76) sets.leaf.push(sets.wood.at(-1))
    }
  }
  const gravel = random(game.seed ^ 24831)
  for (let j = 0; j < 125; j++) {
    const cx = gravel() * 112 - 56,
      side = gravel() < 0.5 ? -1 : 1
    if (Math.abs(cx) < 4) continue
    for (let k = 0; k < 6; k++) {
      const x = cx + (gravel() - 0.5) * 3,
        z = f.river(x) + side * (f.radius(x) + gravel() * 1.95 - 0.85)
      const r = 0.056 + 0.38 * gravel() ** 3
      plant('stone', x, f.bed(x, z) - 0.13 * r, z, 10 * r, 4 * r, 7 * r, gravel() * 6.28, 1.42 * r)
    }
  }
  if ([0, 4, 5].includes(i)) {
    for (let k = 0; k < 24000; k++) {
      const x = rand() * 114 - 57,
        z = rand() * 114 - 57,
        bank = f.bank(x, z)
      if (
        bank < 0.26 ||
        Math.abs(x - f.path(z)) < 1.85 ||
        (Math.abs(x) < 5 && Math.abs(z - f.crossing) < 10)
      )
        continue
      const y = f.bed(x, z)
      if (k < 580 && Math.abs(x) > 4 && Math.abs(z) < 54) {
        const s = (0.49 + rand() * 0.76) * (i === 4 ? 0.72 : 1)
        plant('bush', x, y - 0.14 * s, z, s, s, s, rand() * 6.28, s * 1.7)
      } else if (Math.sin(x * 0.9 + z * 0.42) + Math.cos(z * 1.64) > -0.54 || bank < 2) {
        const s = 4.4 + rand() * 4
        plant('grass', x, y - 0.045, z, s, s, s, rand() * 6.28, 0.66)
        if (bank < 2.4 || rand() < 0.29)
          for (let j = 0; j < 3; j++) {
            const u = x + rand() * 0.64 - 0.32,
              v = z + rand() * 0.64 - 0.32
            plant('grass', u, f.bed(u, v) - 0.04, v, s, s * 0.84, s, rand() * 6.28, 0.7)
          }
      }
    }
  }
  // Enclose the same spheres used by the fine test, including streamed
  // grass. A rejected cell can skip every distance, LOD and light test.
  const scratchBox = new T.Box3()
  function cellBounds(items) {
    const box = new T.Box3()
    for (const o of items) box.union(o.bounds.getBoundingBox(scratchBox))
    return box
  }
  const radius = high ? 4 : 3
  for (const [key, items] of patches) patches.set(key, new Float32Array(items))
  const capacity = Array.from(patches.values(), (a) => a.length / 7)
    .sort((a, b) => b - a)
    .slice(0, (2 * radius + 1) ** 2)
    .reduce((n, k) => n + k, 0)
  const cover = patches.size
    ? worldStream({
        size: 8,
        radius,
        budget: 10,
        seed: game.seed,
        sampleTerrain: (x, z) => f.bed(x, z),
        loadSector(key, { x, z, lod, seed }) {
          const data = patches.get(key),
            items = []
          if (data)
            for (let k = lod * (seed & 1) * 7; k < data.length; k += 7 * (1 + lod)) {
              const [u, y, v, s, h, a, r] = data.subarray(k, k + 7)
              items.push(descriptor(u, y, v, s, h, s, a, r))
            }
          return { x: x * 8 + 4, z: z * 8 + 4, items, box: cellBounds(items) }
        },
      })
    : null
  // Repacking on every capture is experimental for large foliage batches.
  const mirrorCull = new URLSearchParams(globalThis.location?.search).get('mirrorCull') === '1'
  const bendPlant = brushTransform()
  const batches = []
  for (const [kind, objects] of Object.entries(sets)) {
    if (!objects.length && !(kind === 'grass' && cover)) continue
    const rock = kind === 'stone',
      wood = kind === 'wood',
      grass = kind === 'grass',
      leaf = kind === 'leaf'
    const asset = assets[kind],
      autumn = i === 0
    const tint = rock
      ? i < 4
        ? 0x998780
        : 0xcfc3aa
      : wood
        ? 0xb8a490
        : autumn
          ? 0xb58d56
          : i === 4
            ? 0xffcf79
            : 0xe5ffb8
    const mat = new T.MeshLambertMaterial({
      map: asset.tex,
      color: tint,
      side: T.DoubleSide,
      alphaTest: grass || leaf ? 0.31 : 0,
    })
    mat.userData.vertexDaylight = true
    if (!rock) wind(mat, kind, clock, gustScale)
    const meshes = asset.lods.map((lod, k) => {
      const mesh = new T.InstancedMesh(geometry(lod, kind), mat, grass ? capacity : objects.length)
      mesh.frustumCulled = false
      mesh.userData.excludeReflection = grass
      mesh.receiveShadow = true
      if (leaf || grass) mesh.renderOrder = 5
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      scene.add(mesh)
      return mesh
    })
    if (grass) meshes[0].addEventListener('dispose', () => cover.dispose())
    // Sun visibility is independent of the eye. A tree behind the player can
    // still cast onto the river. Use a separate alpha-tested silhouette.
    if (!grass) {
      const depth = new T.MeshDepthMaterial({
        colorWrite: false,
        side: T.DoubleSide,
        map: leaf ? asset.tex : null,
        alphaTest: mat.alphaTest,
      })
      // The cached silhouette uses the neutral pose. The visible branches still sway.
      const lod = meshes[Math.min(meshes.length - 1, high && kind !== 'bush' ? 1 : 2)]
      const caster = new T.InstancedMesh(lod.geometry, depth, objects.length)
      caster.customDepthMaterial = depth
      caster.frustumCulled = false
      caster.castShadow = true
      caster.userData.staticShadow = true
      caster.layers.disableAll()
      caster.instanceMatrix.setUsage(T.DynamicDrawUsage)
      lod.geometry.computeBoundingBox()
      const shadowsByObject = objects
        .filter((o) => !rock || o.bounds.radius >= 0.65)
        .map((o) => ({
          o,
          box: lod.geometry.boundingBox.clone().applyMatrix4(o.m).expandByScalar(0.001),
        }))
      const shadows = instanceStream(caster)
      caster.userData.shadowCull = (frustum) => {
        caster.count = 0
        for (const { o, box } of shadowsByObject) {
          if (frustum.intersectsSphere(o.bounds) && frustum.intersectsBox(box)) shadows.push(o.m)
        }
        shadows.finish()
      }
      scene.add(caster)
    }
    const groups = !rock
      ? meshes.map((mesh) => {
          const bend = mesh.geometry.attributes.bend
          let peak = 0
          for (let k = 0; k < bend.count; k++) peak = Math.max(peak, bend.getX(k))
          // Maximum displacement from wind(), including the vertical and Z terms.
          const pair = splitInstances(mesh, volumes, peak * amplitudes[kind] * 6.35)
          if (mirrorCull && !grass)
            for (const m of [mesh, pair.outside])
              m.userData.mirrorCull = passFilter(m, peak * amplitudes[kind] * 6.35)
          scene.add(pair.outside)
          return pair
        })
      : null
    // A single distance check drops entire 8 m cells of ground cover.
    const cells = new Map()
    for (const o of objects) {
      const x = Math.floor(o.x / 8) * 8 + 4,
        z = Math.floor(o.z / 8) * 8 + 4,
        id = x * 256 + z
      if (!cells.has(id)) cells.set(id, { x, z, items: [] })
      cells.get(id).items.push(o)
    }
    for (const cell of cells.values()) cell.box = cellBounds(cell.items)
    const all = groups ? meshes.concat(groups.map((p) => p.outside)) : meshes
    for (const m of all) {
      m.renderOrder = meshes[0].renderOrder
      if (mirrorCull && rock) m.userData.mirrorCull = passFilter(m)
      streams.set(m, instanceStream(m))
    }
    batches.push({
      flexible: grass || kind === 'bush',
      cells: grass ? cover : cells,
      groups,
      all,
      meshes,
      near: kind === 'bush' ? 6 : high ? 20 : 13,
      mid: kind === 'bush' ? 15 : high ? 43 : 32,
      range: grass ? (high ? 26 : 18) : kind === 'bush' ? 45 : 115,
    })
  }
  const frustum = new T.Frustum(),
    vp = new T.Matrix4(),
    last = new T.Matrix4()
  let lastFog, lastRevision
  return (camera, changed) => {
    clock.value = game.climate.state.windTravel
    gustScale.value = game.climate.state.wind
    camera.updateMatrixWorld()
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    // Keep near silhouettes intact. Where fog absorbs over 70% of the
    // light, switch to the distant mesh. Bucket changes to avoid reuploads.
    const fogRange = Math.ceil(1.1 / Math.max(.0001,sceneAtmosphereDensity(scene)) / 2) * 2
    cover?.update(camera.position)
    if (!changed && lastRevision === cover?.revision && vp.equals(last) && lastFog === fogRange)
      return
    lastRevision = cover?.revision
    lastFog = fogRange
    last.copy(vp)
    frustum.setFromProjectionMatrix(vp)
    for (const { flexible, cells, meshes, groups, all, range, near, mid } of batches) {
      const middle = Math.max(near, Math.min(mid, fogRange))
      for (const m of all) m.count = 0
      for (const cell of cells.values()) {
        if (
          (cell.x - camera.position.x) ** 2 + (cell.z - camera.position.z) ** 2 >
          (range + 6) ** 2
        )
          continue
        if (!cell.items.length || !frustum.intersectsBox(cell.box)) continue
        for (const o of cell.items) {
          const d = (o.x - camera.position.x) ** 2 + (o.z - camera.position.z) ** 2
          if (
            (o.bounds.radius < 0.65 && d > 900) ||
            d > range * range ||
            !frustum.intersectsSphere(o.bounds)
          )
            continue
          const lod = Math.min(
            meshes.length - 1,
            o.bounds.radius < 0.65 ? 1 : d < near * near ? 0 : d < middle * middle ? 1 : 2,
          )
          const m = groups ? groups[lod].select(o.m) : meshes[lod]
          streams.get(m).push(o.m, flexible ? bendPlant(o.m, game.p) : o.m)
        }
      }
      for (const m of all) {
        m.visible = m.count > 0
        streams.get(m).finish()
      }
    }
  }
}
