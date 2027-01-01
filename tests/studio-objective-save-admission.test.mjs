import test from 'node:test'
import assert from 'node:assert/strict'
import {checkpointJSON,checkpointChecksum} from '@travessia/engine'
import {blank,validate} from '../studio/world.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {campaignData,campaignWorld,campaignVisit,sceneDoc} from '../studio/campaign.js'
import {publishedGameHtml} from '../studio/published-game-shell.js'
import {runStore} from '../studio/run-save.js'

function fixture(){
 const doc=blank(),mission={when:'reach',title:'Saída',x:0,z:-3,radius:1,reward:'Luz'}
 const edit=(type,extra={})=>authorChapter(doc,{type,id:'objective-admission',title:'Jornada',chapter:'Margem inicial',mission,...extra})
 edit('start');edit('mission')
 const author=campaignData(validate(doc)),world=campaignWorld(author,author.document.entry)
 // The actual offline packaging owns this JSON slot. No renderer is needed
 // to exercise the same campaign codec and checkpoint used by the player.
 const html=publishedGameHtml({document:JSON.stringify({...world,models:{}}),style:'canvas{}',runtime:'void 0',licenses:''})
 const data=campaignData(validate(JSON.parse(html.split('id="travessia-world">')[1].split('</script>')[0])))
 const cells=new Map(),storage={getItem:k=>cells.get(k)??null,setItem:(k,v)=>cells.set(k,String(v)),removeItem:k=>cells.delete(k)}
 const open=(restore=false)=>campaignVisit(data,{storage,restore})
 const store=()=>runStore(data,storage,id=>sceneDoc(data.document,id).world)
 const runtime={time:2,player:{x:1,z:4,y:0,yaw:0,pitch:0},objects:{},observers:{},patrol:{}}
 const owner=open()
 assert.equal(owner.save(runtime),true);assert.equal(store().entry.status,'ok')
 return {data,author,cells,storage,open,store,runtime,owner}
}
const faults=[
 ['current',o=>{o.current='fantasma'}],
 ['initial',o=>{o.initial='fantasma'}],
 ['version',o=>{o.version=2}],
 ['game',o=>{o.game='outra-campanha'}],
 ['prefix',o=>{o.completed=['event']}],
 ['shape',o=>{o.completed=null}],
]
test('missão simples sem etapas: checkpoint incompatível não substitui predecessor válido',()=>{
 const f=fixture(),raw=[...f.cells],previous=f.store().entry
 assert.equal(previous.value.objective.current,'exit')
 for(const [label,mutate] of faults){
  const port=f.store(),bad=structuredClone(previous.value)
  mutate(bad.objective)
  assert.equal(port.write(bad),'invalid',label)
  assert.deepEqual([...f.cells],raw,label)
  assert.equal(f.store().entry.serial,1,label)
 }
 const reopened=f.open(true)
 assert.equal(reopened.stage,'exit');assert.deepEqual(reopened.resume,f.runtime)
 assert.equal(reopened.save({...f.runtime,time:3}),true)
 assert.equal(f.store().entry.serial,2)
})
test('missão simples: envelope semanticamente inválido mas com checksum correto não bloqueia abertura nem é apagado',()=>{
 for(const [label,mutate] of faults){
  const f=fixture(),[key,raw]=[...f.cells][0],envelope=JSON.parse(raw)
  mutate(envelope.payload.objective)
  delete envelope.checksum
  const bad=checkpointJSON({...envelope,checksum:checkpointChecksum(checkpointJSON(envelope))})
  f.cells.set(key,bad)
  assert.equal(f.store().entry.status,'corrupt',label)
  const visit=f.open(true)
  assert.equal(visit.resume,undefined,label);assert.equal(visit.stage,'exit',label)
  assert.match(visit.message,/progresso preservado/,label)
  assert.equal(visit.save(f.runtime),false,label)
  visit.step({x:0,z:-3,yaw:0,grounded:true})
  assert.equal(visit.done,true,label);assert.equal(f.cells.get(key),bad,label)
 }
})
test('checkpoint de chegada sem runtime e prévia autoral continuam separados',()=>{
 const f=fixture(),previous=f.store().entry
 const arrival={...previous.value,runtime:null}
 const port=f.store()
 const invalid=structuredClone(arrival);invalid.objective.current='fantasma'
 assert.equal(port.write(invalid),'invalid')
 assert.equal(port.write(arrival),'ok')
 const reopened=f.open(true);assert.equal(reopened.stage,'exit');assert.equal(reopened.resume,null)
 const raw=[...f.cells]
 const rehearsal=campaignVisit(f.author,{preview:{scene:f.author.active,items:[]}})
 assert.equal(rehearsal.stage,'exit');assert.equal(rehearsal.resume,undefined)
 assert.deepEqual([...f.cells],raw)
})
