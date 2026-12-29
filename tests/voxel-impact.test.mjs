import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture,packet,terrainHash,volume,recipe} from './helpers/sdf-impact.mjs'
const close=(a,b,tolerance=1e-6)=>assert.ok(Math.abs(a-b)<tolerance,a+' vs '+b)
test('subcell seam, exact sparse reversal, actual Rapier height and persistent receipt within a visit',()=>{
  const f=fixture(),{world}=f
  try{
    const hash=terrainHash(world),base=volume(world),height=f.height()
    const r=f.hit(packet())
    assert.equal(r.status,'committed',JSON.stringify(r))
    assert.equal(r.dirty.length,4)
    assert.equal(world.stats.remeshes,4)
    assert.ok(f.height()<height-.1)
    assert.ok(r.ledger.removedM3>0&&r.ledger.removedM3<.5**3)
    close(r.ledger.removedM3,base-volume(world))
    assert.equal(f.hit(packet()).reason,'duplicate')
    assert.equal(world.restore({revision:1,owner:'forged'}).status,'denied')
    f.actors.push({x:-2,y:1,z:-2,r:.3,height:1.8})
    assert.equal(world.restore({revision:1,owner:r.ledger.owner}).reason,'occupied-or-host-denied')
    f.actors.pop()
    const restored=world.restore({revision:1,owner:r.ledger.owner})
    assert.equal(restored.ledger.depositedKg,r.ledger.removedKg)
    assert.equal(terrainHash(world),hash)
    assert.equal(f.height(),height)
    assert.deepEqual(world.snapshot().deltas,[])
    assert.equal(world.restore({revision:2,owner:r.ledger.owner}).status,'denied')
    assert.equal(f.character.terrainCount,f.rigid.terrainCount)
    console.log('subcell',JSON.stringify({hash,height,receipt:r}))
  }finally{f.dispose()}
})
test('deposit and extraction share one native transaction, signed volume, mass and work balance',()=>{
  const f=fixture(),{world}=f
  try{
    const base=volume(world),h=f.height(),destinationM=[2,2,2]
    const answer=f.hit(packet('move'),{destinationM})
    assert.equal(answer.status,'committed',JSON.stringify(answer))
    const a=answer.ledger
    assert.ok(a.depositedM3>0&&a.sinkM3>=0)
    close(a.removedM3,a.depositedM3+a.sinkM3,1e-12)
    close(a.removedKg,a.depositedKg+a.sinkKg,1e-10)
    close(a.inputJ,a.workJ+a.remainingJ+a.onsetJ)
    close(base-volume(world),a.sinkM3)
    assert.ok(f.height()<h&&f.height(2,2)>h)
    assert.equal(world.revision,1)
    assert.equal(world.restore({revision:1,owner:a.owner}).status,'denied')
    console.log('transport',JSON.stringify(a))
  }finally{f.dispose()}
})
test('native stage and retire rollback, stale, occupied deposit, outside, low energy and capacity leave no trace',()=>{
  const f=fixture(),{world}=f
  try{
    const initial=world.snapshot(),h=f.height(),hash=terrainHash(world),stats=world.stats
    function intact(){
      assert.deepEqual(world.snapshot(),initial)
      assert.equal(terrainHash(world),hash)
      assert.deepEqual(world.stats,stats)
      assert.equal(f.height(),h)
      assert.equal(f.character.terrainCount,stats.render)
      assert.equal(f.rigid.terrainCount,stats.render)
    }
    for(const patch of [{positionM:[12,2,0]},{radiusM:2},{speedMps:.01},{speedMps:0}]){
      assert.equal(f.hit(packet('a',patch)).status,'denied')
      intact()
    }
    assert.equal(f.hit(packet(),{revision:1}).reason,'stale')
    assert.equal(f.hit(packet(),{destinationM:[-2,2,-2]}).reason,'no-deposit')
    assert.equal(f.hit(packet(),{destinationM:[2,1.5,2]}).reason,'solid-destination')
    f.actors.push({x:2,y:2,z:2,r:.4,height:1.8})
    assert.equal(f.hit(packet(),{destinationM:[2,2,2]}).reason,'occupied-or-host-denied')
    f.actors.pop()
    intact()
    f.inject(2)
    assert.throws(()=>f.hit(packet()),/stage refused/)
    intact()
    f.inject(-1,2)
    assert.throws(()=>f.hit(packet()),/remove refused/)
    intact()
    assert.equal(f.hit(packet()).status,'committed')
  }finally{f.dispose()}
})

test('single-material physical transport cannot turn existing sand into credited rock',()=>{
  const f=fixture(null,{...recipe,materialZones:[
    {min:[0,0],max:[10,24],material:'river-sand'},
    {min:[13,0],max:[24,24],material:'fractured-scree'},
  ]}),{world}=f
  try{
    const before=world.snapshot(),hash=terrainHash(world),stats=world.stats
    const {massKg,speedMps,...base}=packet('stone-move',{positionM:[3,2,-2]})
    const s={...base,energyJ:1e6}
    // A rock deposit intersecting old sand would let the conservative
    // hardest-positive tetra rule miscredit previously present sand.
    const r=f.hit(s,{destinationM:[-3,2.15,2]})
    assert.equal(r.reason,'no-deposit',JSON.stringify(r))
    assert.deepEqual(world.snapshot(),before)
    assert.equal(terrainHash(world),hash)
    assert.deepEqual(world.stats,stats)
    // A detached deposit is still legitimate, including in another zone.
    const detached=f.hit(s,{destinationM:[-3,2.75,2]})
    assert.equal(detached.status,'committed',JSON.stringify(detached))
    assert.equal(detached.ledger.material,'fractured-scree')
    assert.ok(detached.ledger.depositedM3>0)
    const retry=f.hit({...s,eventId:'stone-recover',positionM:[-3,2.75,2]})
    assert.equal(retry.status,'committed',JSON.stringify(retry))
    assert.equal(retry.ledger.material,'fractured-scree')
    assert.ok(retry.ledger.removedKg<=detached.ledger.depositedKg+1e-8)
  }finally{f.dispose()}
})
test('trusted physical terrain moisture changes actual native resistance under same packet; absent port unchanged',()=>{
 let calls=0
 const dry=fixture(null,recipe,()=>{calls++;return 0}),wet=fixture(null,recipe,()=>1),legacy=fixture()
 try{
   const p=packet('wetness')
   const a=dry.hit(p),b=wet.hit(p),c=legacy.hit(p)
   assert.equal(a.status,'committed');assert.equal(b.status,'committed');assert.equal(c.status,'committed')
   assert.equal(a.ledger.material,b.ledger.material)
   assert.equal(a.ledger.moisture,0);assert.equal(b.ledger.moisture,1);assert.equal(c.ledger.moisture,undefined)
   assert.ok(a.ledger.onsetJ<b.ledger.onsetJ)
   assert.equal(calls,1)
   close(a.ledger.inputJ,a.ledger.workJ+a.ledger.remainingJ+a.ledger.onsetJ)
   close(b.ledger.inputJ,b.ledger.workJ+b.ledger.remainingJ+b.ledger.onsetJ)
   console.log('Actual native same-material wetness onset',a.ledger.material,a.ledger.onsetJ,b.ledger.onsetJ)
 }finally{dry.dispose();wet.dispose();legacy.dispose()}
})
