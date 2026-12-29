import test from 'node:test'
import assert from 'node:assert/strict'
import {characterWorld} from '@travessia/engine/character-controller'
const field={step:1,resolution:16,bounds:{x:8,z:8},height:()=>0}
const plane=y=>new Float32Array([-2,y,-2,2,y,-2,2,y,2,-2,y,2])
const triangles=new Uint32Array([0,2,1,0,3,2])
const p=(x,y,z)=>({x,y,z})
test('same registered native terrain collider returns exact surface witness, stable seam tie and roof underside',()=>{
 const world=characterWorld(field,{streamedTerrain:true})
 try{
  world.addTerrain('z-seam',plane(2),triangles);world.addTerrain('a-seam',plane(2),triangles)
  const hit=world.sweepTerrainContact(p(0,4,0),p(0,1,0),.09)
  assert.equal(hit.body.id,'a-seam')
  assert.ok(Math.abs(hit.y-2.09)<.003);assert.ok(Math.abs(hit.contactPoint.y-2)<.001);assert.ok(Math.abs(hit.fraction-.6366667)<.002)
  const below=world.sweepTerrainContact(p(0,1,0),p(0,4,0),.09)
  assert.ok(Math.abs(below.y-1.91)<.003);assert.ok(Math.abs(below.contactPoint.y-2)<.001)
  assert.equal(world.sweepTerrainContact(p(-3,2.2,0),p(3,2.2,0),.09),null,'passing just over actual roof is not contact')
  world.removeTerrain('a-seam');world.removeTerrain('z-seam')
  assert.equal(world.sweepTerrainContact(p(0,4,0),p(0,1,0),.09),null)
  world.addTerrain('new',plane(3),triangles)
  const updated=world.sweepTerrainContact(p(0,4,0),p(0,1,0),.09)
  assert.equal(updated.body.id,'new');assert.ok(Math.abs(updated.contactPoint.y-3)<.001)
  assert.equal(world.terrainCount,1)
 }finally{world.dispose()}
})
