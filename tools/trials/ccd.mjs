import { Bone, Quaternion } from 'three'
import { CCDIKSolver } from 'three/addons/animation/CCDIKSolver.js'

// A separate target bone leaves the skin's bind matrices and joint ids intact.
export function ccdSolver() {
  const chains = new WeakMap(),
    world = new Quaternion()
  return (a, b, tip, point, orientation) => {
    let chain = chains.get(tip)
    if (!chain) {
      const target = new Bone()
      const mesh = { skeleton: { bones: [a, b, tip, target] } }
      const solver = new CCDIKSolver(mesh, [
        { target: 3, effector: 2, links: [{ index: 1 }, { index: 0 }], iteration: 8 },
      ])
      chains.set(tip, (chain = { target, solver }))
    }
    chain.target.matrixWorld.makeTranslation(point.x, point.y, point.z)
    chain.solver.update()
    tip.quaternion.copy(b.getWorldQuaternion(world).invert().multiply(orientation))
    tip.updateWorldMatrix(false, false)
  }
}
