import test from 'node:test'
import assert from 'node:assert/strict'
import {beginToolSweep,sweptToolContacts,cylinderToolQuery} from '@travessia/engine/tool-sweep'
import {characterWorld} from '@travessia/engine/character-controller'
import {blank,makeWorld,simulate} from '../studio/world.js'
const point=(x,y,z)=>({x,y,z})
const tool=(x,z,y=.6,height=.7)=>({base:point(x,y,z),tip:point(x,y+height,z)})
const near=(a,b,e=1e-5)=>assert(Math.abs(a-b)<e,JSON.stringify({a,b}))
test('marker clips native query to active interval, deduplicates target and stops at earliest obstruction',()=>{
  let calls=0
  const native=(a,b)=>{calls++;return a.x<1.4&&b.x>=1.4?{id:1,fraction:(1.4-a.x)/(b.x-a.x),blocking:false}:null}
  const sweep=beginToolSweep({window:[.25,.75],radius:.05},3,tool(0,0))
  assert.equal(sweep.advance(3.1,tool(.4,0),native).contacts.length,0)
  assert.equal(calls,0)
  const first=sweep.advance(3.5,tool(2,0),native)
  assert.equal(first.contacts.length,1);near(first.contacts[0].at,3.35)
  assert.equal(first.contacts[0].pointKind,'sweep-center');assert(Object.isFrozen(first.contacts[0].point))
  const repeat=sweep.advance(3.65,tool(1,0),(a,b)=>({id:1,fraction:.5,blocking:false}))
  assert.deepEqual(repeat.contacts,[])
  const blocked=sweep.advance(3.7,tool(2,0),(a,b)=>a.y<.8?{id:'wall',fraction:.25,blocking:true}:{id:2,fraction:.5,blocking:false})
  assert.equal(blocked.active,false);assert.deepEqual(blocked.contacts,[]);assert.equal(blocked.obstruction.id,'wall')
  assert.equal(sweep.advance(3.8,tool(3,0),()=>{throw Error('closed')}).active,false)
  const cancel=beginToolSweep({window:[.1,.2]},0,tool(0,0));cancel.cancel()
  assert.equal(cancel.advance(.2,tool(1,0),()=>{throw Error('canceled')}).active,false)
  assert.throws(()=>sweptToolContacts(tool(0,0,0,8),tool(1,0,0,8),()=>null,{radius:.01}),/budget/)
})
test('pure Rapier hurtbox shape cast respects 3D height and actual thick native scenery occlusion',()=>{
  const native=characterWorld({height:()=>0},{extent:8,resolution:16,bounds:{x:8,z:8}})
  try{
    const targets=[{id:'tall',x:0,z:-2,min:0,max:2,r:.3},{id:'low',x:0,z:-2,min:0,max:.4,r:.3},
      {id:'far',x:0,z:-4,min:0,max:2,r:.3}]
    const a=tool(0,0,1,.4),b=tool(0,-3,1,.4),radius=.05
    const visible=cylinderToolQuery(targets,(...args)=>native.toolOcclusion(...args))
    const before=sweptToolContacts(a,b,visible,{radius})
    assert.deepEqual(before.contacts.map(h=>h.id),['tall'])
    assert.equal(before.obstruction,null)
    native.sync([{id:'box',x:0,z:-1,halfX:.65,halfZ:.12,yaw:.4,bottom:0,top:2}])
    const blocked=sweptToolContacts(a,b,visible,{radius})
    assert.deepEqual(blocked.contacts,[]);assert.equal(blocked.obstruction.id,'box')
    assert(blocked.obstruction.fraction<before.contacts[0].fraction)
    const raised=sweptToolContacts(tool(0,0,2.2,.1),tool(0,-3,2.2,.1),visible,{radius})
    assert.equal(raised.obstruction,null)
    native.sync([])
    const ground=sweptToolContacts(tool(0,0,.01,.2),tool(0,-3,.01,.2),visible,{radius})
    assert(ground.obstruction,'native heightfield blocks actual thick tool at ground')
  }finally{native.dispose()}
})
test('actual Studio rigid query selects rotated box/ball with wall precedence; no physics or authored mutations',()=>{
  const entity=(id,kind,x,z,extra={})=>({id,kind,x,z,y:0,scale:1,yaw:0,solid:true,...extra})
  for(const wall of [false,true]){
   const doc={...blank(),entities:[entity(1,'ball',0,-2),entity(3,'block',0,-1,{yaw:25,solid:false}),
     ...(wall?[entity(2,'block',0,-1,{yaw:25})]:[])]}
   const sim=simulate(doc,makeWorld(doc)),authored=structuredClone(doc)
   try{
     const a=tool(0,0,.2,.55),b=tool(0,-3,.2,.55)
     assert.throws(()=>sim.inspectToolSweep(a,b,{targetIds:[1]}),/passo real/)
     sim.step(1/60)
     const poses=sim.positions(),stats=sim.stats
     const result=sim.inspectToolSweep(a,b,{targetIds:[1],radius:.05})
     assert.deepEqual(result.contacts.map(c=>c.id),wall?[]:[1])
     assert.equal(result.obstruction?.id,wall?2:undefined)
     assert.deepEqual(sim.positions(),poses);assert.deepEqual(sim.stats,stats);assert.deepEqual(doc,authored)
     assert.equal(sim.impacts.length,0);assert.equal(sim.shots.length,0)
   }finally{sim.dispose()}
  }
})
