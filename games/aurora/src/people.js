import * as T from '@travessia/engine/three'
import { dist } from '@travessia/engine'
import {
  actors,
  portraitTextures,
  humanRig,
  bodyMesh,
  bindHumanMesh,
  humanHead,
  jacket,
  eyeDrawRange,
  landMotion,
} from '@travessia/engine/humans'

const courier = { face: 0, coat: 0xed9529, trousers: 0x283c57, skin: 0xc58960, hair: 0x34251e }
const passenger = { face: 3, coat: 0xd83b78, trousers: 0x322941, skin: 0xdba383, hair: 0x36241d }
const pedestrians = [
  { face: 1, coat: 0xd47459, trousers: 0x324656, skin: 0xbb7c5e, hair: 0x40251d },
  { face: 2, coat: 0x429a8e, trousers: 0x33344a, skin: 0x9b6348, hair: 0x221b19 },
  { face: 4, coat: 0xa49a4f, trousers: 0x3a4355, skin: 0xb47a53, hair: 0x57514d },
  { face: 3, coat: 0x536ca5, trousers: 0x423946, skin: 0xe3a986, hair: 0x69412b },
  { face: 0, coat: 0xc4b099, trousers: 0x394c3f, skin: 0xcd906b, hair: 0x372124 },
]
const shoeMaterial = new T.MeshLambertMaterial({ color: 0x232c3a }),
  soleMaterial = new T.MeshLambertMaterial({ color: 0xd9cbb7 })
const hairShape = new T.SphereGeometry(1, 14, 12)
const parcelMaterial = new T.MeshLambertMaterial({ color: 0xc89153 })
const tapeMaterial = new T.MeshLambertMaterial({ color: 0xf4d3a0 })

function parcelModel() {
  const model = new T.Mesh(new T.BoxGeometry(0.19, 0.13, 0.24), parcelMaterial)
  model.name = 'Encomenda'
  model.castShadow = model.receiveShadow = true
  const tape = new T.Mesh(new T.BoxGeometry(0.193, 0.132, 0.047), tapeMaterial)
  model.add(tape)
  return model
}

