import { gameSpec } from '../game.js'
import { createFacialPresentation } from '@travessia/engine/facial'
import { createPoseRelease } from '@travessia/engine/pose-clock'
import { handhold } from './handholds.js'
import * as T from '@travessia/engine/three'
import {
  aquaticActors,
  humanCharacter,
  bodyMesh,
} from '@travessia/engine/humans'
import { clamp, dist } from '@travessia/engine'
import { createRigWardrobe } from '@travessia/engine/garments'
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
function passenger(scene, yard, data, id) {
  const person = group(scene)
  person.name = 'Passenger ' + id
  const face = identities[id],
    female = face === 1 || face === 3
  const outfit = gameSpec.assets[gameSpec.character.outfit]
  const rig = humanCharacter(person, data, gameSpec, { model: female ? 'woman' : 'man' })
  const { source } = rig
  const { root, skeleton } = rig
  const coat = new T.Color(coats[id]),
    skin = new T.Color(outfit.skin),
    trousers = new T.Color(outfit.trousers)
  const hair = [0x382017, 0x643617, 0x897466, 0x281719, 0xaaa399][face]
  bodyMesh(root, skeleton, source, {
    fullHead:true, hair:new T.Color(hair),
    color: (x, y) =>
      y < 0.96 ? trousers : y > 1.5 || Math.abs(x) > (female ? 0.59 : 0.67) ? skin : coat,
  })
  const features = rig.face({ hair, showHair:false, headScale: outfit.headScale })
  const { head, animate } = features
  let presentation
  const cap = [0x6e2119, 0x152131, 0x423425, 0x18414c][id % 4]
  piece(head, sphere, cap, 0, 0.116, -0.008, 0.14, 0.098, 0.154)
  piece(head, band, cap, 0, 0.084, -0.006, 0.139, 0.046, 0.155)
  instance(head)
  const orange = id % 3 === 1 ? 0xe9a02b : 0xff5716
  const finishes=new Map(),material=color=>()=>{if(!finishes.has(color))finishes.set(color,new T.MeshPhongMaterial({color,shininess:21}));return finishes.get(color)}
  const wardrobe=createRigWardrobe(rig,{geometries:{panel},materials:{orange:material(orange),cream:material(0xffedc3),strap:material(0x252128)}})
  const vestPiece=(material,at,scale)=>({geometry:'panel',material,at,scale})
  const pieces=[vestPiece('orange',[0,.022,-.119],[.458,.422,.162])]
  for(const s of [-1,1])pieces.push(
    vestPiece('orange',[s*.114,.034,.127],[.217,.44,.17]),
    vestPiece('orange',[s*.138,.198,.013],[.137,.096,.27]),
    vestPiece('cream',[s*.114,.142,.212],[.145,.071,.014]),
  )
  pieces.push(vestPiece('strap',[0,.016,.009],[.463,.04,.43]))
  const vest=wardrobe.attachment({bone:'spine_03',at:[0,female?1.286:1.33,-.021],pieces})
  instance(vest)
  const beacon = yard.glow(person, '#ff3720', 0, 0.39, 0, 1.44, 0.76)
  const silhouette = group(person)
  piece(silhouette, distant, orange, 0, 0.08, 0, 0.27, 0.21, 0.18)
  piece(silhouette, distant, hair, 0, 0.4, 0, 0.125, 0.15, 0.12)
  const motion = rig.motion({ floor: () => 0.48 })
  const target = new T.Vector3(),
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
  const stroke = createPoseRelease(gameSpec.rules.transferSeconds / 4)
  let last = 0, owner
  const destination = new T.Vector3(),
    base = new T.Vector3()
  function draw(g, t, boat, menu, reducedMotion) {
    const p = g.survivors[id],
      seated = p.seat >= 0
    const distance = dist(p, g.boat)
    const pull = g.target === p ? g.transfer : 0
    const phase = t + id * 1.17
    const u = seated ? clamp((t - p.boarded) * 1.8, 0, 1) : 0
    const lift = u * u * (3 - 2 * u)
    const elapsed = Math.max(0, t - last)
    const dt = clamp(elapsed, 0, 0.12)
    const response = 1 - Math.exp(-8 * Math.max(0, t - last))
    last = t
    const near = distance < 32 || seated
    // Pool slots outlive a voyage. Expressions refer to the old swimmer.
    if(owner && owner!==p)draw.clear()
    if(owner!==p||seated||menu||!near)stroke.reset()
    owner=p
    const effort=seated?0:0.55*Math.sin(Math.PI*pull)
    const swim=near&&!menu&&!seated?stroke.sample(t,effort,pull>0):effort
    root.visible = near
    silhouette.visible = !near
    if (near) {
      // Match clip entries on the real intent. Only the sampled mix and
      // height finish the interrupted stroke. The wake stays authoritative.
      const next=seated?'sit':effort>0.001?'swim':'tread'
      motion.sample({ sit: lift, swim, tread: 1 - swim - lift }, phase, next)
      if (!presentation) animate(phase, 0.18 + 0.12 * Math.sin(phase * 4))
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
    // The game owns the ocean, rescue target and boat sockets; the rig
    // owns how the limbs, gaze and moving support are composed.
    motion.compose(dt,{near,lift,response,frame:boat.matrixWorld,
      pitch:boat.rotation.x,roll:boat.rotation.z,
      slope:near&&lift<1?ocean.float(p,t,0.62,0.48,g.climate.state.swell).roll:0,
      gaze:near?{
        yaw:(0.39*Math.sin(0.72*phase)-0.26*side-0.45*g.boat.rudder)*lift,
        pitch:T.MathUtils.lerp(Math.atan2(1.15,Math.max(1,distance)),-0.14+boat.rotation.x,lift),
      }:null,
      hold:solve=>{
        for(const {side,wrist} of grips){
          handhold(p.seat,side,target).applyMatrix4(boat.matrixWorld)
          solve(side,target,orientation.copy(boat.quaternion).multiply(wrist))
        }
      },
    })
    // Resolve world targets only after the aquatic pose and head look.
    if (presentation) presentation.step(elapsed, {
      time: phase, reducedMotion,
      lod: !near || !person.visible ? 'hidden' : distance > 12 && !seated ? 'far' : 'near',
    })
    if (!seated && near) return { x, z, strength: 0.73 + effort * 0.86 }
  }
  draw.present = (emotion, target, duration) => {
    presentation ??= createFacialPresentation(features)
    const face = presentation
    const handle = face.express(emotion, target, duration)
    return { capabilities: face.capabilities, cancel: () => face.cancel(handle) }
  }
  draw.clear = () => {
    presentation?.dispose()
    presentation = undefined
  }
  return draw
}
export async function passengers(scene, yard, game) {
  const data = await aquaticActors()
  const contacts = []
  const people = game.survivors.map((p) => passenger(scene, yard, data, p.id))
  function draw(g, t, boat, menu, reducedMotion = false) {
    contacts.length = 0
    for (const update of people) {
      const active = update(g, t, boat, menu, reducedMotion)
      if (active) contacts.push(active)
    }
    return contacts
  }
  // Explicit direction only. No state, emotion or timestamp enters saves.
  draw.express = (id, emotion, target, duration) => people[id]?.present(emotion, target, duration)
  draw.clearFaces = () => { for (const person of people) person.clear() }
  return draw
}
