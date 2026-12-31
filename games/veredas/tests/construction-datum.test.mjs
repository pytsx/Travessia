import test from 'node:test'
import assert from 'node:assert/strict'
import {createFloorPlan,readFloorPlan,compileFloorPlan} from '@travessia/engine/floor-plan'
import {constructionDatum,constructionLevelY} from '../src/construction-datum.js'
const floor=(x,z,deck,level=0)=>({kind:'floor',x,z,deck,base:deck-.1,level,turn:0})
const wall=(x,z)=>({kind:'wall',x,z,level:0,turn:0})
test('from upstairs, work planes match both real floor decks rather than avatar altitude',()=>{
 const doc=readFloorPlan({...createFloorPlan({grid:1.5,storey:2.4}),parts:[floor(-1,0,3.6),wall(-1,0),floor(-1,0,6,1)]})
 const p={x:-.75,z:.75,y:6.002}
 const reference=constructionDatum(doc,p,p.y+.13)
 assert.deepEqual(reference,{x:-1,z:0,deck:3.6})
 const pieces=compileFloorPlan(doc).filter(p=>p.kind==='floor')
 for(const level of [0,1,0,1])assert(Math.abs(constructionLevelY(reference,level,doc.storey)-pieces.find(p=>p.level===level).y)<1e-8)
 assert.notEqual(constructionLevelY(reference,0,doc.storey),p.y+.13)
})
test('reference uses local structures at distinct elevations and stays local during extension',()=>{
 const doc=readFloorPlan({...createFloorPlan(),parts:[floor(-2,0,3.2),wall(-2,0),floor(1,0,4.1),wall(1,0)]})
 const first=constructionDatum(doc,{x:-2.25,z:.75},10)
 assert.equal(first.deck,3.2)
 assert.equal(constructionDatum(doc,{x:-3.3,z:.75},10).deck,3.2)
 const carried=constructionDatum(doc,{x:-5,z:2},10,first)
 assert.deepEqual(carried,first)
 const other=constructionDatum(doc,{x:2.25,z:.75},10,first)
 assert.equal(other.deck,4.1)
 assert.equal(constructionLevelY(other,1,doc.storey),4.1+doc.storey)
 const empty=createFloorPlan()
 assert.deepEqual(constructionDatum(empty,{x:2.25,z:.75},3.53,other),{deck:3.53})
})
