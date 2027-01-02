// Optional offline asset compiler. Source files and hashes in engine/licenses/Quaternius.txt.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
globalThis.self = globalThis
globalThis.ProgressEvent = class {}
const manifest = readFileSync('engine/licenses/Quaternius.txt','utf8')
function load(name) {
  const data = readFileSync('.cache/rig/' + name)
  const hash = createHash('sha256').update(data).digest('hex')
  if (!manifest.split('\n').includes(hash + '  ' + name)) throw Error('Unexpected input: '+name)
  return data
}
function save(name, data) {
  const raw = JSON.stringify(data, (_, v) =>
    typeof v === 'number' ? Math.round(v * 100000) / 100000 : v,
  )
  const packed = gzipSync(raw, { level: 9 })
  writeFileSync('engine/assets/' + name + '.gz', packed)
  console.log(name, packed.length)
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
  talk: 'Idle_Talking_Loop',
  attack: 'Sword_Attack',
  guard: 'Sword_Idle',
  cast: 'Spell_Simple_Shoot',
  prepare: 'Spell_Simple_Enter',
  death: 'Death01',
  hit: 'Hit_Chest',
  'crouch-idle': 'Crouch_Idle_Loop',
  'crouch-walk': 'Crouch_Fwd_Loop',
  drive: 'Driving_Loop',
  'kneel-work': 'Fixing_Kneeling',
  torch: 'Idle_Torch_Loop',
  interact: 'Interact',
  pickup: 'PickUp_Table',
  push: 'Push_Loop',
  'sit-enter': 'Sitting_Enter',
  'sit-idle': 'Sitting_Idle_Loop',
  'sit-exit': 'Sitting_Exit',
  'sit-talk': 'Sitting_Talking_Loop',
  'walk-formal': 'Walk_Formal_Loop',
  dance: 'Dance_Loop',
  roll: 'Roll',
  'hit-head': 'Hit_Head',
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
