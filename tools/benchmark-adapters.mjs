import { Bone, Quaternion, Vector3 } from 'three'
import { createQueries } from './trials/rapier.mjs'
import { ccdSolver } from './trials/ccd.mjs'
import { limbSolver } from '../engine/src/locomotion.js'
import { moveBody, sweepCamera, bindQueries } from '@travessia/engine'
import { layout } from '../games/divina-comedia/src/mundo.js'
import { obstacles } from '../games/titanic/src/voyage.js'

function sample(label, fn, n) {
  const times = []
  for (let j = 0; j < 13; j++) {
    const start = performance.now()
    for (let i = 0; i < n; i++) fn(i)
    if (j >= 2) times.push(((performance.now() - start) * 1000) / n)
  }
  console.log(label, 'median µs', times.sort((a, b) => a - b)[5].toFixed(3))
}
for (const [name, obs] of [
  ['eden', layout(5, 234890).obstacles],
  ['sea', obstacles],
]) {
  const bounds = { x: 132, z: 114 },
    floor = () => 0,
    b = { x: 0, z: 0, r: 0.4, stepHeight: 0.42 }
  const query = (i) => {
    const o = obs[i % obs.length]
    b.x = o.x - o.r - 0.44
    b.z = o.z
    moveBody(obs, b, 0.1, 0.08, bounds)
    sweepCamera(b, 2, obs, floor, 3, 0, 1)
  }
  sample(name + ' grid', query, 1000)
  const api = await createQueries(obs)
  console.log(name, obs.length, api.init, api.setup)
  sample(name + ' Rapier', query, 1000)
  bindQueries(obs, null)
}
for (const factory of [limbSolver, ccdSolver]) {
  const rigs = Array.from({ length: 9 }, () => {
    const root = new Bone(),
      a = new Bone(),
      b = new Bone(),
      tip = new Bone()
    root.add(a)
    a.add(b)
    b.add(tip)
    b.position.set(0.1, -0.9, 0)
    tip.position.set(-0.1, -0.9, 0)
    const solve = factory(),
      goal = new Vector3(),
      q = new Quaternion(),
      at = new Vector3()
    return (i) => {
      a.quaternion.identity()
      b.quaternion.identity()
      tip.quaternion.identity()
      root.updateMatrixWorld()
      goal.set(0.1, -1.4, 0.15 + 0.1 * Math.sin(i * 0.05))
      solve(a, b, tip, goal, q)
      return tip.getWorldPosition(at).distanceTo(goal)
    }
  })
  let worst = 0
  sample(
    factory.name + ' × 9',
    (i) => {
      for (const rig of rigs) worst = Math.max(worst, rig(i))
    },
    200,
  )
  console.log('max contact error', worst)
}
