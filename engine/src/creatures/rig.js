import { Bone, Group, Skeleton } from 'three'

// Local bind translations in metres. Parent-first order also defines skin indices.
// Root transforms belong to presentation alone, in the same frame as floor(x,z).
export function createCreatureRig(recipe) {
  if (
    recipe?.version !== 1 ||
    !Array.isArray(recipe.joints) ||
    !recipe.joints.length ||
    recipe.joints.length > 128
  )
    throw new RangeError('Invalid creature rig')
  const root = new Group(),
    bones = Object.create(null),
    joints = []
  for (const [i, row] of recipe.joints.entries()) {
    if (!Array.isArray(row) || row.length !== 5) throw new RangeError('Invalid creature joint tuple')
    const [id, parent, x, y, z] = row
    const base = i === 0 && parent === null ? root : typeof parent === 'string' && bones[parent]
    if (
      !base ||
      typeof id !== 'string' ||
      !/^[A-Za-z][\w-]{0,47}$/.test(id) ||
      bones[id] ||
      ![x, y, z].every((v) => Number.isFinite(v) && Math.abs(v) <= 10)
    )
      throw new RangeError('Invalid creature joint ' + id)
    const bone = (bones[id] = new Bone())
    bone.name = id
    bone.position.set(x, y, z)
    base.add(bone)
    joints.push(bone)
  }
  root.updateMatrixWorld(true)
  const skeleton = new Skeleton(joints)
  const bind = joints.map((b) => b.position.clone())
  function reset() {
    root.position.setScalar(0)
    root.quaternion.identity()
    joints.forEach((b, i) => {
      b.position.copy(bind[i])
      b.quaternion.identity()
    })
    root.updateMatrixWorld(true)
  }
  return {
    root,
    bones,
    skeleton,
    reset,
    dispose() {
      root.removeFromParent()
      skeleton.dispose()
    },
  }
}
