import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate,makeWorld,studioSpec,movementProfile} from '../studio/world.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {landscape} from '../studio/authoring/landscape.js'
import {campaignData,campaignWorld,campaignVisit,checkCampaign,sceneDoc} from '../studio/campaign.js'
import {studioTransition} from '../studio/scene-transition.js'
import {createStudioNavigationProbe} from '../studio/navigation.js'
import {history} from '../studio/history.js'
import {crossingGeometryPlan,crossingCollisionMesh} from '../engine/src/river-crossing.js'
import {terrainSurfaceSteps} from '../engine/src/terrain-surface.js'
import {finishSteps} from '../engine/src/preparation.js'
import {characterController} from '../engine/src/character-controller.js'
import {spawnCharacter} from '../engine/src/game.js'
import {studioMotion} from '../studio/player-motion.js'

const edit=(d,type,extra={})=>authorChapter(d,{type,id:'course-many',title:'Caminho',chapter:'Norte',...extra})
const reach=(z,reward)=>({when:'reach',title:'Cruzar',x:0,z,radius:1.5,reward})
test('new valley template authors a second independent bridge and walks both native crossings, retaining one discrete boundary',async()=>{
 const initial=blank();landscape(initial,'river',{width:6,biome:'dark-forest',amplitude:6})
 const h=history(initial,{load:validate,validate}),change=(type,extra)=>h.edit(d=>edit(d,type,extra))
 change('start');change('mission',{mission:reach(h.document.playerSpawn.z-20,'A')})
 change('append',{chapter:'Outra margem',location:'bridge'})
 change('mission',{mission:reach(h.document.playerSpawn.z-10,'B')})
 const before=h.document
 change('append',{chapter:'Segundo vale',location:'river-valley'})
 const newValley=h.document
 assert.equal(newValley.sceneSegments,undefined);assert.equal(newValley.bridgeCourse,undefined)
 assert.ok(newValley.riverCrossing&&newValley.terrainProfile.valley)
 h.undo();assert.deepEqual(h.document,before);h.redo();assert.deepEqual(h.document,newValley)
 const center=makeWorld(newValley).field.crossing
 change('mission',{mission:reach(center+10,'C')})
 change('append',{chapter:'Outra margem do segundo vale',location:'bridge',course:{sign:1,start:center-10,end:center+10}})
 change('mission',{mission:reach(center+20,'D')})
 const final=h.document,data=campaignData(validate(JSON.parse(JSON.stringify(final))))
 checkCampaign(data);assert.deepEqual(data.document.transitions.map(l=>l.mode),['continuous','discrete','continuous'])
 const order=data.collection.order
 assert.equal(data.document.documents.filter(d=>d.world.bridgeCourse).length,4)
 assert.notEqual(sceneDoc(data.document,order[0]).world.terrainProfile.seed,sceneDoc(data.document,order[2]).world.terrainProfile.seed)
 for(const id of order){
   const focused=campaignWorld(data,id)
   assert.equal(focused.campaign.collection.documents.filter(d=>d.world?.sharedWith).length,2)
   assert.deepEqual(campaignData(validate(JSON.parse(JSON.stringify(focused)))).document,data.document)
 }
 // A third owner cannot overlap an existing pair: same transaction is rejected.
 assert.throws(()=>change('append',{chapter:'Incompatível',location:'bridge'}),/margem|ligação|ponte/i)
 assert.deepEqual(h.document,final)
 const visit=campaignVisit(campaignData(campaignWorld(data,order[0])))
 const dt=1/60
 for(const [i,id] of [[0,order[0]],[2,order[2]]]){
   const w=sceneDoc(data.document,id).world,{field}=makeWorld(w),c=w.bridgeCourse
   const nav=await createStudioNavigationProbe(w.navigation,{field,entities:w.entities,colliders:[],extent:48,clearSegment:()=>true})
   try{const {start,end}=w.navigation;assert.ok(nav.route(start,end).distance>19);assert.ok(nav.route(end,start).distance>19)}finally{nav.dispose()}
   const geo=finishSteps(terrainSurfaceSteps({field,extent:field.step*field.resolution/2,maskAt:()=>{}}))
   const crossing=crossingCollisionMesh(crossingGeometryPlan(field))
   const kcc=characterController(studioSpec,field,{extent:72,streamedTerrain:true,splitSupport:false})
   const stream=studioTransition(w,{segmentObject:()=>({}),segmentVisibility(){}})
   try{
     kcc.addTerrain('bed',geo.attributes.position.array,geo.index.array);kcc.addTerrain('river',crossing.vertices,crossing.indices)
     const body=spawnCharacter(studioSpec,w.playerSpawn),motion=studioMotion(movementProfile('explore'))
     await stream.start(body.z,body)
     let reachedDeck=false,next
     for(let tick=0;tick<1400&&!next&&!visit.done;tick++){
       motion.step(body,dt,{z:1},field,kcc,undefined,{time:tick*dt,swell:1})
       stream.update(body.z,body)
       await Promise.resolve()
       stream.update(body.z,body)
       if(stream.region==='bridge-deck'&&body.grounded&&field.bridge(body.x,body.z))reachedDeck=true
       next=visit.step(body,null,null,stream,field)
     }
     assert.ok(reachedDeck)
     assert.ok(body.grounded&&c.sign*(body.z-c.center)>17)
     assert.equal(visit.id,order[i+1])
     assert.deepEqual(visit.items,['A','B','C','D'].slice(0,i+2))
     if(i===0){assert.equal(next,order[2]);visit.enter(next)}
     else assert.ok(visit.done)
   }finally{stream.dispose();kcc.dispose();geo.dispose()}
 }
 assert.deepEqual(h.document,final)
})
