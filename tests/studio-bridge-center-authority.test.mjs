import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate,makeWorld} from '../studio/world.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {landscape} from '../studio/authoring/landscape.js'
import {campaignData,campaignWorld,sceneDoc,checkCampaign} from '../studio/campaign.js'
import {terrainProfileField} from '../studio/terrain-profile.js'
import {coursePlan} from '../studio/bridge-course.js'
import {studioTransition} from '../studio/scene-transition.js'
import {history} from '../studio/history.js'
import {crossingGeometryPlan} from '../engine/src/river-crossing.js'

const edit=(doc,type,extras={})=>authorChapter(doc,{type,id:'course-center-test',title:'Caminho',chapter:'Margem',...extras})
function route(seed,sign,variant=0,offset=0){
 const d=blank();d.seed=seed
 landscape(d,'river',{width:6,biome:'dark-forest',amplitude:6})
 Object.assign(d.terrainProfile.valley,{variant,crossingOffset:offset})
 const field=terrainProfileField(d.terrainProfile)
 const start=field.crossing-sign*14,end=field.crossing+sign*14
 d.playerSpawn={version:1,x:0,z:start,yaw:sign===-1?0:Math.PI}
 edit(d,'start')
 edit(d,'mission',{mission:{when:'reach',title:'Cruzar',x:0,z:end,radius:1.5,reward:'Chave'}})
 edit(d,'append',{chapter:'Outra margem',location:'bridge',course:{sign,start,end}})
 edit(d,'mission',{chapter:'Outra margem',mission:{when:'reach',title:'Chegar',x:0,z:end+sign*8,radius:1,reward:'Selo'}})
 edit(d,'open',{scene:d.bridgeCourse.from})
 return validate(d)
}
test('native bridge centre agrees with both authoring directions, physical deck and streamed segment on round-trip',async()=>{
 for(const [seed,sign,variant,offset] of [[42,-1,0,0],[8192,1,3,4]]){
  const d=route(seed,sign,variant,offset),data=campaignData(d),canonical=structuredClone(data.document)
  checkCampaign(data)
  for(const scene of [d.bridgeCourse.from,d.bridgeCourse.to]){
   const w=validate(JSON.parse(JSON.stringify(campaignWorld(data,scene)))),saved=campaignData(w)
   assert.deepEqual(saved.document,canonical)
   const {field}=makeWorld(sceneDoc(saved.document,scene).world),c=w.bridgeCourse,plan=coursePlan(w),geo=crossingGeometryPlan(field)
   assert.equal(c.center,field.crossing);assert.deepEqual(geo.span,[c.center-8,c.center+8])
   for(const station of [-8,0,8])assert.equal(field.bridge(0,c.center+sign*station),true)
   assert.deepEqual(plan.profile.zones[1],{id:'bridge-deck',start:-8,end:8})
   const stream=studioTransition(w,{segmentObject:()=>({}),segmentVisibility(){}})
   try{
    const body={x:0,z:w.playerSpawn.z,grounded:true}
    assert.equal(await stream.start(body.z,body),true)
    assert.equal(stream.region,scene)
    body.z=c.center;stream.update(body.z,body);await new Promise(r=>setImmediate(r));stream.update(body.z,body)
    assert.equal(stream.region,'bridge-deck')
   }finally{stream.dispose()}
  }
 }
})
test('misaligned duplicated centre cannot enter history, import, preview or a different active chapter',()=>{
 for(const [seed,sign] of [[42,-1],[8192,1]]){
  const d=route(seed,sign,3,4),c=d.bridgeCourse,data=campaignData(d)
  for(const scene of [c.from,c.to]){
   const w=campaignWorld(data,scene),h=history(w,{load:validate,validate}),before=structuredClone(h.document)
   for(const delta of [-2,2]){
    const bad=structuredClone(w);bad.bridgeCourse.center+=delta
    // Still within broad bounds and opposite-margin guards, but not the
    // native recipe authority; checkCampaign would reject only much later.
    assert.throws(()=>validate(JSON.parse(JSON.stringify(bad))),/ponte.*posi/i)
    assert.throws(()=>h.edit(draft=>{draft.bridgeCourse.center+=delta}),/ponte.*posi/i)
    assert.deepEqual(h.document,before);assert.equal(h.canUndo,false)
   }
  }
 }
})
