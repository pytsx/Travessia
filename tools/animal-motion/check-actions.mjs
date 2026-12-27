// Run against a checkout of #208 or a main containing its public registry
// and runtime. The catalog intentionally has no hard dependency on them.
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { animalCapability, animalPresentation } from '../../engine/src/creatures/action-view.js'
import focus from './focus.json' with { type: 'json' }
const path = resolve(process.argv[2] ?? '.', 'engine/src/actions')
const { actionRegistry, compileAction } = await import(pathToFileURL(path + '/contract.js'))
const { actionRuntime } = await import(pathToFileURL(path + '/runtime.js'))
const registry = actionRegistry([animalCapability])
const plan = compileAction(focus, registry)
let leases = 0,
  value = 0,
  allowed = true
const present = animalPresentation({
  authorize: ({ actor, target, priority, mask }) =>
    allowed && actor === 'subject' && target === 'permitted' && priority === 32 && mask.includes('gaze'),
  acquire() {
    leases++
    return {
      write(_, v) {
        value = v
      },
      release() {
        leases--
        value = 0
      },
    }
  },
})
const runtime = actionRuntime({ registry, session: 'animals', mode: 'preview', present })
const inputs = { actor: 'subject', target: 'permitted' }
assert.equal(runtime.start(plan, { ...inputs, target: 'blocked' }, { edge: 1 }), null)
assert.equal(runtime.start(plan, inputs, { edge: 2, occupied: ['animal-gaze'] }), null)
assert.equal(leases, 0)
const action = runtime.start(plan, inputs, { edge: 3 })
action.tick(9)
assert.equal(value, 0.8)
action.pause()
action.tick(40)
assert.equal(value, 0.8)
action.resume()
action.cancel()
action.tick(3)
assert.ok(value > 0 && value < 0.8)
action.tick(3)
assert.equal(leases, 0)
const next = runtime.start(plan, inputs, { edge: 4 })
allowed = false
next.tick()
assert.equal(leases, 0)
assert.equal(runtime.active, 0)
runtime.dispose()
console.log('Action registry and runtime OK')
