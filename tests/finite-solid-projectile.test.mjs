import test from 'node:test'
import assert from 'node:assert/strict'
import {sweepSolidContact} from '@travessia/engine/character-controller'
const cylinder={x:0,z:0,r:1,bottom:2,top:5}
const through=(y,z=0)=>[{x:-10,y,z},{x:10,y,z}]
const cast=(from,to,targets=[cylinder],r=.1)=>sweepSolidContact(from,to,targets,r,x=>x)
test('native finite sphere sweep hits real cylinder bottom/middle/top and misses beyond both caps',()=>{
  for(const y of [2,3.5,5,5.05,1.95]){
    const hit=cast(...through(y));assert.equal(hit.body,cylinder);assert.ok(hit.fraction>.43&&hit.fraction<.46)
  }
  for(const y of [1.89,5.11,50])assert.equal(cast(...through(y)),null)
  const above=cast({x:0,y:10,z:0},{x:0,y:0,z:0});assert.ok(Math.abs(above.y-5.1)<.003)
  const below=cast({x:0,y:0,z:0},{x:0,y:10,z:0});assert.ok(Math.abs(below.y-1.9)<.003)
  assert.equal(cast(...through(5.09,1.09)),null,'rounded cap rim must not be an expanded rectangular slab')
  assert.equal(cast(...through(5.11),[cylinder],0),null)
  assert.equal(cast(...through(3.5),[cylinder],0).body,cylinder)
})
test('native finite sweep honors oriented box, ball, fast nearest and deterministic identity ties',()=>{
  const box={x:0,z:0,bottom:2,top:4,halfX:1.5,halfZ:.25,yaw:Math.PI/2}
  const ball={x:3,z:0,r:.5,bottom:2.5,top:3.5,shape:'ball'}
  const hit=cast(...through(3),[ball,box]);assert.equal(hit.body,box);assert.ok(hit.x<-.3&&hit.x>-.4)
  assert.equal(cast(...through(4.2),[box,ball]),null)
  const same={...box};assert.equal(cast(...through(3),[same,box]).body,same)
  assert.equal(cast(...through(3),[box,same]).body,box)
  assert.equal(cast(...through(3),[ball]).body,ball)
})
