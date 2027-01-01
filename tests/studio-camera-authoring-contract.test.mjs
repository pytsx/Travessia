import assert from 'node:assert/strict'
import test from 'node:test'
import {PerspectiveCamera} from '@travessia/engine/three'
import {spawnCharacter} from '@travessia/engine'
import {history} from '../studio/history.js'
import {blank,validate,makeWorld,simulate,studioSpec} from '../studio/world.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {campaignData,campaignWorld,campaignVisit,checkCampaign,sceneDoc,entrance} from '../studio/campaign.js'
import {resolvePlayerSpawn} from '../studio/player-spawn.js'
import {createPlayProfileAuthor} from '../studio/play-profile-panel.js'
import {defaultPlayProfile,createStudioCameraProfile,resolvePlayFeedback,resolvePlayOptics} from '../studio/play-profile.js'
import {publishedGameHtml} from '../studio/published-game-shell.js'

const mission={title:'Chegar à saída',when:'reach',x:0,z:1,radius:1,reward:'Luz'}
const chapter=(h,type,name)=>h.edit(d=>authorChapter(d,{type,chapter:name,title:'Viagem câmera',id:'camera-123456',mission}))
const ids=h=>campaignData(h.document).collection.order
const profile=(h,fov,pov)=>{const a=createPlayProfileAuthor({document:()=>h.document,edit:fn=>h.edit(fn)})
 a.update('camera','fov',fov);a.update('camera','startPOV',pov)
 a.update('camera','distance',5.8);a.update('camera','shoulder',-.7)
 a.update('input','lookSensitivity',.0031)
 return a.read()
}
function setup(){
 const h=history(blank(),{load:validate,validate})
 chapter(h,'start','Primeira');chapter(h,'mission','Primeira')
 return h
}
const open=(h,id)=>h.edit(d=>authorChapter(d,{type:'open',scene:id}))
function sample(world,{obstructed=true}={}){
 const terrain=makeWorld(world),sim=simulate(world,terrain)
 try{
  const field=terrain.field,obstacles=sim.colliders(true)
  const spawn=resolvePlayerSpawn(entrance(world),{field,obstacles,radius:studioSpec.character.radius,maxStep:studioSpec.character.maxStep})
  const body=spawnCharacter(studioSpec,spawn.position);body.pitch=-.04
  const before=JSON.stringify(body),items=body.items,eye=field.height(body.x,body.z)+body.y+1.6
  const cam=new PerspectiveCamera(60),follow=createStudioCameraProfile(cam,world.playProfile)
  const third=follow.initialThird
  for(let i=0;i<240;i++)follow.update(1/60,{body,eye,third,obstacles:obstructed?obstacles:[],height:field.height})
  assert.equal(JSON.stringify(body),before,'authored camera cannot mutate the physical actor');assert.equal(body.items,items)
  return {third,fov:Math.round(cam.fov*1000)/1000,position:cam.position.toArray(),quaternion:cam.quaternion.toArray(),
   distance:Math.hypot(cam.position.x-body.x,cam.position.y-eye,cam.position.z-body.z),obstacles:obstacles.length}
 }finally{sim.dispose()}
}

