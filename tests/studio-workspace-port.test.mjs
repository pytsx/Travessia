import test from 'node:test'
import assert from 'node:assert/strict'
import {workspacePort} from '../studio/workspace-port.js'
test('immutable projection, coalesced native signals, only explicit commands',async()=>{
  let rev=0,world={entities:[{id:1,x:2}]},selected=''
  const {port,notify}=workspacePort(()=>({revision:rev,objects:world.entities,selected}),{
    select(id){if(id===1){selected='1';notify()}},
    edit(x){world.entities[0].x=x;rev++;notify()}
  },{select:[Number.isInteger],edit:[Number.isFinite]})
  const seen=[],off=port.subscribe(s=>seen.push(s))
  const initial=port.snapshot()
  assert.ok(Object.isFrozen(initial.objects[0]))
  assert.throws(()=>{initial.objects[0].x=999},TypeError)
  assert.equal(world.entities[0].x,2)
  assert.throws(()=>port.command('__proto__'),/desconhecido/)
  assert.throws(()=>port.command('edit','4'),/inválidos/)
  assert.throws(()=>port.command('select',1,2),/inválidos/)
  port.command('select',1);port.command('edit',3)
  await Promise.resolve()
  assert.equal(seen.length,1)
  assert.deepEqual(seen[0],{revision:1,objects:[{id:1,x:3}],selected:'1'})
  off();port.command('edit',4);await Promise.resolve()
  assert.equal(seen.length,1)
  assert.deepEqual(initial,{revision:0,objects:[{id:1,x:2}],selected:''})
})
