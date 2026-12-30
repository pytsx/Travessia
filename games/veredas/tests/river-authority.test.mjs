import test from 'node:test'
import assert from 'node:assert/strict'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
import {water,riverHalfWidth,riverSurfaceAt,riverWetAt} from '../src/land.js'
test('physical river query at original native bank ray agrees with moving waterline and direct refill',async()=>{
 const save=generate(4172,{climatologyKey:'regional-v1'})
 save.tick=360
 save.player={x:4.816326685945193,y:3.489270963196468,z:3.0017191529277625,vy:0,grounded:true}
 const g=await farm(save),w=g.world
 try{
  await g.settle()
  const x=6.82,z=3,y=w.surface(x,z).y
  assert(y>water);assert.equal(riverWetAt(w.land,x,z,y),false) // stable procedural map
  const observations=[]
  let previous
  for(let i=0;i<500;i++){
   assert(w.step(0,0))
   const sky=g.weather().state,wet=riverWetAt(w.land,x,z,y,sky)
   if(wet===previous)continue
   previous=wet
   if(wet){
    w.atomic(()=>g.refill(x,z))
    assert.equal(w.data.flask,3)
   }else{
    assert.throws(()=>w.atomic(()=>g.refill(x,z)),/água do rio/)
    assert.equal(w.data.flask,undefined)
   }
   observations.push({tick:w.data.tick,y,water:riverSurfaceAt(w.land,x,z,sky),wet})
   if(observations.length===2)break
  }
  assert.deepEqual(observations.map(q=>q.wet),[false,true])
  // Real off-axis selected point (not player's z and not keyboard fallback).
  const selected={x:7,z:3.75},native=w.surface(selected.x,selected.z)
  assert(riverWetAt(w.land,selected.x,selected.z,native.y,g.weather().state))
  w.atomic(()=>g.refill(selected.x,selected.z));assert.equal(w.data.flask,3)
  assert.equal(riverSurfaceAt(w.land,w.land.river(z)+riverHalfWidth+.01,z),null)
  console.log(JSON.stringify({observations,offAxis:selected,nativeY:native.y,flask:w.data.flask}))
 }finally{w.dispose()}
})
test('dry lowland below global river elevation is not shown as water and never refills',async()=>{
 const save=generate(4172,{climatologyKey:'regional-v1'})
 save.player={x:-13.5,z:-14.25,y:3,vy:0,grounded:false}
 const g=await farm(save),w=g.world
 try{
  await g.settle()
  const x=-14.25,z=-14.25,point=w.surface(x,z),procedural=w.land.heightAt(x,z)
  assert(point.y<water&&procedural<water)
  assert(Math.abs(x-w.land.river(z))>riverHalfWidth)
  assert.equal(riverSurfaceAt(w.land,x,z),null)
  assert.equal(riverWetAt(w.land,x,z,procedural),false)
  assert.equal(riverWetAt(w.land,x,z,point.y,g.weather().state),false)
  const before=w.snapshot()
  assert.throws(()=>w.atomic(()=>g.refill(x,z)),/água do rio/)
  assert.deepEqual(w.snapshot(),before)
  console.log(JSON.stringify({x,z,procedural,native:point.y,riverX:w.land.river(z),water:riverSurfaceAt(w.land,x,z)}))
 }finally{w.dispose()}
})
