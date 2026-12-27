import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {validate,makeWorld} from '../../studio/world.js'
import {validateGLB} from '@travessia/engine/assets'
import {resolvePlayerSpawn} from '../../studio/player-spawn.js'
import {operationSteps} from '../../studio/operations-authoring.js'
const file=new URL('./estacao07.json',import.meta.url)
const {models,...doc}=JSON.parse(readFileSync(file,'utf8'))
const assets=new Map()
for(const [id,base64] of Object.entries(models)){
 const b=Buffer.from(base64,'base64'),raw=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)
 const verified=validateGLB(raw);assert(verified)
 assets.set(id,b.length)
}
assert.equal(assets.size,4)
assert.equal(doc.entities.length,75)
validate(doc)
const world=makeWorld(doc)
const spawn=resolvePlayerSpawn(doc.playerSpawn,{field:world.field})
assert.equal(spawn.legacy,false)
assert.equal(world.water!=null,true)
assert.deepEqual(operationSteps(doc).map(s=>s.kind==='interaction'?s.target.actionId:s.kind),['push','checkpoint-switch','reach'])
assert.equal(doc.movementProfile,'explore')
console.log('Station 07 valid',JSON.stringify({entities:doc.entities.length,assets:Object.fromEntries(assets),spawn,objectives:operationSteps(doc).map(s=>s.kind),water:true}))
