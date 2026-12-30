import test from 'node:test'
import assert from 'node:assert/strict'
import { farm,advanceBed,bedAt,weatherGrid,yieldOf } from '../src/farming.js'
import { generate } from '../src/world.js'

test('flask validates the original bank ray through the moving waterline',async()=>{
  const save=generate(4172)
  save.tick=360
  save.player={x:4.816326685945193,y:3.489270963196468,z:3.0017191529277625,vy:0,grounded:true}
  const g=await farm(save)
  try{
    await g.settle()
    assert.throws(()=>g.refill(4.8,3))
    assert.equal(g.world.data.flask,undefined)
    for(let i=0;i<80;i++){
      g.refill()
      assert.equal(g.world.data.flask,3)
      g.world.data.flask=0
      g.world.data.tick++
    }
  }finally{g.world.dispose()}
})

test('same wheat, same soil, climate and start time, different irrigation only',()=>{
  const dry={...bedAt(4172,3,3.5,1,'dry-loam',0),planted:true}
  const wet={...dry,moisture:1}
  const sand={...wet,material:'river-sand'}
  const future=structuredClone(wet)
  for(const b of [wet,dry,sand])advanceBed(4172,b,600)
  console.log('10s',{dry:dry.growth,wet:wet.growth,sand:sand.growth,remaining:wet.moisture})
  assert.ok(wet.moisture<1 && wet.growth>dry.growth && wet.growth>sand.growth)
  const restored=JSON.parse(JSON.stringify(wet))
  for(let s=11;s<=600;s++)advanceBed(4172,restored,s*60)
  advanceBed(4172,future,36000)
  advanceBed(4172,dry,36000)
  assert.deepEqual(restored,future)
  console.log('yield',{wet:yieldOf(future),dry:yieldOf(dry),wetAge:future.age,dryAge:dry.age})
  assert.ok(future.age<dry.age)
  assert.ok(yieldOf(future)>yieldOf(dry))
})
test('rain charges the engine store and neighboring grid samples coincide',()=>{
  let peak=0
  for(const seed of [4172,18,70,321,5523,20,72]) {
    const a=weatherGrid(seed,0,0), b=weatherGrid(seed,11,0)
    a.update(3600);b.update(3600)
    const rain=a.source.sampleAt(5,5).rain
    assert.deepEqual(a.source.sampleAt(5,5),b.source.sampleAt(5,5))
    const wet=bedAt(seed,3,3,1,'dry-loam',3600)
    if(rain>peak){peak=rain;console.log({seed,rain,moisture:wet.moisture})}
    if(rain>.5)assert.ok(wet.moisture>.45)
  }
  assert.ok(peak>.5)
})
