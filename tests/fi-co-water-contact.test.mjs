import {test} from 'node:test'
import assert from 'node:assert/strict'
import {actorWaterContact,articulatedWake} from '../games/divina-comedia/src/articulated-wake.js'

const profile={segments:{hand:{displacedVolume:.001},leg:{displacedVolume:.004}}}
const palm={body:7,segment:'hand',wetVolume:.0005,center:[2,-.02,3],dragWork:-.25}
const leg={body:7,segment:'leg',wetVolume:.002,center:[5,0,4],dragWork:-1}
test('WATERFX × ART · one partial moving segment, dissipative work, no dry or submerged source',()=>{
  for(const bad of [{body:8},{segment:'x'},{wetVolume:0},{wetVolume:.001},{wetVolume:.002},
    {wetVolume:NaN},{center:null},{center:[0,NaN,0]},{dragWork:0},{dragWork:1},{dragWork:NaN}]){
    assert.equal(articulatedWake([{...palm,...bad}],7,profile),null)
  }
  assert.deepEqual(articulatedWake([palm,{...leg,body:9}],7,profile),{x:2,z:3,strength:.5})
  const best=articulatedWake([leg,palm],7,profile)
  assert.ok(Object.isFrozen(best))
  assert.deepEqual(best,{x:5,z:4,strength:1})
  assert.deepEqual(articulatedWake([palm,leg],7,profile),best)
})

test('WATERFX × ART · a physically quiet actor suppresses only its own KCC source',()=>{
  const actor={hp:54,x:2,z:4,moving:.5,vy:0}
  const field={submerged:()=>.4}
  const game={climate:{state:{swell:1}}}
  const legacy=actorWaterContact(game,field,actor,5)
  assert.ok(legacy.strength>0)
  let measured=null
  game.dizimoPilot={waterContact:(m,f)=>m===actor&&f===field?measured:undefined}
  assert.equal(actorWaterContact(game,field,actor,5),null)
  assert.deepEqual(actorWaterContact(game,field,{...actor},5),legacy)
  measured=articulatedWake([palm],7,profile)
  assert.equal(actorWaterContact(game,field,actor,5),measured)
  delete game.dizimoPilot
  assert.deepEqual(actorWaterContact(game,field,actor,5),legacy)
  assert.equal(actorWaterContact(game,field,{...actor,hp:0},5),null)
})
