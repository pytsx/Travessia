import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { changedTransform, projectTransform } from '../studio/transform.js'
import { history } from '../studio/history.js'
import { blank, validate } from '../studio/world.js'

const entity = { id:1,kind:'block',x:1,y:2,z:3,yaw:170,scale:1,solid:true }
const start = { position:{x:1,y:8,z:3},yaw:170,scale:{x:1,y:1,z:1} }
const pose = (changes={}) => ({...start,...changes})
test('translation projects relative terrain altitude, snaps only changed coordinates and clamps document bounds',()=>{
  const next=projectTransform(entity,'translate',start,pose({position:{x:1.36,y:8.13,z:200}}))
  assert.deepEqual(next,{x:1.25,y:2.25,z:28,yaw:170,scale:1})
  const off=projectTransform(entity,'translate',start,pose({position:{x:1.36,y:8.13,z:3}}),false)
  assert.equal(off.x,1.36);assert.equal(off.y,2.13);assert.equal(off.z,3)
  assert.equal(projectTransform(entity,'translate',start,pose({position:{x:Infinity,y:8,z:3}})),null)
})
test('rotation is yaw-only across the quaternion branch, platform rotation is ignored and scale remains uniform',()=>{
  assert.equal(projectTransform(entity,'rotate',start,pose({yaw:-165})).yaw,195)
  assert.equal(projectTransform({...entity,kind:'platform'},'rotate',start,pose({yaw:0})).yaw,170)
  const scaled=projectTransform(entity,'scale',start,pose({scale:{x:1.46,y:1,z:1}}))
  assert.equal(scaled.scale,1.5)
  assert.equal(projectTransform(entity,'scale',start,pose({scale:{x:-5,y:1,z:1}})).scale,.25)
  assert.equal(projectTransform(entity,'scale',start,pose({scale:{x:20,y:1,z:1}})).scale,3)
})
test('many preview samples leave document unchanged; one accepted transform is one history entry, no-op is not',()=>{
  const h=history({...blank(),entities:[entity]},{load:validate,validate})
  let next
  for(let i=0;i<25;i++) next=projectTransform(entity,'translate',start,pose({position:{x:1+i/8,y:8,z:3}}))
  assert.deepEqual(h.document.entities,[entity])
  assert.equal(h.canUndo,false)
  assert.equal(changedTransform(entity,projectTransform(entity,'translate',start,start)),false)
  assert.equal(changedTransform(entity,next),true)
  h.edit(doc=>Object.assign(doc.entities[0],next))
  assert.equal(h.document.entities[0].x,4)
  h.undo()
  assert.deepEqual(h.document.entities,[entity])
  assert.equal(h.canUndo,false)
  h.redo()
  assert.equal(h.document.entities[0].x,4)
})

test('all asynchronous Studio asset operations share the gizmo interlock',()=>{
  const source=readFileSync(new URL('../studio/lab.js',import.meta.url),'utf8')
  assert.match(source,/function setBusy\(value\) \{\s*busy = value\s*if \(busy\) view.cancelTransform\(\)\s*syncTransform\(\)/)
  // Initial state declaration is the only literal assignment. Every
  // async path (play, placement, GLB, world open, command actor, terrain pack) must use it.
  assert.equal((source.match(/busy = (true|false)/g)||[]).length,1)
  assert.equal((source.match(/setBusy\(true\)/g)||[]).length,6)
  assert.equal((source.match(/setBusy\(false\)/g)||[]).length,6)
  assert.match(source,/setBusy\(true\);try\{await view.prepareTerrain\(\)\}finally\{setBusy\(false\)\}/)
  assert.match(source,/const enabled = .* !busy .*selected/)
})
