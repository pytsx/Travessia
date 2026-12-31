import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {prepareOutcrops,readRockHistory,rockSites} from '../src/rock-study.js'
import {sweepSolidContact} from '@travessia/engine/character-controller'

const data=type=>({...fresh('Rochas'),seeds:{0:234890},rockStudy:{chapter:0,type,weather:'clear'}})
test('expedition owns its transformed bodies, campaign and shared descriptors survive the visit',()=>{
 const main=new Game(data('mixed'))
 const original=JSON.stringify(main.scenery)
 const ref=new Game(data('reference'),()=>{},{prepareOutcrops})
 const b=new Game(data('mixed'),()=>{},{prepareOutcrops})
 assert.ok(!main.outcrops&&!ref.outcrops)
 assert.equal(ref.inspection,b.inspection)
 assert.deepEqual([b.p.x,b.p.z,b.p.yaw],[ref.p.x,ref.p.z,ref.p.yaw])
 assert.equal(b.field,main.field)
 assert.deepEqual([...b.outcrops.rocks.keys()],rockSites(main))
 const rocks=b.outcrops.rocks
 assert.equal(rocks.size,10)
 assert.equal(new Set([...rocks.values()].map(r=>r.formation.type)).size,2)
 try{
  b.createMotion()
  for(const [o,{solid,formation}] of rocks){
   assert.equal(b.motionSolid(o),solid)
   assert.equal(b.projectileSolid(o),solid)
   assert.equal(b.motionSolid(o).id,o)
   assert.ok(!main.motionSolid(o).mesh)
   assert.notEqual(main.projectileSolid(o).mesh.vertices,formation.vertices)
   const from={x:o.x,y:solid.top+2,z:o.z},to={...from,y:solid.bottom-2}
   const hit=sweepSolidContact(from,to,[o],.035,p=>b.projectileSolid(p))
   assert.ok(hit&&hit.body===o&&hit.y<=solid.top+.036)
  }
  assert.equal(JSON.stringify(main.scenery),original)
 }finally{b.disposeMotion()}
})

test('portable historical sites have exact coordinates and a bounded domain',()=>{
 const row={x:1,z:2,rock:.41,water:0,exposure:.2,weathering:.4,wear:.02,
  rainWear:.01,riverWear:.01,windWear:0,sediment:0,windLoadX:-.8,windLoadZ:0,moisture:0,reserve:0,moss:.4}
 const doc={version:1,age:630,seed:234890,chapter:0,sites:[row]}
 const frame=readRockHistory(doc)
 row.moss=.8
 assert.equal(frame.sampleAt(1,2).moss,.4)
 assert.equal(frame.sampleAt(1.0001,2),undefined)
 for(const sites of [[row,row],[],[{...row,moss:1.1}],[{...row,windWear:-1}],[{...row,exposure:null}]]){
  assert.throws(()=>readRockHistory({...doc,sites}))
 }
 assert.throws(()=>new Game({...data('shale'),rockStudy:{chapter:0,type:'shale',history:doc}},()=>{},{prepareOutcrops}),/Histórico/)
})
