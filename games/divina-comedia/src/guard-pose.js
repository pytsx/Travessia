// The model's transforms are the current fixed pose. Only the local display
// matrices are interpolated. Never feed a rounded slerp back to the gait,
// the joint anchors, or the next solver step (including an early impact).
export function guardPose(group, rig) {
  const nodes = [...rig.skeleton.bones]
  for (let node = rig.root; node && node !== group; node = node.parent) nodes.push(node)
  const rows = nodes.map(node => ({
    node, auto: node.matrixAutoUpdate,
    p: node.position.clone(), q: node.quaternion.clone(), s: node.scale.clone(),
  }))
  const p = group.position.clone(), q = group.quaternion.clone(), s = group.scale.clone()
  let ready = false, interpolated = false
  function restore() {
    if (!interpolated) return
    for (const row of rows) {
      row.node.matrixAutoUpdate = row.auto
      row.node.updateMatrix()
    }
    group.updateMatrixWorld(true)
    interpolated = false
  }
  return {
    restore,
    begin() {
      restore()
      for (const {node, p, q, s} of rows) {
        p.copy(node.position)
        q.copy(node.quaternion)
        s.copy(node.scale)
      }
    },
    finish() {
      group.updateMatrixWorld(true)
      if (!ready) this.begin()
      ready = true
    },
    draw(alpha) {
      if (!ready || alpha >= 1) return restore()
      for (const row of rows) {
        const {node} = row
        node.matrixAutoUpdate = false
        node.matrix.compose(p.lerpVectors(row.p, node.position, alpha),
          q.slerpQuaternions(row.q, node.quaternion, alpha),
          s.lerpVectors(row.s, node.scale, alpha))
      }
      interpolated = true
      group.updateMatrixWorld(true)
    },
  }
}
