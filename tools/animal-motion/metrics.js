import { Vector3 } from 'three'
import { fixedStep } from '../../engine/src/core.js'
import { trial, animals, duration } from './trial.js'
import { coat } from './coat.js'

// A separate oracle reads the rendered skin and the resolved joints. The
// runtime does not pay for per-vertex readback or accumulate test samples.
export function measure({ animal, terrain, baseline, skin = true }) {
  const { world, states, views, field, actor, frame, input } = trial({ animal, terrain, baseline })
  const index = baseline ? 0 : states.length - 1
  const name = baseline ? 'fox' : animal
  const { rig } = views[index],
    s = states[index]
  const model = coat(rig, animals[name].recipe, name)
  const { mesh, pads } = model
  const v = new Vector3()
  let previous = null
  const m = {
    animal: name,
    terrain,
    baseline: !!baseline,
    ticks: duration,
    transitions: [],
    gaits: [],
    minGap: Infinity,
    maxGap: 0,
    slip: 0,
    error: 0,
    minWidth: Infinity,
    maxJointStep: 0,
    maxPawStep: 0,
    plants: 0,
    flightTicks: 0,
    runSuspension: 0,
    peakY: 0,
    overshoot: 0,
    peakSpeed: 0,
    joints: rig.skeleton.bones.length,
    triangles: mesh.geometry.index.count / 3,
    vertices: mesh.geometry.attributes.position.count,
  }
  for (let tick = 0; tick < duration; tick++) {
    world.step(fixedStep)
    rig.root.updateMatrixWorld(true)
    rig.skeleton.update()
    const joints = rig.skeleton.bones.map((b) => new Vector3().setFromMatrixPosition(b.matrixWorld))
    const feet = s.legs.map((l) => ({
      p: new Vector3().setFromMatrixPosition(l.paw.matrixWorld),
      down: l.planted,
    }))
    if (!m.gaits.includes(s.gait)) m.gaits.push(s.gait)
    if (s.transition && !m.transitions.includes(s.transition)) m.transitions.push(s.transition)
    if (s.outsideEnvelope) m.overshoot++
    m.peakSpeed = Math.max(m.peakSpeed, s.speed)
    if (actor.grounded === false && actor.y > 0.006) {
      m.flightTicks++
      m.peakY = Math.max(m.peakY, actor.y)
      if (!baseline && feet.some((f) => f.down)) throw new Error('False support in flight at ' + tick)
    }
    if (s.gait === 'run' && feet.every((f) => !f.down)) m.runSuspension++
    if (previous)
      for (let j = 0; j < joints.length; j++) {
        m.maxJointStep = Math.max(m.maxJointStep, joints[j].distanceTo(previous.joints[j]))
      }
    for (const [i, l] of s.legs.entries()) {
      const { p, down } = feet[i]
      m.error = Math.max(m.error, p.distanceTo(l.contact))
      if (previous) {
        const travel = p.distanceTo(previous.feet[i].p)
        m.maxPawStep = Math.max(m.maxPawStep, travel)
        if (down && previous.feet[i].down) m.slip = Math.max(m.slip, travel)
        if (down && !previous.feet[i].down) m.plants++
      }
      if (i % 2 === 0) {
        const delta = v.subVectors(p, feet[i + 1].p)
        const width = delta.x * Math.cos(frame.yaw) - delta.z * Math.sin(frame.yaw)
        if (width < m.minWidth) {
          m.minWidth = width
          m.narrowest = [tick, input.label]
        }
      }
      if (!skin) continue
      const { first, end } = pads.find((p) => p.slot === l.slot)
      let gap = Infinity
      for (let k = first; k < end; k++) {
        mesh.getVertexPosition(k, v).applyMatrix4(mesh.matrixWorld)
        gap = Math.min(gap, v.y - field.height(v.x, v.z))
      }
      m.minGap = Math.min(m.minGap, gap)
      if (down) m.maxGap = Math.max(m.maxGap, gap)
    }
    previous = { joints, feet }
  }
  model.dispose()
  world.dispose()
  return m
}