export async function cityPeople(scene, floor) {
  const [data, portraits] = await Promise.all([actors(), portraitTextures()])
  const templates = new Map()
  const hairMaterials = new Map()
  const skinMaterials = new Map()
  function create(outfit) {
    const { face } = outfit
    const female = face === 1 || face === 3
    const root = new T.Group()
    scene.add(root)
    const source = female ? data.woman : data.man
    const rig = humanRig(root, source)
    const cached = templates.get(outfit)
    let mesh = cached?.body
    if (mesh) mesh = bindHumanMesh(rig.root, rig.skeleton, mesh)
    else {
      const coat = new T.Color(outfit.coat)
      const skin = new T.Color(outfit.skin)
      const trousers = new T.Color(outfit.trousers)
      const shoes = new T.Color(0x27262b)
      mesh = bodyMesh(rig.root, rig.skeleton, source, {
        omit: (x, y) => y > 1.02 && y < 1.4 && Math.abs(x) < 0.19,
        color(x, y) {
          if (y < 0.13) return shoes
          if (y < 0.99) return trousers
          if (y > 1.54 || Math.abs(x) > (female ? 0.57 : 0.65)) return skin
          return coat
        },
      })
      const coatMesh = jacket(rig, {
        female,
        color: coat,
        trousers,
        trim: new T.Color(outfit === courier ? 0xffe8ae : 0x29384b),
        stripe: outfit === courier,
      })
      templates.set(outfit, { body: mesh, coatMesh })
    }
    if (cached) bindHumanMesh(rig.root, rig.skeleton, cached.coatMesh)
    if (!skinMaterials.has(outfit))
      skinMaterials.set(outfit, new T.MeshLambertMaterial({ color: outfit.skin }))
    const { head, neck, detail } = humanHead(rig, {
      female,
      skin: skinMaterials.get(outfit),
      texture: portraits[face],
      face,
    })
    if (!hairMaterials.has(outfit))
      hairMaterials.set(outfit, new T.MeshLambertMaterial({ color: outfit.hair }))
    const hair = new T.Mesh(hairShape, hairMaterials.get(outfit))
    hair.scale.set(0.122, female ? 0.17 : 0.143, 0.121)
    hair.position.set(0, female ? -0.008 : 0.028, -0.057)
    hair.castShadow = true
    head.add(hair)
    if (female) {
      const crown = new T.Mesh(hairShape, hair.material)
      crown.scale.set(0.134, 0.092, 0.147)
      crown.position.set(0, 0.105, -0.011)
      crown.rotation.z = -0.13
      head.add(crown)
      for (const sign of [-1, 1]) {
        const lock = new T.Mesh(hairShape, hair.material)
        lock.scale.set(0.039, 0.16, 0.078)
        lock.position.set(sign * 0.105, -0.015, -0.008)
        lock.rotation.x = 0.29
        head.add(lock)
      }
    }
    if (outfit === courier) {
      const cap = new T.Mesh(hairShape, shoeMaterial)
      cap.scale.set(0.142, 0.088, 0.16)
      cap.position.set(0, 0.105, -0.008)
      head.add(cap)
      const brim = new T.Mesh(hairShape, shoeMaterial)
      brim.scale.set(0.134, 0.011, 0.112)
      brim.position.set(0, 0.086, 0.115)
      head.add(brim)
      const badge = new T.Mesh(hairShape, soleMaterial)
      badge.scale.set(0.04, 0.019, 0.01)
      badge.position.set(0, 0.128, 0.145)
      head.add(badge)
    }
    for (const sign of [-1, 1]) {
      const foot = rig.mount(sign > 0 ? 'foot_l' : 'foot_r', sign * 0.11, 0.055, 0)
      const shoe = new T.Mesh(hairShape, shoeMaterial)
      shoe.scale.set(0.075, 0.065, 0.166)
      shoe.position.z = -0.014
      foot.add(shoe)
      const sole = new T.Mesh(hairShape, soleMaterial)
      sole.position.set(0, -0.034, -0.012)
      sole.scale.set(0.076, 0.025, 0.169)
      foot.add(sole)
    }
    const motion = landMotion(rig, data.clips, floor, outfit === courier)
    const eyeMeshes =
      outfit === courier
        ? rig.root.children.filter((o) => o.isSkinnedMesh).map((o) => [o, eyeDrawRange(o, 1.14)])
        : []
    return { root, rig, mesh, head, neck, detail, motion, outfit, eyeMeshes }
  }
  const player = create(courier)
  const cargo = parcelModel()
  const locals = new Map()
  const available = new Map(pedestrians.map((outfit) => [outfit, []]))
  for (const outfit of pedestrians) {
    for (let i = 0; i < 3; i++) {
      const model = create(outfit)
      model.root.visible = false
      available.get(outfit).push(model)
    }
  }
  const rescue = create(passenger)
  let carrying = false
  function pose(model, actor, dt, time, distance, camera, driving = false) {
    model.root.visible = model.rig.root.visible = true
    model.root.position.set(actor.x, floor(actor.x, actor.z) + actor.y + (actor.support || 0), actor.z)
    model.root.rotation.y = actor.yaw
    model.mesh.castShadow = distance < 42
    model.detail.visible = distance < 38
    model.motion.pose(dt, time, actor, distance < 15 && !driving, camera, driving)
  }
  function update(s, first, dt, camera) {
    const observer = s.hero
    const parcel = s.player.items.get('r')?.kind === 'parcel'
    if (parcel !== carrying) {
      if (parcel) player.rig.hands.hold('r', cargo, 0.026)
      else player.rig.hands.release('r')
      carrying = parcel
    }
    player.root.visible = player.rig.root.visible = first || !s.driving
    player.head.visible = player.neck.visible = !first
    for (const [mesh, count] of player.eyeMeshes)
      mesh.geometry.setDrawRange(0, first ? (s.driving ? count.arms : count.body) : Infinity)
    cargo.visible = !s.driving
    if (s.driving && first)
      pose(player, { ...s.car, y: -0.16, moving: 0 }, dt, s.time, 0, camera, true)
    else if (player.root.visible) pose(player, s.player, dt, s.time, 0, first ? camera : undefined)
    else player.motion.reset()

    const visible = new Set(s.people.filter((person) => dist(person, observer) < 105))
    for (const [person, model] of locals) {
      if (visible.has(person)) continue
      model.root.visible = model.rig.root.visible = false
      model.motion.reset()
      available.get(model.outfit).push(model)
      locals.delete(person)
    }
    for (const person of visible) {
      let model = locals.get(person)
      if (!model) {
        const outfit = pedestrians[person.id.id % pedestrians.length]
        model = available.get(outfit).pop() ?? create(outfit)
        locals.set(person, model)
      }
      pose(model, person, dt, s.time + person.id.id * 0.37, dist(person, observer))
    }
    rescue.root.visible = rescue.rig.root.visible =
      s.job === 2 && !s.phase && dist(observer, s.goal) < 105
    if (rescue.root.visible) pose(rescue, s.goal, dt, s.time, dist(observer, s.goal))
    else rescue.motion.reset()
  }
  return {
    update,
    player: player.rig,
    get active() {
      return locals.size
    },
  }
}
