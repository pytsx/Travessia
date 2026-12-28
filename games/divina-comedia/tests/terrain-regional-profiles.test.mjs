import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {regionalTerrainProfile} from '../src/terrain-regional-profiles.js'
import {proceduralTerrainMaterial,proceduralTerrainRecipe} from '../../../engine/src/terrain-procedural.js'
import {gameSpec} from '../game.js'
const hash=maps=>createHash('sha256').update(Buffer.concat(maps.map(t=>Buffer.from(t.image.data)))).digest('hex')
test('regional ground recipes follow eight authored biomes, preserve approved Selva exactly and are distinct with identical seed',()=>{
  assert.deepEqual(regionalTerrainProfile(0,234890),{id:'dark-forest',color:0xe6c2a8,bumpScale:.19,recipe:{seed:234890}})
  const hashes=new Set(),ids=[]
  for(let i=0;i<8;i++){
    const p=regionalTerrainProfile(i,42);assert.equal(p.id,gameSpec.variants[i].biome);ids.push(p.id)
    const r=proceduralTerrainRecipe(p.recipe)
    assert.deepEqual(proceduralTerrainRecipe(JSON.parse(JSON.stringify(r))),r)
    const m=proceduralTerrainMaterial({...p,quality:0})
    try{assert.equal(m.maps.length,9);assert.ok(m.maps.every(t=>t.isDataTexture));hashes.add(hash(m.maps));assert.equal(m.material.normalScale.x,p.bumpScale*5);const before=hash(m.maps);m.setWetness(1);assert.equal(hash(m.maps),before)}
    finally{m.release()}
  }
  assert.equal(new Set(ids).size,8);assert.equal(hashes.size,8)
  assert.equal(regionalTerrainProfile(3,42).bumpScale,.055)
  assert.throws(()=>regionalTerrainProfile(8,42))
  const editable=regionalTerrainProfile(1,42);editable.recipe.layers.soil.color='#ffffff'
  assert.notEqual(regionalTerrainProfile(1,42).recipe.layers.soil.color,'#ffffff')
})
