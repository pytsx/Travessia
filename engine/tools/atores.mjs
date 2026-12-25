// Optional offline asset compiler. Source files and hashes in engine/licenses/Quaternius.txt.
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
globalThis.self = globalThis
globalThis.ProgressEvent = class {}
const load = (name) => readFileSync('.cache/rig/' + name)
function save(name, data) {
  const raw = JSON.stringify(data, (_, v) =>
    typeof v === 'number' ? Math.round(v * 100000) / 100000 : v,
  )
  const packed = gzipSync(raw, { level: 9 })
  writeFileSync('engine/assets/' + name + '.gz', packed)
  console.log(name, packed.length)
}
for (const [gender, name] of [
  ['Female', 'peregrina'],
  ['Male', 'peregrino'],
]) {
  const json = JSON.parse(load('Superhero_' + gender + '_FullBody.gltf'))
  for (const m of json.meshes) for (const p of m.primitives) delete p.material
  json.materials = []
  json.images = []
  json.textures = []
  json.buffers[0].uri =
    'data:application/octet-stream;base64,' + load(json.buffers[0].uri).toString('base64')
  const { scene } = await new GLTFLoader().parseAsync(JSON.stringify(json), '')
  let mesh
  scene.traverse((o) => {
    if (o.isSkinnedMesh && o.geometry.attributes.position.count > 4000) mesh = o
  })
  const { bones } = mesh.skeleton
  const rig = bones.map((b) => [
    b.name,
    bones.indexOf(b.parent),
    b.position.toArray(),
    b.quaternion.toArray(),
  ])
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes
  const remap = new Map(),
    points = [],
    joints = [],
    weights = [],
    indices = []
  const idx = mesh.geometry.index.array
  for (let i = 0; i < idx.length; i += 3) {
    const face = idx.slice(i, i + 3)
    if (face.every((k) => position.getY(k) > (gender === 'Male' ? 1.56 : 1.52))) continue
    for (const k of face) {
      if (!remap.has(k)) {
        remap.set(k, remap.size)
        points.push(...position.array.slice(k * 3, k * 3 + 3))
        joints.push(...skinIndex.array.slice(k * 4, k * 4 + 4))
        weights.push(...skinWeight.array.slice(k * 4, k * 4 + 4))
      }
      indices.push(remap.get(k))
    }
  }
  save(name, { rig, points, joints, weights, indices })
}
const { animations } = await new GLTFLoader().parseAsync(
  Uint8Array.from(load('UAL1_Standard.glb')).buffer,
  '',
)
const actions = {}
for (const [key, clip] of Object.entries({
  tread: 'Swim_Idle_Loop',
  swim: 'Swim_Fwd_Loop',
  sit: 'Sitting_Idle_Loop',
  idle: 'Idle_Loop',
  walk: 'Walk_Loop',
  run: 'Jog_Fwd_Loop',
  talk: 'Idle_Talking_Loop',
  attack: 'Sword_Attack',
  guard: 'Sword_Idle',
  cast: 'Spell_Simple_Shoot',
  prepare: 'Spell_Simple_Enter',
  death: 'Death01',
  hit: 'Hit_Chest',
})) {
  const a = animations.find((c) => c.name === clip)
  const tracks = a.tracks
    .filter(
      (t) =>
        t.name === 'pelvis.position' || (t.name.endsWith('.quaternion') && !t.name.includes('leaf')),
    )
    .map((t) => {
      t.optimize()
      return [t.name, Array.from(t.times), Array.from(t.values)]
    })
  actions[key] = [a.duration, tracks]
}
const { tread, swim, sit, ...land } = actions
save('movimentos', land)
save('water-motion', { tread, swim, sit })
