import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from '@travessia/engine/three'
import { prepareCharacters, characterWorld } from '@travessia/engine/character-controller'
import { rigidWorld } from '@travessia/engine/rigid-bodies'
import { constructionKinds, buildArchitecture, planArchitecture } from '@travessia/engine/architecture'

const scenes = ['casa', 'escada', 'pavilhao', 'passarela']
const read = (name) =>
  JSON.parse(readFileSync(new URL('../tools/architecture/recipes/' + name + '.json', import.meta.url)))
const doc = (...elements) => ({ version: 1, seed: 9, elements })
const part = (kind, options = {}) => ({ id: 'a', kind, size: [2, 2, 0.2], at: [0, 0, 0], ...options })
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + ' ≠ ' + b)
const field = { resolution: 32, step: 1, height: () => 0 }

test('all thirteen kinds produce bounded, measurable geometry and static descriptors', () => {
  const sizes = {
    stairs: [3, 1, 2],
    ramp: [3, 1, 2],
    facade: [6, 3, 0.25],
    column: [0.3, 2, 0.3],
    walkway: [6, 1.1, 1.6],
  }
  assert.equal(Object.keys(constructionKinds).length, 13)
  for (const kind of Object.keys(constructionKinds)) {
    const a = buildArchitecture(doc(part(kind, { size: sizes[kind] ?? [2, 2, 0.2] })), { firstId: 700 })
    const { plan: p } = a
    try {
      assert.equal(p.colliders[0].id, 700)
      assert.equal(p.parts.length, p.colliders.length)
      assert.equal(p.elements[0].count, p.parts.length)
      assert.equal(
        Object.keys(p.elements[0].ports).length,
        ['stairs', 'floor', 'ramp', 'walkway'].includes(kind) ? 8 : 6,
      )
      assert.ok(p.volume > 0 && p.maxError <= 0.06000001)
      assert.ok(a.root.children.length > 0 && a.root.children.length <= 7)
      const bounds = new T.Box3().setFromObject(a.root)
      assert.ok(bounds.getSize(new T.Vector3()).distanceTo(new T.Vector3(...p.elements[0].size)) < 1e-5)
    } finally {
      a.dispose()
    }
  }
})
test('seeded finish is repeatable, preserves layout and leaves the source untouched', () => {
  const d = read('casa'),
    snapshot = structuredClone(d)
  const a = buildArchitecture(d),
    b = buildArchitecture(JSON.parse(JSON.stringify(d))),
    c = buildArchitecture({ ...d, seed: 28 })
  try {
    assert.deepEqual(d, snapshot)
    assert.deepEqual(a.plan, b.plan)
    assert.deepEqual(a.plan.colliders, c.plan.colliders)
    for (const mesh of a.root.children) {
      const attrs = mesh.geometry.attributes
      const same = b.root.getObjectByName(mesh.name).geometry.attributes
      for (const key of ['position', 'normal', 'uv', 'color'])
        assert.deepEqual(attrs[key].array, same[key].array)
      assert.notDeepEqual(
        attrs.color.array,
        c.root.getObjectByName(mesh.name).geometry.attributes.color.array,
      )
    }
  } finally {
    a.dispose()
    b.dispose()
    c.dispose()
  }
})
test('opposing face anchors, local tangent offsets and quarter turns compose without drift', () => {
  for (let q = 0; q < 4; q++) {
    const a = part('wall', { turn: q, size: [3, 2, 0.1] })
    const b = {
      kind: 'wall',
      size: [1, 1, 0.1],
      id: 'b',
      turn: q,
      join: { to: 'a', face: 'right', via: 'left', offset: [0, 0.5, 0] },
    }
    const c = {
      kind: 'wall',
      size: [0.8, 1, 0.1],
      id: 'c',
      turn: q,
      join: { to: 'b', face: 'top', via: 'bottom', offset: [0.1, 0, 0] },
    }
    const p = planArchitecture(doc(a, b, c))
    const [x, z] = [
      [1, 0],
      [0, -1],
      [-1, 0],
      [0, 1],
    ][q]
    for (const [k, v] of [x * 2.1, 2, z * 2.1].entries()) near(p.elements[2].at[k], v)
    near(p.colliders[0].halfX, q % 2 ? 0.05 : 1.5)
    near(p.elements[0].ports.right.point[1] + 0.5, p.elements[1].ports.left.point[1])
  }
})
test('invalid schema, unsupported transforms, bad joins, overlap and excessive complexity fail before drawing', () => {
  const a = part('wall'),
    b = part('wall', { id: 'b' })
  const link = (opts) => ({
    kind: 'column',
    size: [0.1, 0.4, 0.1],
    id: 'next',
    join: { to: 'a', face: 'top', via: 'bottom', ...opts },
  })
  for (const bad of [
    null,
    {},
    doc(),
    { ...doc(a), version: 2 },
    { ...doc(a), seed: -1 },
    { ...doc(a), palette: { wood: 'url(x)' } },
    doc({ ...a, kind: 'constructor' }),
    doc({ ...a, turn: 4 }),
    doc({ ...a, turn: null }),
    doc({ ...a, size: [2, 0, 0.2] }),
    doc({ ...a, at: [NaN, 0, 0] }),
    doc({ ...a, at: [0, 512.1, 0] }),
    doc({ ...a, open: true }),
    doc({ ...a, bind: { wall: 'custom' } }),
    doc(part('stairs', { count: 999 })),
    doc(part('ramp', { count: 2 })),
    doc(part('window', { open: 'yes' })),
    doc({ ...a, effect: 'damage' }),
    doc(a, a),
    doc(a, b),
    doc(a, { ...b, turn: 1 }),
    doc(link({})),
    doc(a, link({ offset: [4, 0, 0] })),
    doc(a, link({ offset: [0, 0.1, 0] })),
    doc(a, link({ via: 'top' })),
    doc(part('door', { open: true }), link({ face: 'front', via: 'back' })),
    doc(
      part('floor', { count: 64, size: [4, 0.2, 4] }),
      part('floor', { count: 64, size: [4, 0.2, 4], at: [5, 0, 0], id: 'b' }),
    ),
  ])
    assert.throws(() => planArchitecture(bad), RangeError)
  for (const limits of [
    { elements: 0 },
    { triangles: 11 },
    { colliders: 121 },
    { elements: 65 },
    { colliders: 2 },
    { triangles: 50 },
  ]) {
    assert.throws(() => planArchitecture(read('casa'), { limits }), RangeError)
  }
  assert.throws(() => planArchitecture(doc(a), { firstId: 0 }))
})
test('borrowed materials and maps survive teardown, owned GPU resources are released exactly once', () => {
  const map = new T.Texture(),
    external = new T.MeshStandardMaterial({ map })
  const a = buildArchitecture(
    doc(part('wall', { bind: { wall: 'wood' } }), part('column', { id: 'post', at: [4, 0, 0] })),
    { materials: { wood: external } },
  )
  const scene = new T.Scene()
  scene.add(a.root)
  assert.equal(a.root.getObjectByName('wood').material, external)
  const tracked = [
    map,
    external,
    ...a.root.children.map((m) => m.geometry),
    a.root.getObjectByName('stone').material,
  ]
  const counts = tracked.map(() => 0)
  tracked.forEach((r, i) => r.addEventListener('dispose', () => counts[i]++))
  a.dispose()
  a.dispose()
  assert.deepEqual(counts, [0, 0, 1, 1, 1])
  assert.equal(scene.children.length, 0)
  assert.equal(a.root.children.length, 0)
  map.dispose()
  external.dispose()
})
// Independent oriented triangle integration catches reversed faces, wrong
// cap heights and disagreement between measured solids and proxy volumes.
for (const name of scenes)
  test(
    name + ' • volume, triangle budget, no interpenetration and real Rapier registration',
    async () => {
      await prepareCharacters()
      const a = buildArchitecture(read(name)),
        { plan: p } = a
      const world = rigidWorld(field, { staticOnly: true })
      try {
        let volume = 0,
          n = 0
        const u = new T.Vector3(),
          v = new T.Vector3(),
          w = new T.Vector3()
        for (const { geometry: g } of a.root.children) {
          const pos = g.attributes.position,
            idx = g.index.array
          for (let i = 0; i < idx.length; i += 3) {
            u.fromBufferAttribute(pos, idx[i])
            v.fromBufferAttribute(pos, idx[i + 1])
            w.fromBufferAttribute(pos, idx[i + 2])
            volume += u.dot(v.cross(w)) / 6
            n++
          }
        }
        assert.equal(p.triangles, n)
        assert.ok(n <= 2400 && p.colliders.length <= 120)
        near(volume, p.volume, 1e-4)
        near(
          p.elements.reduce((sum, e) => sum + e.volume, 0),
          volume,
          1e-4,
        )
        for (const [i, b] of p.colliders.entries()) {
          world.add(b)
          for (const c of p.colliders.slice(0, i)) {
            assert.ok(
              Math.abs(b.x - c.x) >= b.halfX + c.halfX - 1e-7 ||
                Math.abs(b.z - c.z) >= b.halfZ + c.halfZ - 1e-7 ||
                b.bottom >= c.top - 1e-7 ||
                c.bottom >= b.top - 1e-7,
            )
          }
        }
        world.step()
        assert.equal(world.size, p.colliders.length)
      } finally {
        world.dispose()
        a.dispose()
      }
    },
  )
