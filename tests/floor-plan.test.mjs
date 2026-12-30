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

function wallRunDocument(grid,axis,origin=-2){
 const parts=[]
 for(let i=0;i<3;i++){
  const x=axis?origin:origin+i,z=axis?origin+i:origin
  parts.push({kind:'floor',x,z,level:0,turn:0,deck:2,base:1.9},
   {kind:'wall',x,z,level:0,turn:axis})
 }
 return readFloorPlan({...createFloorPlan({grid}),parts})
}
const wallBounds=c=>[c.x-c.halfX,c.x+c.halfX,c.z-c.halfZ,c.z+c.halfZ]
const approx=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} vs ${b}`)
test('both wall directions occupy each full grid interval without seam gaps',()=>{
 for(const grid of [1.5,2.25,4])for(const q of [0,1]){
  const doc=wallRunDocument(grid,q),wall=compileFloorPlan(doc).filter(p=>p.kind==='wall')
  for(let i=0;i<wall.length;i++){
   const bounds=wallBounds(wall[i].colliders[0]),axis=q?2:0
   approx(bounds[axis],(-2+i)*grid);approx(bounds[axis+1],(-1+i)*grid)
   if(i)approx(wallBounds(wall[i-1].colliders[0])[axis+1],bounds[axis])
  }
 }
})
// All nonempty intersections: 4 corners, 4 tees and a cross, near a
// negative origin, same wall thickness on either axis.
test('wall intersections fill their entire joint square without overlapping colliders or visual geometry',async()=>{
 const {Box3}=await import('three')
 for(const bits of [5,6,9,10,7,11,13,14,15]){
  const x=-1,z=-2,g=1.5
  const floors=[]
  for(const dx of [-1,0])for(const dz of [-1,0])floors.push({kind:'floor',x:x+dx,z:z+dz,level:0,turn:0,deck:2,base:1.9})
  const edges=[[x-1,z,0],[x,z,0],[x,z-1,1],[x,z,1]].filter((p,i)=>bits&(1<<i)).map(([x,z,turn])=>({kind:'wall',x,z,turn,level:0}))
  const doc=readFloorPlan({...createFloorPlan({grid:g}),parts:[...floors,...edges]})
  const compiled=compileFloorPlan(doc).filter(p=>p.kind==='wall'),boxes=compiled.map(p=>wallBounds(p.colliders[0]))
  for(const [i,a] of boxes.entries())for(const b of boxes.slice(i+1)){
   assert.ok(Math.min(a[1],b[1])-Math.max(a[0],b[0])<1e-8||Math.min(a[3],b[3])-Math.max(a[2],b[2])<1e-8,`overlapping joint ${bits}`)
  }
  for(const dx of [-.04,-.02,.02,.04])for(const dz of [-.04,-.02,.02,.04])assert.equal(boxes.filter(b=>x*g+dx>b[0]&&x*g+dx<b[1]&&z*g+dz>b[2]&&z*g+dz<b[3]).length,1,`joint hole ${bits}`)
  for(const [i,p] of compiled.entries()){
   const b=p.instantiate()
   b.root.updateMatrixWorld(true)
   const actual=new Box3().setFromObject(b.root)
   const expected=boxes[i]
   for(const [a,e] of [[actual.min.x,expected[0]],[actual.max.x,expected[1]],[actual.min.z,expected[2]],[actual.max.z,expected[3]]])assert.ok(Math.abs(a-e)<1e-6)
   b.dispose()
  }
  const reopened=compileFloorPlan(readFloorPlan(JSON.parse(JSON.stringify(doc)))).filter(p=>p.kind==='wall')
  assert.deepEqual(reopened.map(p=>p.colliders),compiled.map(p=>p.colliders))
 }
})
test('changing a junction updates existing geometry without charging additional authored pieces',()=>{
 const base=floorSession(wallRunDocument(1.5,1,0))
 const input={kind:'wall',from:{x:.2,z:0},turn:0}
 const result=editFloorPlan(base,input,{height:()=>2})
 assert.equal(result.added.length,1);assert.equal(result.removed.length,0)
 assert.ok(result.updated.length>=1)
 const back=editFloorPlan(result.session,{kind:'undo'}, {height:()=>2})
 assert.deepEqual(back.session.doc,base.doc)
 assert.equal(back.added.length,0);assert.equal(back.removed.length,1)
 assert.ok(back.updated.length>=1)
 const restored=compileFloorPlan(back.session.doc).filter(p=>p.kind==='wall')
 assert.deepEqual(restored.map(p=>p.colliders),compileFloorPlan(base.doc).filter(p=>p.kind==='wall').map(p=>p.colliders))
})
