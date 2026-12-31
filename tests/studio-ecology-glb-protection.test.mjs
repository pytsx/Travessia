import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,makeWorld,simulate,validate} from '../studio/world.js'
import {history} from '../studio/history.js'
import {environmentDefaults} from '../studio/environment.js'
import {territory} from '@travessia/engine/living-environment'
import {loadGLB} from '../studio/glb.js'
import {document,makeGLB} from './fixtures/studio-glb.mjs'
const stroke=(kind,points=[[0,0]],radius=18)=>({kind,points,radius,strength:1,softness:.4,erase:false})
const object={id:1,kind:'glb',asset:'glb-1',x:0,y:0,z:0,scale:2,yaw:0,solid:true}
const oak={id:2,kind:'vegetation',asset:'forest_oak_spreading',x:13,z:8,y:0,scale:1.12,yaw:0,solid:true,trunk:.23}
const authored=()=>({...blank(),environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},entities:[object,oak].map(e=>({...e})),ecology:{...territory(42),strokes:[stroke('forest'),stroke('stone'),stroke('reserve',[[12,-10]],4)]}})
async function imported(){const glb=document();glb.asset.extras={travessia:{collider:{shape:'box',height:1.2,halfX:4,halfZ:2.5}}};const raw=makeGLB(glb),bytes=new Uint8Array(raw);return {bytes,assets:new Map([['glb-1',{model:await loadGLB(raw),bytes}]])}}
const inside=(p,c)=>Math.abs(p.x-c.x)<c.halfX&&Math.abs(p.z-c.z)<c.halfZ

test('admitted GLB collider owns procedural exclusion, physical dimensions unchanged and manual catalogue/reserve/undo/save stable',async()=>{
 const {assets,bytes}=await imported(),doc=authored(),original=structuredClone(doc)
 const old=makeWorld(validate(doc)),fixed=makeWorld(validate(doc,assets),null,null,{assets})
 const sim=simulate(doc,fixed,assets)
 try{
  const c=sim.colliders().find(o=>o.id===1);assert.equal(c.halfX,8);assert.equal(c.halfZ,5)
  const before=old.field.ecology.points.filter(p=>p.layer<=1&&inside(p,c)).length
  const after=fixed.field.ecology.points.filter(p=>p.layer<=1&&inside(p,c)).length
  assert.ok(before>0);assert.equal(after,0);assert.ok(old.field.height(3,0)>1);assert.equal(fixed.field.height(3,0),0)
  assert.ok(fixed.field.ecology.points.some(p=>Math.hypot(p.x,p.z)>10));assert.ok(!fixed.field.ecology.points.some(p=>Math.hypot(p.x-oak.x,p.z-oak.z)<1||Math.hypot(p.x-12,p.z+10)<2))
  assert.equal(fixed.field.height(oak.x,oak.z),0);assert.deepEqual(doc,original)
  const edits=history(doc,{load:d=>validate(d,assets),validate:d=>validate(d,assets)})
  edits.edit(d=>{d.ecology.history.push({days:15,regime:'rain'});d.environment.weather='rain'})
  const rain=edits.document,changed=makeWorld(rain,null,null,{assets});assert.equal(changed.field.ecology.day,15)
  edits.undo();assert.deepEqual(edits.document,original);edits.redo();assert.deepEqual(edits.document,rain)
  const reopened=JSON.parse(JSON.stringify(edits.document)),data=await loadGLB(bytes.buffer),registry=new Map([['glb-1',{model:data,bytes}]])
  const again=makeWorld(validate(reopened,registry),null,null,{assets:registry});assert.deepEqual(again.field.ecology.checkpoint(),changed.field.ecology.checkpoint());assert.deepEqual(again.field.ecology.points,changed.field.ecology.points)
  assert.deepEqual(reopened.entities,original.entities)
  console.log(JSON.stringify({before,after,oldHeight:old.field.height(3,0),fixedHeight:fixed.field.height(3,0),collider:[c.halfX,c.halfZ],day:changed.field.ecology.day,identity:again.field.ecology.checkpoint().identity}))
 }finally{sim.dispose()}
})
test('staged model footprint rejects an intersecting river before author history commits, ordinary objects unchanged',async()=>{
 const {assets}=await imported(),doc=authored();doc.ecology.strokes=[]
 const edits=history(doc,{load:d=>validate(d,assets),validate:d=>validate(d,assets)})
 const river=stroke('river',[[-29,-4],[0,-4],[22,-4]],1),proposal=structuredClone(doc);proposal.ecology.strokes.push(river)
 assert.ok(makeWorld(validate(proposal)).field.ecology.river.courses[0].path.some(p=>Math.abs(p.x)<8&&Math.abs(p.z)<5))
 assert.throws(()=>validate(proposal,assets),/proteção|reserva|margem/)
 assert.throws(()=>edits.edit(d=>d.ecology.strokes.push(river)),/proteção|reserva|margem/)
 assert.deepEqual(edits.document,doc);assert.equal(edits.canUndo,false)
 const ordinary=authored();ordinary.entities.shift()
 const a=makeWorld(ordinary),b=makeWorld(ordinary,null,null,{assets});assert.deepEqual(a.field.ecology.checkpoint(),b.field.ecology.checkpoint());assert.deepEqual(a.field.ecology.points,b.field.ecology.points)
})