test('both native worlds see the same open door, glazing, arch clearance and jambs', async () => {
  await prepareCharacters()
  for (const kind of ['door', 'window', 'arch'])
    for (const open of kind === 'arch' ? [true] : [true, false]) {
      const p = planArchitecture(doc(part(kind, kind === 'arch' ? {} : { open })))
      const rw = rigidWorld(field, { staticOnly: true }),
        cw = characterWorld(field)
      try {
        p.colliders.forEach((c) => rw.add(c))
        cw.sync(p.colliders)
        for (const world of [cw, rw]) {
          const clear = (x, y) => world.clearSegment({ x, y, z: 1 }, { x, y, z: -1 })
          assert.equal(clear(0.26, 1), open)
          assert.equal(clear(0.96, 1), false)
          assert.equal(clear(0, 1.97), false)
        }
      } finally {
        rw.dispose()
        cw.dispose()
      }
    }
})
test('native capsule ascends stairs, crosses both ramps, passes through the arches and respects the door', async () => {
  await prepareCharacters()
  for (const [name, x, z, dx, dz, steps] of [
    ['escada', -2.3, 0, 0.04, 0, 200],
    ['passarela', -7, 0, 0.04, 0, 420],
    ['pavilhao', 1.48, 4, 0, -0.04, 220],
    ['casa', 1.41, 4, 0, -0.04, 145],
  ]) {
    const d = read(name),
      world = characterWorld(field)
    try {
      for (const open of name === 'casa' ? [false, true] : [false]) {
        if (open) d.elements.find((e) => e.kind === 'door').open = true
        world.sync(planArchitecture(d).colliders)
        for (const r of [0.2, 0.22, 0.28, 0.34]) {
          const actor = { x, y: 0, z, r, grounded: true }
          let peak = 0
          for (let i = 0; i < steps; i++) {
            world.step(actor, 1 / 60, { dx, dz })
            peak = Math.max(peak, actor.y)
          }
          assert.ok(actor.grounded)
          if (name === 'escada') {
            assert.ok(actor.x > 2.5)
            near(actor.y, 1.8, 0.02)
          }
          if (name === 'passarela') {
            assert.ok(actor.x > 7)
            near(actor.y, 0, 0.02)
            near(peak, 0.92, 0.02)
          }
          if (name === 'pavilhao') {
            assert.ok(actor.z < -3)
            near(peak, 0.4, 0.02)
          }
          if (name === 'casa') {
            assert.ok(open ? actor.z < 0 : actor.z > 1.45)
            near(actor.y, 0.36, 0.02)
          }
        }
      }
    } finally {
      world.dispose()
    }
  }
})

