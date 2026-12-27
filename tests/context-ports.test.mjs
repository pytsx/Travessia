import test from 'node:test'
import assert from 'node:assert/strict'
import { actionRuntime, nativeActions, compileAction } from '@travessia/engine/actions'
import { behaviorInputs, behaviorActions, createBehavior } from '@travessia/engine/behavior'
import { attributeSession } from '@travessia/engine/attributes'
import { climate } from '@travessia/engine'
const self = { x: 0, z: 0 }
const binding = { actor: 'walker', visit: 'first', home: self }
const recipe = {
  id: 'react',
  version: 1,
  initial: 'idle',
  inputs: ['warning', 'energy'],
  senses: { range: 8, halfAngle: 1, memory: 2, capacity: 4 },
  states: [
    { id: 'idle', action: { kind: 'rest' } },
    { id: 'warn', action: { kind: 'request', capabilities: ['wave'] } },
  ],
  transitions: [
    {
      id: 'danger',
      from: 'idle',
      to: 'warn',
      priority: 10,
      when: [
        { fact: 'warning', op: 'eq', value: true },
        { fact: 'energy', op: 'gt', value: 1 },
      ],
    },
    {
      id: 'clear',
      from: 'warn',
      to: 'idle',
      priority: 1,
      when: [{ fact: 'warning', op: 'eq', value: false }],
    },
  ],
}
function fixture(accepted, release = 0) {
  const attributes = attributeSession(
    {
      version: 1,
      attributes: [
        { id: 'energy', type: 'number', unit: 'u', base: 4, min: 0, max: 20, round: 'none', override: true },
      ],
      effects: [],
    },
    { session: 'visit', authorize: () => false },
  )
  attributes.register('walker')
  const weather = climate()
  weather.set('storm')
  weather.update(3)
  const read = (warning) =>
    behaviorInputs({ actor: 'walker', attributes, read: ['energy'], climate: weather.state, warning })
  assert.equal(read(true).storm, 1)
  let calls = 0,
    leases = 0,
    seq = 0,
    allow = false
  const lib = nativeActions({
    ports: ['send'],
    acquire() {
      leases++
      return {
        progress() {},
        release() {
          leases--
        },
      }
    },
  })
  const runtime = actionRuntime({
    ...lib,
    session: 'visit',
    mode: 'live',
    host: {
      inspect: () => true,
      request: () => {
        calls++
        return accepted
      },
    },
  })
  const plan = compileAction(
    {
      version: 1,
      id: 'wave',
      revision: 1,
      seed: 7,
      inputs: { actor: 'actor' },
      facts: { open: 'flag' },
      policy: { concurrency: 'deny', suspend: 'pause', release },
      phases: [{ id: 'ready', ticks: 12 }],
      tracks: [
        {
          id: 'show',
          phase: 'ready',
          offset: 0,
          ticks: 12,
          use: 'presentation-progress',
          version: 1,
          params: { intensity: 1 },
          mask: [],
          priority: 1,
          curve: 'linear',
          fade: 0,
        },
      ],
      markers: [
        {
          id: 'call',
          phase: 'ready',
          offset: 2,
          use: 'send',
          version: 1,
          when: { fact: 'open', equals: true },
        },
      ],
    },
    lib.registry,
  )
  const actions = behaviorActions({
    ...binding,
    runtime,
    resolve: (i) =>
      i.capability === 'wave' ? { plan, input: { actor: 'walker' }, facts: { open: true } } : null,
    nextEdge: () => ++seq,
    canInterrupt: () => allow,
  })
  const b = createBehavior(recipe, { ...binding, interrupt: actions.interrupt })
  return {
    step(warning = true, {committed=false, resident=true} = {}) {
      const i = b.step({ self, inputs: read(warning), capabilities: resident?['wave']:[], committed })
      // Forward every non-null proposal; wait/rejection can release a live
      // reservation even though no new action may start.
      if (i) {
        const status = actions.apply(i)
        if (i.kind === 'request') b.feedback(i, status)
      }
      return b.inspect()
    },
    rebase() {
      const prior = b.inspect().intent
      b.rebase(10, -2)
      assert.equal(b.feedback(prior, 'completed'), false)
    },
    leases: () => leases,
    allow() {
      allow = true
    },
    end(n) {
      actions.dispose()
      b.dispose()
      runtime.dispose()
      attributes.dispose()
      assert.equal(calls, n)
      assert.equal(leases, 0)
    },
  }
}
test('real composer calls host once, respects denial and releases lanes', () => {
  for (const ok of [true, false]) {
    const f = fixture(ok)
    let last
    for (let i = 0; i < 24; i++) last = f.step()
    assert.equal(last.status, ok ? 'completed' : 'rejected')
    f.end(1)
  }
})
test('committed action can be interrupted only with permission', () => {
  const f = fixture(true)
  f.step()
  assert.equal(f.step(false).state, 'warn')
  f.allow()
  assert.equal(f.step(false).state, 'idle')
  f.end(0)
})

test('rebase invalidates the old proposal but keeps the interruption gate', () => {
  const f = fixture(true)
  f.step()
  f.rebase()
  assert.equal(f.step(false).state, 'warn')
  assert.equal(f.leases(), 1)
  f.allow()
  assert.equal(f.step(false).state, 'idle')
  f.end(0)
})
test('authorized interruption preserves authored compositor release without firing markers', () => {
  const f = fixture(true, 3)
  f.step()
  f.allow()
  assert.equal(f.step(false).state, 'warn')
  assert.equal(f.leases(), 1)
  f.step(false)
  assert.equal(f.step(false).status, 'cancelled')
  assert.equal(f.leases(), 0)
  assert.equal(f.step(false).state, 'idle')
  f.end(0)
})
test('authority refusal finishes the authored release and rejects exactly once', () => {
  const f = fixture(false, 3)
  f.step()
  f.step()
  assert.equal(f.step().status, 'running')
  assert.equal(f.leases(), 1)
  f.step()
  f.step()
  assert.equal(f.step().status, 'rejected')
  assert.equal(f.leases(), 0)
  f.end(1)
})


test('resident loss and committed wait release the current lease before teardown; only a fresh edge can emit',()=>{
  for(const lost of [{resident:false},{committed:true}]){
    const f=fixture(true,3)
    const first=f.step(true)
    assert.equal(first.intent.kind,'request')
    assert.equal(f.leases(),1)
    const edge=first.intent.edge
    const next=f.step(true,lost)
    assert.equal(next.intent.kind,'wait')
    assert.equal(f.leases(),0)
    // Repeated ticks on the old edge must not reissue the canceled marker.
    const repeated=f.step(true)
    assert.equal(repeated.intent.edge,edge)
    assert.equal(f.leases(),0)
    // Real transition away and back opens a new edge, without resurrecting
    // the previous lease. Exactly one host request on the fresh action.
    f.step(false)
    const fresh=f.step(true)
    assert.ok(fresh.intent.edge>edge)
    assert.equal(f.leases(),1)
    for(let i=0;i<24;i++)f.step(true)
    assert.equal(f.leases(),0)
    f.end(1)
  }
})
