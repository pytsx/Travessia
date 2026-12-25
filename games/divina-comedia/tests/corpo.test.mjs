import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import * as T from '@travessia/engine/three'

const tmp = mkdtempSync('.rig-')
let runtime
try {
  const output = join(tmp, 'test.mjs')
  await build({
    stdin: {
      contents:
        "export {actors,outfit} from './games/divina-comedia/src/corpo.js'; export {Art} from './games/divina-comedia/src/arte.js'",
      resolveDir: process.cwd(),
    },
    loader: { '.webp': 'empty', '.gz': 'binary' },
    external: ['three', 'three/*'],
    bundle: true,
    format: 'esm',
    outfile: output,
  })
  runtime = await import(pathToFileURL(output))
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
const data = await runtime.actors()
function actor(id, region, player = false) {
  const scene = new T.Group(),
    body = new T.Group()
  scene.add(body)
  const tex = new T.Texture()
  const a = new runtime.Art({
    sky: tex,
    actors: data,
    armor: Array(4).fill(tex),
    tiles: [tex, tex],
    light: tex,
  })
  const m = {
    kind: player ? 'player' : id === 5 ? 'guarda' : 'friend',
    x: 0,
    z: 0,
    hp: 90,
    face: id,
    moving: 0,
    wind: 0,
    swing: 0,
  }
  const { run, bones } = runtime.outfit(a, body, m, id, '#243e56', '@#e3aa53', region)
  const model = body.getObjectByName('Humano')
  function play(state, talking = false) {
    Object.assign(m, state)
    for (let j = 0; j < 15; j++) run(1 / 30, talking)
    scene.updateMatrixWorld(true)
    assert.ok(Object.values(bones).every((b) => b.matrixWorld.elements.every(Number.isFinite)))
    return model.userData.action
  }
  return { play, bones, model }
}
test('Dez movimentos, dois corpos e pesos normalizados', () => {
  assert.equal(Object.keys(data.clips).length, 10)
  for (const rig of [data.man, data.woman]) {
    assert.equal(rig.rig.length, 65)
    assert.ok(rig.joints.every((n) => n >= 0 && n < 65))
    assert.ok(rig.indices.every((n) => n < rig.points.length / 3))
    for (let i = 0; i < rig.weights.length; i += 4)
      assert.ok(Math.abs(1 - rig.weights.slice(i, i + 4).reduce((a, b) => a + b, 0)) < 0.001)
  }
})
test('Os guias articulam mãos e pés, inclusive na subida', () => {
  for (const [id, i] of [
    [0, 4],
    [1, 5],
  ]) {
    const { bones, play, model } = actor(id, i)
    const position = (name) => bones[name].getWorldPosition(new T.Vector3())
    assert.equal(play({}), 'idle')
    const hand = position('hand_r'),
      foot = position('foot_l')
    assert.equal(play({}, true), 'talk')
    assert.ok(hand.distanceTo(position('hand_r')) > 0.1)
    assert.equal(play({ moving: 1.6 }), 'walk')
    assert.ok(foot.distanceTo(position('foot_l')) > 0.06)
    assert.equal(play({ moving: 4 }), 'run')
    assert.equal(play({ moving: 0, swing: 0.37 }), 'cast')
    const mesh = model.children.find((o) => o.isSkinnedMesh)
    assert.ok(mesh.skeleton.bones.includes(bones.hand_r))
  }
})
test('A guarda prepara, golpeia, reage e cai conforme a simulação', () => {
  const { play, bones } = actor(5, 3)
  assert.equal(play({ awake: true }), 'guard')
  assert.equal(play({ wind: 0.31 }), 'attack')
  const hand = bones.hand_r.getWorldPosition(new T.Vector3())
  assert.equal(play({ wind: 0, swing: 0.37 }), 'attack')
  assert.ok(hand.distanceTo(bones.hand_r.getWorldPosition(new T.Vector3())) > 0.36)
  assert.equal(play({ swing: 0, hurt: 0.2 }), 'hit')
  assert.equal(play({ hurt: 0, wind: 0.3, firing: true }), 'prepare')
  assert.equal(play({ wind: 0, swing: 0.22 }), 'cast')
  assert.equal(play({ hp: 0, fall: 0.05 }), 'death')
})

test('Peregrino alterna entre corrida, guarda, lâmina, feitiço e impacto no mesmo esqueleto', () => {
  const { play } = actor(2, { i: 0, height: (x, z) => 0.1 * x + 0.08 * z }, true)
  assert.equal(play({ moving: 4 }), 'run')
  assert.equal(play({ shield: true }), 'guard')
  assert.equal(play({ shield: false, swing: 0.28 }), 'attack')
  assert.equal(play({ swing: 0, cast: 0.22 }), 'cast')
  assert.equal(play({ cast: 0, hurt: 0.2 }), 'hit')
})
