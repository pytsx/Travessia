import { handhold } from './handholds.js'
import * as T from '@travessia/engine/three'
import {
  aquaticActors,
  portraitTextures,
  humanRig,
  footPlacement,
  upperBody,
  poseLayer,
  bodyMesh,
  clipMixer,
  faceMesh,
} from '@travessia/engine/humans'
import { clamp, dist } from '@travessia/engine'
import { group, instance } from '@travessia/engine/graphics'
import { ocean } from './voyage.js'

const identities = [1, 0, 3, 1, 2, 4, 3, 0, 1]
const coats = [
  0x1a3848, 0x4f2421, 0x492c44, 0x152938, 0x254148, 0x513835, 0x312d4f, 0x342627, 0x2f413f,
]
const sphere = new T.SphereGeometry(1, 14, 12)
// Rectangular cork panels with softened edges and two contrasting straps.
const panel = new T.BoxGeometry(1, 1, 1, 6, 8, 4)
const vertices = panel.attributes.position
for (let i = 0; i < vertices.count; i++) {
  const x = vertices.getX(i),
    y = vertices.getY(i),
    z = vertices.getZ(i)
  const k = Math.pow(Math.abs(x * 2) ** 5 + Math.abs(y * 2) ** 5 + Math.abs(z * 2) ** 5, -0.2)
  vertices.setXYZ(i, x * k, y * k, z * k)
}
panel.computeVertexNormals()
const distant = new T.SphereGeometry(1, 8, 6)
const band = new T.CylinderGeometry(1, 1, 1, 18)
function piece(p, geometry, color, x, y, z, w, h, d) {
  // Share finishes within one rigid attachment so the engine can instance
  // matching pieces without combining joints that move independently.
  const match = p.children.find((o) => o.material?.color?.getHex() === color)
  const m = new T.Mesh(
    geometry,
    match?.material ?? new T.MeshPhongMaterial({ color, shininess: 21 }),
  )
  m.castShadow = m.receiveShadow = true
  m.position.set(x, y, z)
  m.scale.set(w, h, d)
  p.add(m)
  return m
}
function passenger(scene, yard, data, faces, id) {
  const person = group(scene)
  person.name = 'Passenger ' + id
  const face = identities[id],
    female = face === 1 || face === 3
  const source = female ? data.woman : data.man
  const { root, skeleton, mount, bones } = humanRig(person, source)
  const coat = new T.Color(coats[id]),
    skin = new T.Color(0xd68e68),
    trousers = new T.Color(0x192332)
  bodyMesh(root, skeleton, source, {
    color: (x, y) =>
      y < 0.96 ? trousers : y > 1.5 || Math.abs(x) > (female ? 0.59 : 0.67) ? skin : coat,
  })
  const head = mount('Head', 0, female ? 1.673 : 1.718, -0.01)
  head.scale.set(0.81, 0.78, 0.79)
  const hair = [0x382017, 0x643617, 0x897466, 0x281719, 0xaaa399][face]
  piece(head, sphere, hair, 0, 0.016, -0.036, 0.126, 0.166, 0.119)
  piece(head, sphere, 0x4e2220, 0, -0.057, 0.076, 0.04, 0.028, 0.032)
  for (const side of [-1, 1]) {
    piece(head, sphere, hair, side * 0.103, 0.022, 0.018, 0.026, 0.086, 0.047)
    piece(head, sphere, 0xbe8066, side * 0.115, 0, -0.006, 0.021, 0.037, 0.018)
  }
  const cap = [0x6e2119, 0x152131, 0x423425, 0x18414c][id % 4]
  piece(head, sphere, cap, 0, 0.116, -0.008, 0.14, 0.098, 0.154)
  piece(head, band, cap, 0, 0.084, -0.006, 0.139, 0.046, 0.155)
  instance(head)
  const animate = faceMesh(head, faces[face], face)
  const vest = mount('spine_03', 0, female ? 1.286 : 1.33, -0.021)
  const orange = id % 3 === 1 ? 0xe9a02b : 0xff5716
  piece(vest, panel, orange, 0, 0.022, -0.119, 0.458, 0.422, 0.162)
  for (const s of [-1, 1]) {
    piece(vest, panel, orange, s * 0.114, 0.034, 0.127, 0.217, 0.44, 0.17)
    piece(vest, panel, orange, s * 0.138, 0.198, 0.013, 0.137, 0.096, 0.27)
    piece(vest, panel, 0xffedc3, s * 0.114, 0.142, 0.212, 0.145, 0.071, 0.014)
  }
  piece(vest, panel, 0x252128, 0, 0.016, 0.009, 0.463, 0.04, 0.43)
  instance(vest)
  const beacon = yard.glow(person, '#ff3720', 0, 0.39, 0, 1.44, 0.76)
  const silhouette = group(person)
  piece(silhouette, distant, orange, 0, 0.08, 0, 0.27, 0.21, 0.18)
  piece(silhouette, distant, hair, 0, 0.4, 0, 0.125, 0.15, 0.12)
  const feet = footPlacement(bones),
    secondary = poseLayer(bones)
  const upper = upperBody(bones),
    target = new T.Vector3(),
    orientation = new T.Quaternion()
  const grips = ['l', 'r'].map((side) => {
    const sign = side === 'l' ? -1 : 1
    const wrist = new T.Quaternion().setFromRotationMatrix(
      new T.Matrix4().makeBasis(
        new T.Vector3(0, sign, 0),
        new T.Vector3(0, 0, 1),
        new T.Vector3(sign, 0, 0),
      ),
    )
    return { side, wrist }
  })
  const balance = { lean: 0, bank: 0, shift: 0 }
  const deck = () => 0.48
  let last = 0
  const clip = clipMixer(root, data.clips)
  const destination = new T.Vector3(),
    base = new T.Vector3()
  return (g, t, boat, menu) => {
    const p = g.survivors[id],
      seated = p.seat >= 0
    const distance = dist(p, g.boat)
    const pull = g.target === p ? g.transfer : 0
    const phase = t + id * 1.17
    const u = seated ? clamp((t - p.boarded) * 1.8, 0, 1) : 0
    const lift = u * u * (3 - 2 * u)
    const dt = clamp(t - last, 0, 0.12)
    const response = 1 - Math.exp(-8 * Math.max(0, t - last))
    last = t
    const swim = seated ? 0 : 0.55 * Math.sin(Math.PI * pull)
    const near = distance < 32 || seated
    root.visible = near
    silhouette.visible = !near
    if (near) {
      upper.restore()
      feet.restore()
      clip.pose({ sit: lift, swim, tread: 1 - swim - lift }, phase)
      feet.save()
      upper.save()
      animate(phase, 0.18 + 0.12 * Math.sin(phase * 4))
    }
    person.visible = !seated || !menu
    beacon.visible = !seated
    beacon.scale.setScalar((g.target === p ? 1.6 : 0.74) * clamp(distance / 7, 0.16, 3.5))
    beacon.material.opacity = (g.target === p ? 0.88 : 0.54) * (0.78 + 0.22 * Math.sin(phase * 5))
    const side = p.seat < 0 ? 0 : (p.seat % 3) - 1
    destination
      .set(side * 0.55, 0.34, 1.19 + Math.floor(p.seat / 3) * 0.67)
      .applyMatrix4(boat.matrixWorld)
    const { x, z } = p
    const toward = base
    const y = ocean.at(x, z, t, g.climate.state.swell) + 0.025 + swim * 0.19
    toward.set(x, y, z)
    person.position.copy(toward).lerp(destination, lift)
    person.position.y += Math.sin(Math.PI * lift) * 0.56
    person.rotation.set(
      0.055 * Math.cos(phase * 2),
      Math.PI - p.yaw,
      0.087 * Math.sin(phase * 2.45),
      'YXZ',
    )
    if (seated) person.quaternion.slerp(boat.quaternion, lift)
    const gain = T.MathUtils.smoothstep(lift, 0.9, 1)
    if (gain > 0) {
      balance.lean += response * (clamp(-boat.rotation.x * 0.65, -0.14, 0.14) - balance.lean)
      balance.bank += response * (clamp(-boat.rotation.z * 0.65, -0.14, 0.14) - balance.bank)
      feet.balance(balance, gain)
      feet.place(deck, null, { frame: boat.matrixWorld, gain })
    } else {
      feet.reset()
      balance.lean = balance.bank = 0
    }
    if (near) {
      if (lift < 1) {
        const slope = ocean.float(p, t, 0.62, 0.48, g.climate.state.swell).roll
        secondary.swim(dt, 1 - lift, slope)
      } else secondary.reset()
      // Swimmers face the rescue boat. Seated passengers glance around and
      // compensate for roll without taking their hands off the rails.
      const glance = 0.39 * Math.sin(0.72 * phase) - 0.26 * side - 0.45 * g.boat.rudder
      upper.look(
        dt,
        glance * lift,
        T.MathUtils.lerp(Math.atan2(1.15, Math.max(1, distance)), -0.14 + boat.rotation.x, lift),
        0.74,
      )
      const brace = T.MathUtils.smoothstep(lift, 0.79, 1)
      if (brace > 0)
        for (const { side, wrist } of grips) {
          handhold(p.seat, side, target).applyMatrix4(boat.matrixWorld)
          upper.reach(side, target, orientation.copy(boat.quaternion).multiply(wrist), brace)
          upper.grip(side, brace)
        }
    }
    if (!seated && near) return { x, z, strength: 0.73 + swim * 0.86 }
  }
}
export async function passengers(scene, yard, game) {
  const [data, faces] = await Promise.all([aquaticActors(), portraitTextures()])
  const contacts = []
  const people = game.survivors.map((p) => passenger(scene, yard, data, faces, p.id))
  return (g, t, boat, menu) => {
    contacts.length = 0
    for (const update of people) {
      const active = update(g, t, boat, menu)
      if (active) contacts.push(active)
    }
    return contacts
  }
}
