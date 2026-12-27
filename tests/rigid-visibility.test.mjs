import test from 'node:test'
import assert from 'node:assert/strict'
import { makeWorld, blank } from '../studio/world.js'
import { rigidWorld } from '@travessia/engine/rigid-bodies'
test('bounded native object LOS queries actual solid colliders before any tick, ignore sensor/ghost/target and never advance bodies',()=>{
 const {field}=makeWorld(blank()),w=rigidWorld(field,{extent:32})
 const body=(id,x,z,extra={})=>w.add({id,shape:'box',x,y:0,z,r:1,halfX:1,halfZ:1,height:2,solid:true,...extra})
 body(1,0,0);body(2,3,3,{sensor:true});body(3,1,3,{solid:false});body(4,4,0,{dynamic:true,mass:1})
 const a={x:-8,y:1,z:0},b={x:8,y:1,z:0}
 try {
  const before=w.pose(4)
  assert.equal(w.clearSegment(a,b),false)
  assert.equal(w.clearSegment(a,{x:2,y:1,z:0},1),true)
  assert.equal(w.clearSegment({...a,z:3},{...b,z:3}),true)
  for(let i=0;i<100;i++)assert.equal(w.clearSegment(a,b,1),false)
  assert.deepEqual(w.pose(4),before,'LOS cannot spend hidden physics tick')
  assert.equal(w.clearSegment(a,{...b,y:NaN}),false)
  assert.equal(w.clearSegment(a,a),true)
  assert.equal(w.clearSegment({x:-Number.MAX_VALUE,y:0,z:0},{x:Number.MAX_VALUE,y:0,z:0}),false)
  assert.ok(w.impulse(4,0,24))
  for(let i=0;i<60;i++)w.step()
  assert.ok(w.pose(4).z>2)
  assert.equal(w.clearSegment(a,b,1),true,'live native displacement changes sight result')
 }finally{w.dispose()}
 assert.equal(w.clearSegment(a,b),false)
})
