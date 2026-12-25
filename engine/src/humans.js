import * as T from 'three'
import male from '../assets/peregrino.gz'
import female from '../assets/peregrina.gz'
import land from '../assets/movimentos.gz'
import water from '../assets/water-motion.gz'
import castURI from '../assets/rostos.webp'
import anatomy from '../assets/anatomia.json'
import { canvas, group } from './meshes.js'
import { clamp } from './physics.js'
export { castURI }
export const aquaticActors = () => actors(water)
export async function portraitTextures() {
  const img = new Image()
  img.src = castURI
  await img.decode()
  const w = img.width / 3,
    h = img.height / 2
  return Array.from({ length: anatomy.uv.length }, (_, i) =>
    canvas(384, (ctx, n) =>
      ctx.drawImage(img, (i % 3) * w + 3, Math.floor(i / 3) * h + 3, w - 6, h - 6, 0, 0, n, n),
    ),
  )
}
async function decodeActors(buffers) {
  return Promise.all(
    buffers.map((data) =>
      new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).json(),
    ),
  )
}
async function loadActors(buffers) {
  if (typeof Worker === 'undefined') return decodeActors(buffers)
  let url, worker, timeout
  try {
    const source =
      'onmessage=async e=>{try{postMessage(await (' +
      decodeActors.toString() +
      ')(e.data))}catch{postMessage(null)}}'
    url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
    worker = new Worker(url)
    const result = await new Promise((resolve, reject) => {
      timeout = setTimeout(reject, 8000)
      worker.onmessage = (e) => resolve(e.data)
      worker.onerror = (e) => {
        e.preventDefault()
        reject()
      }
      worker.onmessageerror = reject
      worker.postMessage(buffers)
    })
    if (result) return result
  } catch {
    // Embedded pages may disallow blob workers. Keep the originals for fallback.
  } finally {
    clearTimeout(timeout)
    worker?.terminate()
    if (url) URL.revokeObjectURL(url)
  }
  return decodeActors(buffers)
}
export async function actors(library = land) {
  const [man, woman, tracks] = await loadActors([male, female, library])
  const clips = {}
  for (const [key, [length, curves]] of Object.entries(tracks)) {
    clips[key] = new T.AnimationClip(
      key,
      length,
      curves.map(([name, t, v]) =>
        name.endsWith('position')
          ? new T.VectorKeyframeTrack(name, t, v)
          : new T.QuaternionKeyframeTrack(name, t, v),
      ),
    )
  }
  return { man, woman, clips }
}
export function skin(root, skeleton, points, joints, weights, indices, uv, material, colors) {
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(joints, 4))
  geo.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  if (colors) geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const mesh = new T.SkinnedMesh(geo, material)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.boundingSphere = new T.Sphere(new T.Vector3(0, 1, 0), 1.85)
  mesh.bind(skeleton, new T.Matrix4())
  mesh.normalizeSkinWeights()
  root.add(mesh)
  return mesh
}

