import test from 'node:test'
import assert from 'node:assert/strict'
import { scene } from '@travessia/engine/scene'
import { schema } from '../schema.js'
import { recipes } from '../src/recipes.js'

test('Studio validates and reopens complete Veredas documents and displays the real prices',()=>{
  const port=scene(schema),doc=schema.initial()
  doc.mission.seconds=16
  doc.terrain.seed=99
  doc.terrain.weather='storm'
  doc.entities.push({id:'ore',kind:'stone',x:3,z:1,size:5})
  assert.deepEqual(port.load(port.export(doc)),doc)
  for(const v of Object.values(recipes))assert.ok(schema.hint.includes(v.label))
  doc.entities[1].size=2.5
  assert.throws(()=>port.validate(doc))
  doc.entities[1].size=1
  doc.entities[1].kind='start'
  assert.throws(()=>port.validate(doc))
})
