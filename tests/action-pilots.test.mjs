import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { createVfx } from '@travessia/engine/vfx'
import { createBodyActions, bodyClips } from '@travessia/engine/body-actions'
import { createFacialPresentation } from '@travessia/engine/facial'
import { actionRuntime, compileAction } from '@travessia/engine/actions'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { library, examples, input, facts } from '../tools/actions/pilots.js'
import { physicalHost, source } from '../tools/actions/host.js'
import { actor, humans, data } from './body-rig.mjs'
await prepareCharacters()
function fixture(key, { condition = 'ok', mode = 'live', max = 3, occupied = [], edit } = {}) {
  const host = mode === 'live' ? physicalHost(key, condition) : undefined
  const scene = new Scene()
  const fx = createVfx(scene, { particles: 96, segments: 192, effects: max })
  const { rig, clips } = actor()
  const base = humans.groundActionMotion(rig, clips, { contextual: bodyClips, floor: () => 0 })
  const pose = createBodyActions(rig, clips, base),
    body = { ...source }
  const face = createFacialPresentation(humans.humanHead(rig, data.man, 0x443322))
  let leases = 0,
    progress = 0,
    camera = 0
  const sounds = []
  const lib = library(() => {
    leases++
    return {
      body,
      bones: rig.bones,
      clips,
      base,
      pose,
      face,
      fx,
      sockets: { tip: rig.bones.hand_r },
      resolve(step) {
        const position = host?.anchor()
        return position ? { authorized: true, position, targetId: step.target } : null
      },
      audio: {
        emit(event) {
          sounds.push(event)
          return { status: 'played' }
        },
        stopEmitter() {},
      },
      progress: (v) => (progress = v),
      camera: (v) => (camera = v.strength),
      release() {
        leases--
      },
    }
  })
  const runtime = actionRuntime({ ...lib, host, session: 'fixture', mode })
  const doc = structuredClone(examples[key])
  edit?.(doc)
  const plan = compileAction(doc, lib.registry)
  const opt = { edge: 1, facts, occupied }
  const s = runtime.start(plan, input, opt)
  assert.equal(runtime.start(plan, input, opt), null)
  function step(n) {
    for (let i = 0; i < n; i++) {
      s.tick()
      host?.step()
      fx.update(1 / 60)
    }
  }
  return {
    s,
    host,
    sounds,
    face,
    fx,
    body,
    step,
    rig,
    get camera() {
      return camera
    },
    get progress() {
      return progress
    },
    close() {
      runtime.dispose()
      assert.equal(leases, 0)
      assert.equal(fx.stats.effects, 0)
      assert.equal(fx.stats.particles, 0)
      assert.deepEqual(body, source)
      host?.dispose()
      fx.dispose()
      face.dispose()
      rig.skeleton.dispose()
    },
  }
}
for (const key of ['tap', 'hold'])
  test('native ' + key + ' emits once and sweeps the real volume without modifying locomotion', () => {
    const f = fixture(key)
    try {
      if (key === 'hold') {
        f.step(25)
        assert.ok(f.progress > 0 && f.progress < 1 && f.camera > 0 && f.fx.stats.particles > 0)
        assert.deepEqual(f.host.events, [])
        f.step(26)
      }
      assert.deepEqual(f.host.events, ['launch'])
      f.step(68)
      assert.deepEqual(f.host.events, ['launch', 'hit 1:0'])
      assert.ok(f.sounds.length)
    } finally {
      f.close()
    }
  })
test('native open space, denied host, real occluder, range and cancellation', () => {
  for (const condition of ['ok', 'deny', 'wall', 'far', 'cancel']) {
    const f = fixture('push', { condition })
    try {
      f.step(27)
      assert.deepEqual(f.host.events, [])
      const old = f.host.box.z
      if (condition === 'cancel') f.s.cancel()
      f.step(52)
      if (condition === 'ok') {
        assert.deepEqual(f.host.events, ['impulse'])
        assert.ok(f.host.box.z > old + 0.2)
      } else {
        assert.deepEqual(f.host.events, [])
        assert.ok(Math.abs(f.host.box.z - old) < 0.005)
      }
    } finally {
      f.close()
    }
  }
})
test('native loss, full effect pool, unavailable hand and preview cannot launch', () => {
  for (const name of ['missing', 'preview', 'occupied', 'cancel', 'full']) {
    const f = fixture('hold', {
      mode: name === 'preview' ? 'preview' : 'live',
      occupied: name === 'occupied' ? ['l'] : [],
      max: 1,
      edit: (d) => {
        if (name === 'full') d.tracks.push({ ...d.tracks.find((t) => t.id === 'light'), id: 'duplicate' })
      },
    })
    try {
      if (name === 'occupied') {
        assert.equal(f.s, null)
        continue
      }
      f.step(27)
      if (name === 'missing') f.host.remove()
      if (name === 'cancel') f.s.cancel('focus')
      f.step(60)
      assert.deepEqual(f.host?.events ?? [], [])
      if (name === 'full') assert.equal(f.s.inspect().reason, 'resource')
      if (name === 'preview') assert.equal(f.sounds.length, 0)
    } finally {
      f.close()
    }
  }
})
test('social performance uses hand, native pose, face and a semantic cue with no request', () => {
  const f = fixture('welcome')
  try {
    f.step(26)
    assert.ok(f.face.active)
    assert.equal(f.sounds.length, 1)
    f.step(100)
    assert.equal(f.s.inspect().state, 'finished')
    assert.deepEqual(f.host.events, [])
    assert.ok(!f.s.inspect().events.some((e) => e.type === 'request'))
  } finally {
    f.close()
  }
})

test('welcome · isolating one lane leaves the other expressions and arm clock intact', () => {
  function sample(skip) {
    const f = fixture('welcome', { edit: doc => { doc.tracks = doc.tracks.filter(t => t.id !== skip) } })
    const frames = []
    let smile = 0
    const apply = f.face.step.bind(f.face)
    f.face.step = (...args) => {
      const pose = apply(...args)
      smile = pose.smile
      return pose
    }
    const q = bone => f.rig.bones[bone].quaternion.toArray()
    try {
      for (let tick = 0; tick < 45; tick++) {
        f.step(1)
        frames.push({ smile, finger: q('index_01_l'), arm: q('upperarm_r'), tick: f.s.inspect().tick })
      }
      assert.equal(f.sounds.length, 1)
      f.s.cancel()
      f.step(30)
      assert.equal(f.s.inspect().resources, 0)
      assert.deepEqual(f.host.events, [])
      return frames
    } finally {
      f.close()
    }
  }
  const full = sample(null), quiet = sample('smile'), free = sample('hand')
  assert.ok(full.some(f => f.smile > .2))
  assert.ok(quiet.every(f => f.smile === 0))
  assert.ok(full.some((f,i) => f.finger.some((x,k) => Math.abs(free[i].finger[k] - x) > .01)))
  const arm = frames => frames.map(f => [f.arm,f.tick])
  assert.deepEqual(arm(full), arm(quiet))
  assert.deepEqual(arm(full), arm(free))
  assert.deepEqual(full.map(f => f.smile), free.map(f => f.smile))
  assert.deepEqual(full.map(f => f.finger), quiet.map(f => f.finger))
})
