import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {chart} from '../src/carta.js'
import {prepareCharacters,characterWorld} from '../../../engine/src/character-controller.js'
import {contactStimulus} from '../../../engine/src/physical-stimuli.js'

test('actual mutable Selva visit chart invalidates on committed terrain revision only; rollback and reopened save preserve raster',async()=>{
 await prepareCharacters()
 const game=new Game({...fresh('Selva chart terrain revision'),origin:'fire',seeds:{0:42,1:43}},undefined,{heightfieldImpact:true,heightfieldMutationAllowed:true})
 const visit=game.prepareHeightfieldVisit(game.field),field=visit.field
 // Same visit adapter used by bridge preparation; no new terrain model.
 game.field=field
 const world=characterWorld(field,{extent:field.resolution*field.step/2,resolution:288});world.sync([])
 const beforeDocument=globalThis.document
 let allocations=0,image,reopened
 globalThis.document={createElement(){return {setAttribute(){},getContext(){return new Proxy({
  createImageData(w,h){allocations++;return {data:new Uint8ClampedArray(w*h*4)}},
  putImageData(i){image=createHash('sha256').update(i.data).digest('hex')}
 },{get(o,k){return o[k]??(()=>{})}})}}}}
 const view={field,heightfieldVisit:visit,p:{x:1,z:8,yaw:0},obstacles:[],friends:[],items:[]}
 const draw=(g=view)=>{chart(g);return image}
 const x=-15,z=18,from={x,y:field.height(x,z)+2,z},to={x,y:field.height(x,z)-2,z}
 const hit=()=>world.sweepHeightfieldContact(from,to,.04,{materialAt:p=>visit.base.surfaceMaterialAt?.(p.x,p.z)??'dry-loam'})
 const nativeStage={stage:(next,result)=>world.stageHeightfieldEdit(next,result.bounds)}
 try{
  const initial=draw(),originalBed=field.bed(x,z),initialContact=hit().contactPoint,initialSnapshot=visit.receiver.snapshot()
  assert.equal(allocations,1);assert.equal(draw(),initial);assert.equal(allocations,1)
  const packet=contactStimulus({...hit(),contactId:'native:1'},{version:1,sourceId:visit.sourceId,tick:1,direction:[0,-1,0],shape:'sphere',mode:'impact',energyJ:6000,radiusM:.35,durationTicks:0})
  const plan=visit.receiver.prepare(packet);assert.equal(plan.status,'prepared')
  assert.throws(()=>plan.commit([nativeStage,{stage(){return {commit(){throw Error('other commit failed')},rollback(){}}}}]),/other commit failed/)
  assert.equal(visit.receiver.revision,0);assert.deepEqual(visit.receiver.snapshot(),initialSnapshot);assert.equal(field.bed(x,z),originalBed)
  assert.deepEqual(hit().contactPoint,initialContact);assert.equal(draw(),initial);assert.equal(allocations,1)
  const accepted=visit.receiver.prepare(packet);assert.equal(accepted.status,'prepared');accepted.commit([nativeStage])
  assert.equal(visit.receiver.revision,1);assert.equal(visit.field,field);assert.equal(visit.receiver.field,field)
  assert.ok(field.bed(x,z)<originalBed-.05);assert.ok(hit().contactPoint.y<initialContact.y-.05)
  const next=draw();assert.notEqual(next,initial);assert.equal(allocations,2)
  view.p.yaw=1;view.p.x+=.5;assert.equal(draw(),next);assert.equal(allocations,2)
  // Fresh immutable facade is an independent uncached raster oracle for the
  // same exact committed field, not an alternate renderer or terrain.
  assert.equal(draw({...view,field:{...field}}),next);assert.equal(allocations,3)
  const saved=JSON.parse(JSON.stringify(game.data))
  saved.levels[0].heightfieldImpact={epoch:1,receiver:visit.receiver.snapshot()}
  reopened=new Game(saved,undefined,{heightfieldMutationAllowed:false})
  const restored=reopened.prepareHeightfieldVisit(reopened.field)
  assert.ok(restored);assert.equal(restored.receiver.revision,1);assert.equal(restored.field.bed(x,z),field.bed(x,z))
  const restoredView={...view,field:restored.field,heightfieldVisit:restored}
  assert.deepEqual(restored.receiver.snapshot(),visit.receiver.snapshot())
  assert.equal(draw(restoredView),next);assert.equal(allocations,4)
  assert.equal(draw(restoredView),next);assert.equal(allocations,4)
  assert.equal(draw(),next);assert.equal(allocations,4)
  console.log({initial,next,revision:visit.receiver.revision,originalBed,bed:field.bed(x,z),allocations})
 }finally{globalThis.document=beforeDocument;world.dispose();game.disposeMotion();reopened?.disposeMotion()}
})
