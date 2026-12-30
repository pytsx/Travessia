import test from 'node:test'
import assert from 'node:assert/strict'
import {createFloorPlan,compileFloorPlan,editFloorPlan,readFloorPlan,floorSession,floorOccupies} from '@travessia/engine/floor-plan'

const env={height:(x,z)=>2+.03*x+.02*z}
const edit=(s,kind,x=.75,z=.75,more={})=>editFloorPlan(s,{kind,from:{x,z},...more},env).session
test('shared grid, sampled foundations, history, supported levels, same metric plan on reload',()=>{
 const empty=floorSession(createFloorPlan({grid:2,storey:2.6,seed:100}))
 const room=edit(empty,'room',-.8,-.5,{to:{x:.7,z:.8}})
 assert.equal(room.doc.parts.length,16)
 assert.equal(floorOccupies(room.doc,{x:-1.5,z:-1}),true)
 const pads=room.doc.parts.filter(q=>q.kind==='floor')
 assert.equal(new Set(pads.map(p=>p.deck)).size,1)
 assert.equal(new Set(pads.map(p=>p.base)).size,4)
 const compiled=compileFloorPlan(room.doc)
 assert.deepEqual(compileFloorPlan(readFloorPlan(JSON.parse(JSON.stringify(room.doc)))).map(p=>p.colliders),
   compiled.map(p=>p.colliders))
 for(const piece of compiled){
  const h=piece.instantiate()
  assert.equal(h.plan.triangles,piece.triangles)
  assert.equal(h.plan.colliders.length,piece.colliders.length)
  h.dispose()
 }
 const door=compiled.find(q=>q.kind==='door')
 assert.equal(door.colliders.length,3)
 assert.throws(()=>edit(room,'room'))
 assert.throws(()=>edit(room,'floor',1,1,{level:1}))
 assert.throws(()=>edit(room,'erase',1,1,{key:'0/0/0/floor'}))
 const open=edit(room,'erase',1,1,{key:'0/0/0/roof'})
 const upper=edit(open,'floor',1,1,{level:1})
 assert.equal(upper.doc.parts.at(-1).deck,pads[0].deck+2.6)
 const undo=edit(upper,'undo')
 assert.deepEqual(undo.doc,open.doc)
 assert.deepEqual(edit(undo,'redo').doc,upper.doc)
 assert.throws(()=>readFloorPlan({...room.doc,parts:[...room.doc.parts,pads[0]]}))
})
test('segment drag, replacement, stair voids, dependency rejection, negative grid coordinates',()=>{
 const s=edit(floorSession(),'floor',-.2,.75,{to:{x:3.1,z:.75}})
 const w=edit(s,'wall',-.2,0,{to:{x:3.1,z:0}})
 assert.equal(w.doc.parts.length,8)
 const win=edit(w,'window',.3,.1)
 const stairs=edit(win,'stairs')
 assert.equal(compileFloorPlan(stairs.doc).at(-1).colliders.length,12)
 assert.throws(()=>edit(stairs,'roof'))
 assert.throws(()=>edit(stairs,'floor',.75,.75,{level:1}))
 assert.throws(()=>edit(stairs,'wall',1.5,.75,{turn:1}))
 assert.throws(()=>edit(stairs,'floor',.5,.5,{to:{x:400,z:400}}))
 assert.throws(()=>editFloorPlan(s,{kind:'floor',from:{x:18,z:0}},{height:()=>null}))
 assert.throws(()=>editFloorPlan(s,{kind:'floor',from:{x:18,z:0}},{height:x=>x*2}))
 const replacement=edit(win,'door',.3,0)
 assert.equal(replacement.doc.parts.length,win.doc.parts.length)
 assert.ok(!replacement.doc.parts.some(p=>p.kind==='window'))
})

test('follow camera sweeps once against the terrain and never moves the actor',async()=>{
 const {followCamera}=await import('@travessia/engine/graphics')
 const {PerspectiveCamera}=await import('three')
 const cam=new PerspectiveCamera(39,1,.1,40),profile={distance:10,fov:39,response:8}
 const body=Object.freeze({x:0,y:4,z:0,yaw:0})
 let calls=0
 const follow=followCamera(cam,profile)
 follow.update(.1,{body,eye:5,third:true,terrainSweep:(from,to,r)=>{
  calls++
  assert.deepEqual(from,{x:0,y:5,z:0})
  assert.equal(to.z,10)
  assert.equal(r,.23)
  return {fraction:.3}
 }})
 assert.equal(cam.position.z,3)
 assert.equal(calls,1)
})
