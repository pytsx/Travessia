import test from 'node:test'
import assert from 'node:assert/strict'
import {validate,blank} from '../studio/world.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {campaignData,campaignVisit,checkCampaign} from '../studio/campaign.js'
import {history} from '../studio/history.js'
const edit=(doc,type,chapter='Bosque')=>authorChapter(doc,{type,title:'Viagem',id:'demo-123456',chapter,
 mission:{title:'Chegar',when:'reach',x:0,z:1,radius:1,reward:'Luz',actor:0}})
test('capítulos compartilham histórico, progressão exige apoio e restaura em uma nova visita',()=>{
 const h=history(blank(),{load:validate,validate})
 for(const op of ['start','mission','append','mission'])h.edit(d=>edit(d,op,op==='append'?'Rio':'Bosque'))
 const data=campaignData(h.document)
 checkCampaign(data)
 const [a,b]=data.collection.order
 h.undo();assert.throws(()=>checkCampaign(campaignData(h.document)))
 h.redo()
 h.edit(d=>authorChapter(d,{type:'open',scene:a}))
 const saves=new Map(),storage={getItem:k=>saves.get(k),setItem:(k,v)=>saves.set(k,v),removeItem:k=>saves.delete(k)}
 const original=JSON.stringify(h.document)
 const c=campaignData(h.document)
 const v=campaignVisit(c,{storage})
 assert.equal(v.step({x:0,z:1,grounded:false}),undefined)
 assert.equal(v.step({x:0,z:1,grounded:true}),b)
 v.enter(b)
 const next=campaignVisit(c,{storage,restore:true})
 assert.equal(next.id,b);assert.deepEqual(next.items,['Luz'])
 next.step({x:0,z:1,grounded:true})
 assert.ok(next.done);assert.equal(saves.size,0)
 assert.equal(JSON.stringify(h.document),original)
 assert.throws(()=>h.edit(d=>d.campaign.collection.transitions[0].to.scene='missing'))
 assert.equal(JSON.stringify(h.document),original)
})
