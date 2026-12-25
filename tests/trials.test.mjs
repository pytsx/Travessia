import test from 'node:test'
import assert from 'node:assert/strict'
import { createQueries } from '../tools/trials/rapier.mjs'
import { ccdSolver } from '../tools/trials/ccd.mjs'
import { bindQueries, queriesFor, indexObstacles, moveBody, sweepCamera } from '@travessia/engine'
import { Bone, Quaternion, Vector3 } from 'three'
test('Rapier | degrau, deslizamento, terreno, recuo e restauração da grade', async () => {
  const obs = [
    { x: 2, z: 0, y: 0, r: 0.5, stepHeight: 0.25 },
    { x: 4, z: 0, y: 0, r: 0.5 },
  ]
  const bounds = { x: 8, z: 8 },
    floor = () => 0
  indexObstacles(obs)
  const api = await createQueries(obs)
  const b = { x: 0, z: 0, r: 0.5, stepHeight: 0.3 }
  moveBody(obs, b, 5, 0, bounds)
  assert.ok(Math.abs(b.x - 3) < 0.02)
  b.x = 0
  b.stepHeight = 0
  moveBody(obs, b, 2, 0.35, bounds)
  assert.ok(b.x < 1.4 && b.z > 0.35)
  b.x = b.z = 0
  assert.ok(Math.abs(sweepCamera(b, 2, obs, floor, 5, 0, 0) - 0.654) < 0.01)
  assert.ok(sweepCamera(b, 2, obs, (x) => (x > 1 ? 3 : 0), 5, 0, 0) < 0.25)
  moveBody(obs, b, -10, 0, bounds)
  assert.equal(b.x, -7.5)
  assert.deepEqual(api.stats, { moves: 3, casts: 2 })
  indexObstacles(obs)
  assert.equal(queriesFor(obs), undefined)
  bindQueries(obs, null)
  b.x = 0
  moveBody(obs, b, 2, 0, bounds)
  assert.equal(b.x, 1)
})
test('CCD | contato finito e orientação preservada em alvos móveis', () => {
  const root = new Bone(),
    a = new Bone(),
    b = new Bone(),
    tip = new Bone()
  root.add(a)
  a.add(b)
  b.add(tip)
  b.position.set(0.1, -0.9, 0)
  tip.position.set(-0.1, -0.9, 0)
  root.updateMatrixWorld()
  const solve = ccdSolver(),
    q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.2)
  for (let i = 0; i < 10; i++) {
    const goal = new Vector3(0.1, -1.4, 0.15 + i * 0.01)
    solve(a, b, tip, goal, q)
    assert.ok(tip.getWorldPosition(new Vector3()).distanceTo(goal) < 0.25)
    assert.ok(tip.getWorldQuaternion(new Quaternion()).angleTo(q) < 1e-5)
  }
})
