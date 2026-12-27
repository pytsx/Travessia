import {test} from 'node:test'
import assert from 'node:assert/strict'
import {defineGame} from '@travessia/engine'
import {gameSpec} from '../game.js'
test('Divina authors a bounded finer orbit tolerance with its slower day; no other host required to opt in',()=>{
  assert.equal(gameSpec.world.daySeconds,1800)
  assert.equal(gameSpec.visuals.shadowOrbitTolerance,.4)
  for(const value of [0,.24,1.01,null,'0.4',Infinity]){
    const altered={...gameSpec,visuals:{...gameSpec.visuals,shadowOrbitTolerance:value}}
    assert.throws(()=>defineGame(altered),/shadowOrbitTolerance/)
  }
  const visuals={...gameSpec.visuals};delete visuals.shadowOrbitTolerance
  assert.equal(defineGame({...gameSpec,visuals}).visuals.shadowOrbitTolerance,undefined)
})
