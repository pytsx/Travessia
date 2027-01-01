import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate} from '../studio/world.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {campaignData,campaignVisit,sceneDoc} from '../studio/campaign.js'
import {runStore} from '../studio/run-save.js'

const mission={when:'reach',title:'Saída',x:0,z:-3,radius:1,reward:'Luz'}
function fixture(){
 const d=blank(),edit=(type)=>authorChapter(d,{type,id:'run-predecessor',title:'Jornada',chapter:'Primeira',mission})
 edit('start');edit('mission')
 const data=campaignData(validate(JSON.parse(JSON.stringify(d))))
 const cells=new Map(),storage={getItem:k=>cells.get(k),setItem:(k,v)=>cells.set(k,v),removeItem:k=>cells.delete(k)}
 const open=(restore=false)=>campaignVisit(data,{storage,restore})
 const entry=()=>runStore(data,storage,id=>sceneDoc(data.document,id).world).entry
 const runtime=(x,time)=>({time,player:{x,z:4,y:0,yaw:0,pitch:0},objects:{},observers:{},patrol:{}})
 const finish=visit=>{
   for(let i=0;i<4&&!visit.done;i++)visit.step({x:0,z:-3,yaw:0,grounded:true})
   assert.equal(visit.done,true)
 }
 const first=open();assert.equal(first.save(runtime(1,1)),true)
 const a=entry();assert.equal(a.serial,1)
 const stale=open(true);assert.deepEqual(stale.resume,a.value.runtime)
 finish(first);assert.equal(entry().status,'missing')
 const next=open();assert.equal(next.save(runtime(2,2)),true)
 const b=entry();assert.equal(b.serial,1);assert.notEqual(b.raw,a.raw)
 return {data,cells,storage,open,entry,runtime,finish,stale,next,a,b}
}
test('stale published visit cannot overwrite different restarted campaign with same serial',()=>{
 const f=fixture(),before=[...f.cells]
 assert.equal(f.stale.save(f.runtime(3,3)),false)
 assert.match(f.stale.message,/Outra janela já salvou/)
 assert.deepEqual([...f.cells],before)
 assert.deepEqual(f.open(true).resume,f.b.value.runtime)
 // Legitimate current visit advances its own predecessor; no false conflict.
 assert.equal(f.next.save(f.runtime(4,4)),true)
 assert.equal(f.entry().serial,2);assert.deepEqual(f.open(true).resume,f.runtime(4,4))
})
test('finishing a stale published visit cannot delete a different restarted campaign',()=>{
 const f=fixture(),before=[...f.cells]
 f.finish(f.stale)
 assert.deepEqual([...f.cells],before);assert.deepEqual(f.open(true).resume,f.b.value.runtime)
 f.finish(f.next);assert.equal(f.entry().status,'missing')
})
test('same visit receipt and valid sequential saves stay exact; missing predecessor cannot overwrite new save',()=>{
 const f=fixture(),old=f.open(true)
 assert.equal(f.next.save(f.runtime(5,5)),true)
 const before=[...f.cells]
 assert.equal(old.save(f.runtime(6,6)),false);assert.deepEqual([...f.cells],before)
 f.finish(f.next)
 const first=f.open(),second=f.open();assert.equal(first.save(f.runtime(7,7)),true)
 assert.equal(second.save(f.runtime(8,8)),false)
 assert.deepEqual(f.open(true).resume,f.runtime(7,7));f.finish(first)
 assert.equal(f.entry().status,'missing')
})