// Hidden high-detail rigs do not drive the distant silhouette. On re-entry
// update the whole chain before any depth, reflection or color draw.
class RigRoot extends T.Group {
  updateMatrixWorld(force) {
    if (this.visible) super.updateMatrixWorld(force)
  }
}
export function humanRig(parent, source) {
  const root = new RigRoot()
  parent.add(root)
  root.name = 'Humano'
  const list = source.rig.map(([name, , p, q]) => {
    const b = new T.Bone()
    b.name = name
    b.position.fromArray(p)
    b.quaternion.fromArray(q).normalize()
    return b
  })
  const bones = Object.fromEntries(list.map((b) => [b.name, b]))
  source.rig.forEach(([, index], i) => (list[index] || root).add(list[i]))
  // Inverse bind matrices must be in model space, independent of parent transforms.
  list[0].updateMatrixWorld(true)
  const skeleton = new T.Skeleton(list)
  function mount(name, x, y, z) {
    const bone = bones[name],
      o = group(bone)
    o.position.set(x, y, z).applyMatrix4(bone.matrixWorld.clone().invert())
    o.quaternion.copy(new T.Quaternion().setFromRotationMatrix(bone.matrixWorld)).invert()
    return o
  }

  return { root, bones, skeleton, mount, list }
}
export function bodyMesh(root, skeleton, source, { map = null, omit, color }) {
  const { points, joints, weights } = source
  // Three copies an index array into a typed attribute. Only allocate a
  // filtered list for clothing cutouts, never a temporary array per face.
  const indices = omit ? [] : source.indices,
    uv = [],
    colors = []
  if (omit) {
    const hidden = (i) => omit(points[i * 3], points[i * 3 + 1], points[i * 3 + 2])
    const faces = source.indices
    for (let k = 0; k < faces.length; k += 3) {
      const a = faces[k],
        b = faces[k + 1],
        c = faces[k + 2]
      if (!(hidden(a) && hidden(b) && hidden(c))) indices.push(a, b, c)
    }
  }
  for (let k = 0; k < points.length; k += 3) {
    const x = points[k],
      y = points[k + 1],
      z = points[k + 2]
    colors.push(...color(x, y, z).toArray())
    uv.push(0.5 + x * 0.46 + z * 0.42, y * 0.54)
  }
  return skin(
    root,
    skeleton,
    points,
    joints,
    weights,
    indices,
    uv,
    new T.MeshPhongMaterial({ vertexColors: true, map, shininess: 8, specular: 0x121016 }),
    colors,
  )
}
export function clipMixer(root, clips) {
  const mixer = new T.AnimationMixer(root)
  const actions = {}
  for (const [key, clip] of Object.entries(clips)) {
    const action = mixer.clipAction(clip).play()
    action.paused = true
    action.weight = 0
    actions[key] = action
  }

  const entries = Object.entries(actions)
  return {
    entries,
    mixer,
    actions,
    pose(weights, t) {
      for (const [id, a] of entries) {
        a.weight = weights[id] ?? 0
        a.enabled = a.weight > 0
        if (a.enabled) a.time = t % clips[id].duration
      }
      mixer.update(0)
    },
  }
}
export function faceMesh(head, texture, id) {
  const geo = new T.BufferGeometry()
  const coords = new T.Float32BufferAttribute(
    anatomy.points.flatMap(([x, y, z]) => [x * 0.016, y * 0.016, z * 0.017]),
    3,
  )
  geo.setAttribute('position', coords)
  geo.setAttribute('uv', new T.Float32BufferAttribute(anatomy.uv[id].flat(), 2))
  const inner = new Set([
    78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95,
  ])
  const tris = []
  for (let i = 0; i < anatomy.indices.length; i += 3) {
    const f = anatomy.indices.slice(i, i + 3)
    if (!f.every((k) => inner.has(k))) tris.push(...f)
  }
  geo.setIndex(tris)
  geo.computeVertexNormals()
  const skin = new T.MeshPhongMaterial({
    map: texture,
    color: new T.Color(1.28, 1.24, 1.23),
    shininess: 18,
    specular: 0x171310,
  })
  const face = new T.Mesh(geo, skin)
  face.castShadow = face.receiveShadow = true
  face.position.set(0, 0.006, 0.054)
  head.add(face)
  // Close the relaxed mouth and give the upper eyelids room to blink.
  for (const [upper, lower] of [
    [191, 95],
    [80, 88],
    [81, 178],
    [82, 87],
    [13, 14],
    [312, 317],
    [311, 402],
    [310, 318],
    [415, 324],
  ]) {
    coords.setY(lower, coords.getY(upper) - 0.0005)
  }
  const glints = [-1, 1].map((side) => {
    const dot = new T.Mesh(
      new T.SphereGeometry(0.0015, 5, 4),
      new T.MeshBasicMaterial({ color: 0xfcdfb6 }),
    )
    dot.position.set(side * 0.051 - 0.002, 0.049, 0.121)
    head.add(dot)
    return dot
  })
  const original = coords.array.slice()
  const lids = [
    [161, 163],
    [160, 144],
    [159, 145],
    [158, 153],
    [157, 154],
    [173, 155],
    [388, 390],
    [387, 373],
    [386, 374],
    [385, 380],
    [384, 381],
    [398, 382],
  ]
  const jaw = anatomy.points
    .map(([x, y], i) => [i, clamp((-y - 4.02) * 2, 0, 1) * (0.54 + 0.46 * Math.exp(-x * x * 0.25))])
    .filter(([, w]) => w)
  let last = 0,
    blink = 0
  return (t, amount) => {
    const close = clamp(1 - Math.abs(((t + id * 0.7) % 4.2) - 2.4) * 10, 0, 1)
    if (last === amount && blink === close) return
    last = amount
    blink = close
    for (const light of glints) light.visible = close < 0.35
    for (const [i, w] of jaw) coords.setY(i, original[i * 3 + 1] - 0.014 * w * amount)
    for (const [i, j] of lids)
      coords.setY(i, T.MathUtils.lerp(original[i * 3 + 1], original[j * 3 + 1], close))
    coords.needsUpdate = true
    geo.computeVertexNormals()
  }
}

export { Gait, footPlacement } from './locomotion.js'
export { upperBody, palmOffset } from './upper-body.js'
export { poseLayer } from './pose-layer.js'