test('joint variation changes physical plank seams but not span, volume or ports', () => {
  for (const kind of ['floor', 'walkway']) {
    const d = doc(part(kind, { size: [6, 1, 2], count: 12, jitter: 0.2 }))
    const a = planArchitecture(d),
      b = planArchitecture({ ...d, seed: 10 })
    assert.deepEqual(a, planArchitecture(d))
    assert.notDeepEqual(a.colliders, b.colliders)
    assert.deepEqual(a.elements[0].ports, b.elements[0].ports)
    near(a.volume, b.volume)
    for (const p of [a, b]) {
      let left = -3
      for (const box of p.colliders.slice(0, 12)) {
        near(box.x - box.halfX, left)
        left = box.x + box.halfX
      }
      near(left, 3)
    }
    d.elements[0].jitter = 0.4
    assert.throws(() => planArchitecture(d), RangeError)
  }
})

test('walkable ports align on the deck, independently of overall height and railings', () => {
  for (const name of ['escada', 'passarela']) {
    const d = read(name)
    const p = planArchitecture(d)
    for (const e of d.elements.filter((e) => ['start', 'end'].includes(e.join?.face))) {
      const src = p.elements.find((o) => o.id === e.id).ports[e.join.via]
      const dest = p.elements.find((o) => o.id === e.join.to).ports[e.join.face]
      for (let i = 0; i < 3; i++) near(src.point[i], dest.point[i])
      near(src.point[1], name === 'escada' ? 1.8 : 0.92)
    }
  }
})
