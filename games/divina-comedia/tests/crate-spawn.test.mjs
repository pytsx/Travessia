import test from 'node:test'
import assert from 'node:assert/strict'
import {crateSpawn} from '../src/jogo.js'
import {start} from '../src/mundo.js'

test('authored crate preserves priority and skips a fully blocked row and wet fallback',()=>{
  const field={bank:(x,z)=>z===start-4?0:1}
  const row=[3,-3,4,-4].map(x=>({x,z:start-2,r:.5}))
  assert.deepEqual(crateSpawn([],field),{x:3,z:start-2})
  assert.deepEqual(crateSpawn(row.slice(0,1),field),{x:-3,z:start-2})
  assert.deepEqual(crateSpawn(row,field),{x:3,z:start-6})
  assert.equal(crateSpawn(row,{bank:()=>0}),null)
})
