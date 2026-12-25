import test from 'node:test'
import assert from 'node:assert/strict'
import { scene } from '@travessia/engine/scene'
import { schema as forest } from '../games/divina-comedia/schema.js'
import { schema as sea } from '../games/titanic/schema.js'
import { history } from '../studio/history.js'
for (const schema of [forest, sea]) {
  const codec = scene(schema)
  test(schema.name + ' | ida e volta, migração v0 e validação de referências', () => {
    const d = schema.initial()
    assert.deepEqual(codec.load(codec.export(d)), d)
    const old = structuredClone(d)
    old.seed = d.terrain.seed
    delete old.terrain
    old.version = 0
    assert.deepEqual(codec.load(old), d)
    const other = d.entities.find((e) => e.kind !== schema.objective)
    for (const mutate of [
      (s) => (s.version = 2),
      (s) => (s.game = 'other'),
      (s) => (s.mission.first = other.id),
      (s) => (s.mission.first = 'gone'),
      (s) => s.entities.push(s.entities[0]),
      (s) => (s.entities[0].x = Infinity),
      (s) => (s.entities[0].kind = 'constructor'),
      (s) => (s.entities[0].html = ''),
      (s) => (s.terrain.weather = 'bad'),
      (s) => (s.terrain.seed = 0),
      (s) => (s.mission[schema.setting.key] = -1),
    ]) {
      const copy = structuredClone(d)
      mutate(copy)
      assert.throws(() => codec.load(copy))
      assert.throws(() => codec.export(copy))
    }
  })
  test(schema.name + ' | histórico transacional limitado, isolado e ramificado', () => {
    const h = history(schema.initial(), codec)
    for (let i = 1; i <= 67; i++) h.edit((d) => (d.terrain.seed = i))
    for (let i = 0; i < 65; i++) h.undo()
    assert.equal(h.document.terrain.seed, 3)
    h.redo()
    assert.throws(() => h.edit((d) => (d.entities = [])))
    assert.equal(h.document.terrain.seed, 4)
    assert.ok(h.canRedo)
    h.edit((d) => (d.title = 'Noite'))
    h.document.title = 'Erro'
    assert.equal(h.document.title, 'Noite')
    assert.ok(!h.canRedo)
  })
}
test('Áreas reservadas e regras de cada jogo', () => {
  for (const schema of [sea, forest]) {
    const d = schema.initial()
    Object.assign(d.entities[0], { x: 0, z: schema === sea ? 72 : 43 })
    assert.throws(() => scene(schema).validate(d))
  }
  const d = sea.initial()
  d.entities[1].id = 'outro'
  assert.throws(() => scene(sea).validate(d))
})
