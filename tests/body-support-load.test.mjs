import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {supportLoad,loadedPatches} from '../engine/src/articulation/support-load.js'

const up=new Vector3(0,1,0)
const floor={isSensor:()=>false,parent:()=>null}
const manifold={
  numContacts:()=>3,contactImpulse:i=>[3,1,17][i],contactDist:i=>[0,.002,.0021][i],
  numSolverContacts:()=>2,solverContactDist:i=>i?.006:.001,
  solverContactPoint:i=>new Vector3(1+i,0,0),solverContactFriction:i=>i?.3:.7,
}
const read=(m={},other=floor,n=up)=>supportLoad({...manifold,...m},n,other,'pad',true,.8)

test('Support requires load and proximity on the same fixed manifold',()=>{
  assert.equal(read({contactImpulse:()=>0}),null)
  assert.equal(read({solverContactDist:()=>.003}),null)
  assert.equal(read({contactDist:()=>.003}),null)
  assert.equal(read({},floor,new Vector3(1,0,0)),null)
  assert.equal(read({},{...floor,isSensor:()=>true}),null)
  assert.equal(read({},{...floor,parent:()=>({isFixed:()=>false})}),null)
})
test('A load is credited once, independent of solver point order and triangle count',()=>{
  const a=read(),b=read({contactImpulse:()=>1,solverContactPoint:()=>new Vector3(4,0,0)})
  assert.equal(a.ns,4)
  assert.equal(a.friction,.7)
  const patches=loadedPatches([a,b])
  assert.equal(patches.size,1)
  const p=patches.get('pad')
  assert.equal(p.ns,6)
  assert.equal(p.point.x,2)
  assert.equal(p.normal.y,1)
  assert.equal(a.point.x,1)
})