test('appending while an earlier chapter is open inherits camera from actual sequence predecessor',()=>{
 const h=setup(),firstProfile=profile(h,65,'first')
 chapter(h,'append','Segunda');chapter(h,'mission','Segunda')
 const secondProfile=profile(h,82,'third'),[first,second]=ids(h)
 assert.notDeepEqual(firstProfile,secondProfile)
 open(h,first);assert.deepEqual(h.document.playProfile,firstProfile)
 chapter(h,'append','Terceira');chapter(h,'mission','Terceira')
 const third=ids(h).at(-1),after=h.document
 assert.deepEqual(after.playProfile,secondProfile,'new chapter follows the scene it is attached to, not current editor selection')
 const data=campaignData(after)
 assert.deepEqual(sceneDoc(data.document,first).world.playProfile,firstProfile)
 assert.deepEqual(sceneDoc(data.document,second).world.playProfile,secondProfile)
 // Undo/redo and actual authored campaign codec preserve each independent camera.
 h.undo();h.undo();assert.equal(h.document.campaign.active,first)
 h.redo();h.redo();assert.deepEqual(h.document,after)
 const reopened=validate(JSON.parse(JSON.stringify(after)))
 assert.deepEqual(reopened,after)
 checkCampaign(campaignData(reopened))
 const ordered=campaignData(reopened),a=sample(campaignWorld(ordered,first)),b=sample(campaignWorld(ordered,third))
 assert.equal(a.third,false);assert(Math.abs(a.fov-65)<.02)
 assert.equal(b.third,true);assert(Math.abs(b.fov-82)<.02)
 assert(b.distance>5&&b.position[0]<a.position[0])
 const published=publishedGameHtml({document:JSON.stringify(reopened),style:'body{}',runtime:'/* packaging witness */',licenses:''})
 const embedded=JSON.parse(published.match(/<script type="application\/json" id="travessia-world">([\s\S]*?)<\/script>/)[1])
 assert.deepEqual(validate(embedded),reopened,'actual publication shell carries exact camera data; runtime build is a separate proof')
 const start=campaignWorld(ordered,first)
 const saves=new Map(),storage={getItem:k=>saves.get(k),setItem:(k,v)=>saves.set(k,v),removeItem:k=>saves.delete(k)}
 const v=campaignVisit(campaignData(start),{storage})
 const endpoint={x:0,z:1,grounded:true}
 assert.equal(v.step(endpoint),second);v.enter(second)
 assert.deepEqual(v.world.playProfile,secondProfile)
 assert.equal(v.step(endpoint),third);v.enter(third)
 const resumed=campaignVisit(campaignData(start),{storage,restore:true})
 assert.equal(resumed.id,third);assert.deepEqual(resumed.world.playProfile,secondProfile)
 console.log('Camera authoring receipt',JSON.stringify({a,b,active:third,resumed:resumed.id}))
})

test('legacy camera inherits from predecessor without silently materializing a profile from an inactive chapter',()=>{
 const h=setup(),first=ids(h)[0]
 profile(h,70,'third')
 chapter(h,'append','Segunda');chapter(h,'mission','Segunda')
 const a=createPlayProfileAuthor({document:()=>h.document,edit:fn=>h.edit(fn)})
 assert.equal(a.reset(),true);assert.equal(h.document.playProfile,undefined)
 open(h,first);assert(h.document.playProfile)
 chapter(h,'append','Terceira')
 assert.equal(h.document.playProfile,undefined)
 assert.equal(validate(JSON.parse(JSON.stringify(h.document))).playProfile,undefined)
 assert(Math.abs(sample(h.document).fov-defaultPlayProfile.camera.fov)<.02)
})

test('authoring rejects invalid/playing changes; real camera uses authored obstruction and hardware without document mutation',()=>{
 const h=history(blank(),{load:validate,validate})
 let editable=true
 const a=createPlayProfileAuthor({document:()=>h.document,edit:fn=>h.edit(fn),canEdit:()=>editable})
 const before=h.document
 assert.equal(a.update('camera','fov',60),false);assert.deepEqual(h.document,before);assert.equal(h.canUndo,false)
 a.update('camera','fov',79);a.update('camera','startPOV','third');a.update('camera','distance',7)
 a.update('camera','shoulder',0);a.update('feedback','focusDistance',4)
 h.edit(d=>d.entities.push({id:1,kind:'block',x:0,y:0,z:9.5,scale:2,solid:true,yaw:0}))
 const after=h.document
 assert.throws(()=>a.update('camera','distance',NaN))
 assert.throws(()=>a.update('feedback','focusDistance',.1))
 editable=false;assert.throws(()=>a.update('camera','startPOV','first'))
 assert.throws(()=>a.reset());assert.deepEqual(h.document,after)
 const loaded=validate(JSON.parse(JSON.stringify(after)))
 const clear=sample(loaded,{obstructed:false}),blocked=sample(loaded)
 assert(Math.abs(clear.fov-79)<.02);assert(Math.abs(blocked.fov-79)<.02);assert.equal(blocked.third,true)
 assert(blocked.obstacles>0&&blocked.distance<clear.distance,'the authored boom must use real world colliders')
 assert.deepEqual(resolvePlayFeedback(loaded.playProfile,{reducedMotion:true}),{motion:false,contact:false})
 assert.equal(resolvePlayOptics(loaded.playProfile,{hdrActive:false}).reason,'hdr')
 assert.equal(resolvePlayOptics(loaded.playProfile,{hdrActive:true,reducedMotion:true}).reason,'motion')
 assert.equal(resolvePlayOptics(loaded.playProfile,{hdrActive:true}).reason,'active')
 assert.deepEqual(loaded,after)
 console.log('Camera obstruction receipt',JSON.stringify({clear,blocked}))
})
