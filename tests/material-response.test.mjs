import test from 'node:test'
import assert from 'node:assert/strict'
import { materialResponse, prototypePhysicalMaterials as profiles, prototypeResistance as rows,
  materialResistance } from '@travessia/engine/physical-materials'
import {previewRecipe} from '../games/divina-comedia/src/voxel-preview.js'

const hit = {version:1,sourceId:'body',eventId:'1',tick:1,mode:'impact',positionM:[0,1,0],
  direction:[0,-1,0],shape:'sphere',radiusM:.5,durationTicks:0}
const [sand,soil,stone] = previewRecipe.materials
const response = (id,energyJ,local={availableM3:1},sourceId='body') =>
  materialResponse({...hit,sourceId,energyJ},previewRecipe.mechanics.profiles[id],rows[id],local)

test('actual palette shares SI profiles, distinct thresholds and quantitative work',()=>{
  const sample = previewRecipe.materials.map(id=>response(id,500))
  assert.deepEqual(sample.map(r=>r.kind),['remove','remove','none'])
  assert.ok(sample[0].volumeM3 > sample[1].volumeM3 * 2)
  assert.equal(sample[2].volumeM3,0)
  assert.equal(response(stone,2200).kind,'deform')
  assert.equal(response(stone,6000).kind,'remove')
  assert.ok(response(soil,500,{availableM3:1,moisture:1}).volumeM3 < sample[1].volumeM3)
  console.log('500 J',JSON.stringify(sample))
})
test('monotonic volume and finite energy balance regardless of emitter, saturation or moisture',()=>{
  for(const id of previewRecipe.materials){
    let last=0
    for(const energy of [0,1,5,10,30,60,110,300,500,2000,5000,100000,1e9]){
      const v=response(id,energy)
      for(const source of ['object','spell','body']) assert.deepEqual(response(id,energy,{availableM3:1},source),v)
      assert.ok(Object.values(v).every(n=>typeof n==='string'||Number.isFinite(n)))
      assert.ok(v.volumeM3>=last && v.volumeM3<=Math.PI/6)
      last=v.volumeM3
      if(energy<=1)assert.deepEqual([v.kind,v.massKg,v.workJ],['none',0,0])
      assert.ok(Math.abs(v.onsetJ+v.workJ+v.remainingJ-energy)<1e-6)
      assert.equal(v.massKg,profiles[id].densityKgM3*v.volumeM3)
    }
    assert.equal(response(id,1e9,{availableM3:.012}).volumeM3,.012)
    assert.equal(response(id,1e9,{availableM3:0}).kind,'none')
    const heat=materialResponse({...hit,mode:'thermal',heatJ:1e6},profiles[id],rows[id],{availableM3:1})
    assert.equal(heat.remainingJ,heat.inputJ)
    assert.equal(heat.volumeM3,0)
  }
})
test('reject invalid saturation and profiles before proposing',()=>{
  for (const patch of [{damping:2},{moisture:-1},{yieldJ:Infinity},{ruptureJ:1},{cohesion:NaN},{version:2}])
    assert.throws(()=>materialResistance({...rows[sand],...patch}))
  for (const bad of [{availableM3:-1},{availableM3:Infinity},{availableM3:1,moisture:2}])
    assert.throws(()=>response(sand,500,bad))
})
