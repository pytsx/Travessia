import { Vector3 } from 'three'
import { turn } from '../../engine/src/physics.js'
import { fixedStep } from '../../engine/src/core.js'
import { animals } from './trial.js'
import { coat } from './coat.js'

const position = (b) => new Vector3().setFromMatrixPosition(b.matrixWorld)
const heading = (b) => Math.atan2(b.matrixWorld.elements[8], b.matrixWorld.elements[10])
function axis(a, b) {
  const v = position(a.upper).sub(position(b.upper))
  return Math.atan2(-v.z, v.x)
}
// Read the actual world transforms. Pelvis and shoulders are the axes
// through their sockets on the existing single trunk, not invented bones.
function pose(view, s, recipe) {
  const bones = view.rig.bones
  const legs = s.legs
  return {
    trunk: heading(bones[recipe.body]),
    pelvis: axis(legs[2], legs[3]),
    shoulders: axis(legs[0], legs[1]),
    head: heading(bones[recipe.head]),
    cycles: s.cycles,
    blend: s.turnBlend ?? null,
    shift: s.loadShift ?? 0,
    lateral: bones[recipe.body].position.x,
    feet: legs.map((l) => ({
      plant: l.planted,
      p: position(l.paw),
      target: l.target.toArray(),
      anchor: l.contact.toArray(),
      progress: l.progress,
    })),
  }
}
const joints = ['trunk', 'pelvis', 'shoulders', 'head']
const zero = () => Object.fromEntries(joints.map((id) => [id, 0]))
export function measureTurns(session, animal, { record, skin = false } = {}) {
  const { views, states, world, actor, field, input, start, end, duration, frame } = session
  const recipe = animals[animal].recipe
  const model = skin ? coat(views.at(-1).rig, recipe, animal) : null
  const v = new Vector3()
  const stats = views.map(() => ({
    cycles: 0,
    plants: 0,
    dual: 0,
    anchorSlip: 0,
    minWidth: Infinity,
    ik: 0,
    maxStep: 0,
    maxRate: zero(),
    maxRateChange: zero(),
    maxHeadLead: 0,
    maxPelvisLag: 0,
    peakShift: 0,
    overshoot: 0,
    finalSupports: 0,
    finalOffset: 0,
    patterns: [],
  }))
  const last = views.map((view, i) => pose(view, states[i], recipe))
  let x = actor.x,
    z = actor.z,
    yaw = frame.yaw
  let headingError = 0,
    minGap = Infinity,
    maxGap = 0
  try {
    for (let tick = 1; tick <= duration; tick++) {
      world.step(fixedStep)
      const dx = actor.x - x,
        dz = actor.z - z
      const actual = Math.hypot(dx, dz) > recipe.minSpeed * fixedStep ? Math.atan2(dx, dz) : null
      const desired = input.direction ?? null
      if (actual !== null && desired !== null)
        headingError = Math.max(headingError, Math.abs(turn(actual, desired)))
      const active = tick > start && tick <= end
      const data = views.map((view, i) => {
        const m = stats[i],
          s = states[i],
          prev = last[i]
        const row = pose(view, s, recipe)
        row.rate = zero()
        for (const id of joints) {
          const rate = (row.rate[id] = turn(prev[id], row[id]) / fixedStep)
          m.maxRate[id] = Math.max(m.maxRate[id], Math.abs(rate))
          m.maxRateChange[id] = Math.max(m.maxRateChange[id], Math.abs(rate - (prev.rate?.[id] ?? 0)))
        }
        m.maxHeadLead = Math.max(m.maxHeadLead, Math.abs(turn(row.trunk, row.head)))
        m.maxPelvisLag = Math.max(m.maxPelvisLag, Math.abs(turn(row.pelvis, frame.yaw)))
        m.peakShift = Math.max(m.peakShift, Math.abs(row.lateral))
        if (s.outsideEnvelope) m.overshoot++
        const pattern = row.feet.map((f) => +f.plant).join('')
        if (active) {
          m.cycles += row.cycles - prev.cycles
          if (m.patterns.at(-1) !== pattern) m.patterns.push(pattern)
          if (row.feet.filter((f) => f.plant).length === 2) m.dual++
        }
        if (tick === duration) {
          m.finalOffset = Math.abs(turn(row.trunk, frame.yaw))
          m.finalSupports = row.feet.filter((f) => f.plant).length
        }
        row.feet.forEach(({ p, plant }, k) => {
          const foot = prev.feet[k],
            step = p.distanceTo(foot.p)
          m.ik = Math.max(m.ik, p.distanceTo(s.legs[k].contact))
          m.maxStep = Math.max(m.maxStep, step)
          if (plant && foot.plant) m.anchorSlip = Math.max(m.anchorSlip, step)
          if (active && plant && !foot.plant) m.plants++
          if (k % 2 === 0) {
            const mate = row.feet[k + 1].p
            m.minWidth = Math.min(
              m.minWidth,
              (p.x - mate.x) * Math.cos(frame.yaw) - (p.z - mate.z) * Math.sin(frame.yaw),
            )
          }
          if (model && i === views.length - 1) {
            const { first, end } = model.pads.find((pad) => pad.slot === s.legs[k].slot)
            let gap = Infinity
            for (let j = first; j < end; j++) {
              model.mesh.getVertexPosition(j, v).applyMatrix4(model.mesh.matrixWorld)
              gap = Math.min(gap, v.y - field.height(v.x, v.z))
            }
            minGap = Math.min(minGap, gap)
            if (plant) maxGap = Math.max(maxGap, gap)
          }
        })
        last[i] = row
        return row
      })
      record?.({
        tick,
        x: actor.x,
        z: actor.z,
        yaw: frame.yaw,
        yawRate: turn(yaw, frame.yaw) / fixedStep,
        desired,
        actual,
        requested: input.requested,
        resolved: states[0].speed,
        data,
      })
      x = actor.x
      z = actor.z
      yaw = frame.yaw
    }
    if (model) Object.assign(stats.at(-1), { minGap, maxGap })
    return { start, end, duration, headingError, stats }
  } finally {
    model?.dispose()
    world.dispose()
  }
}
