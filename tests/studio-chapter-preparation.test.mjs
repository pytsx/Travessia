import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {blank,validate} from '../studio/world.js'
import {history} from '../studio/history.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {landscape} from '../studio/authoring/landscape.js'
import {terrainProfileField} from '../studio/terrain-profile.js'
import {campaignData,campaignRewardChapters} from '../studio/campaign.js'

// Real authoring command, history and validators. Only form controls and
// preparation promise are deterministic fixtures; no Chromium claim.
const source=readFileSync(new URL('../studio/chapter-panel.js',import.meta.url),'utf8').replace(/\r\n/g,'\n')
const between=(a,b)=>{const i=source.indexOf(a);assert.ok(i>=0);const j=source.indexOf(b,i);assert.ok(j>i);return source.slice(i,j)}
const declarations=between('  let current,stamp','  get(\'start\').onclick')
const options=between('  const val=id=>','  get(\'location\').onchange=')
const handlers=between("  get('append').onclick","  get('connect').onclick")
const first=()=>{const d=blank();d.entities.push({id:1,kind:'actor',x:2,y:0,z:5,solid:true,scale:1,yaw:0,character:{role:'guide',life:80,strike:0,name:'Guia',line:'Siga o caminho.'}})
 authorChapter(d,{type:'start',title:'Campanha',chapter:'Origem',id:'proof-12345'})
 authorChapter(d,{type:'mission',title:'Campanha',chapter:'Origem',mission:{title:'Escolha',when:'talk',actor:1,x:0,z:1,radius:1,reward:'Chave',reply:{first:'Sol',second:'Lua',reward:'Folha'}}})
 return d}
function bridge(){
 const d=blank();landscape(d,'river',{width:6,biome:'dark-forest',amplitude:6})
 const center=terrainProfileField(d.terrainProfile).crossing,sign=-1,start=center+14,end=center-14
 d.playerSpawn={version:1,x:0,z:start,yaw:0}
 authorChapter(d,{type:'start',title:'Campanha',chapter:'Origem',id:'proof-bridge'})
 authorChapter(d,{type:'mission',title:'Campanha',chapter:'Origem',mission:{title:'Cruzar',when:'reach',x:0,z:end,radius:1.5,reward:'Chave'}})
 return {d,opts:{sign,ax:0,bx:0,az:start,bz:end,ahead:18,behind:16}}
}
function fixture(mode='fork',location='shore'){
 const b=mode==='bridge'?bridge():null,d=b?.d??first(),h=history(d,{load:validate,validate}),before=h.document
 const initial={'title':'Campanha','chapter':'Origem','first-scene':'Jardim escolhido','second-scene':'Rio escolhido',
   'first-location':mode==='fork'?location:'','second-location':'','next':'Margem escolhida','location':mode==='bridge'?'bridge':location,
   'error':'','bridge-error':'','fork':'','append':'',sign:-1,ax:0,bx:0,az:14,bz:-14,ahead:18,behind:16,...b?.opts}
 const fields=new Map(Object.entries(initial).map(([k,v])=>[k,{value:String(v),get valueAsNumber(){return this.value===''?NaN:Number(this.value)}}]))
 fields.set('pinned',{selectedOptions:[]})
 const get=k=>fields.get(k),reads=[],commands=[]
 const prepare=()=>new Promise((resolve,reject)=>reads.push({resolve,reject}))
 const handlersFactory=new Function('get','commit','authorChapter','prepare',declarations+'\n'+options+'\n'+handlers+
   '\n stamp=1;current={active:"a"};return {bump(){stamp++;current={active:"b"}},call:key=>get(key).onclick()}')
 const f=handlersFactory(get,(fn,keep)=>{commands.push(keep);h.edit(fn)},authorChapter,prepare)
 return {before,h,get,reads,commands,...f,titles:()=>campaignRewardChapters(campaignData(h.document)).map(c=>c.title)}
}
test('fork names and locations must still be the exact click-time intent when preparation returns',async()=>{
 const f=fixture(),started=f.call('fork');f.get('first-scene').value='Nome digitado depois';f.get('second-location').value='garden'
 f.reads[0].resolve();await started
 assert.deepEqual(f.h.document,f.before);assert.equal(f.commands.length,0);assert.equal(f.h.canUndo,false)
 assert.match(f.get('error').value,/mudou|mudaram/);assert.equal(f.get('first-scene').value,'Nome digitado depois')
 const next=f.call('fork');f.reads[1].resolve();await next
 assert.deepEqual(f.titles(),['Origem','Nome digitado depois','Rio escolhido'])
 assert.equal(f.h.canUndo,true);const saved=f.h.document;f.h.undo();assert.deepEqual(f.h.document,f.before)
 f.h.redo();assert.deepEqual(f.h.document,saved);assert.deepEqual(validate(JSON.parse(JSON.stringify(saved))),saved)
})
test('append bridge cannot consume altered crossing anchor or streaming budget during preparation',async()=>{
 const f=fixture('bridge'),started=f.call('append');f.get('ahead').value='23';f.get('bx').value='1'
 f.reads[0].resolve();await started
 assert.deepEqual(f.h.document,f.before);assert.equal(f.commands.length,0)
 assert.match(f.get('error').value,/mudou|mudaram/);assert.equal(f.get('ahead').value,'23')
 const next=f.call('append');f.reads[1].resolve();await next
 assert.equal(f.h.document.bridgeCourse.ahead,23);assert.equal(f.h.document.playerSpawn.x,1)
 const saved=f.h.document;f.h.undo();assert.deepEqual(f.h.document,f.before)
 f.h.redo();assert.deepEqual(validate(JSON.parse(JSON.stringify(saved))),saved)
})
test('changed revision or base form rejects the old operation without writing a new campaign',async()=>{
 for(const mutate of [f=>f.bump(),f=>{f.get('title').value='Novo título'}]){
  const f=fixture(),started=f.call('fork');mutate(f);f.reads[0].resolve();await started
  assert.deepEqual(f.h.document,f.before);assert.equal(f.commands.length,0);assert.match(f.get('error').value,/mudou|mudaram/)
 }
})
test('a concurrent click has no second preparation or commit, valid owner commits once',async()=>{
 const f=fixture(),started=f.call('fork'),duplicate=f.call('fork')
 assert.equal(f.reads.length,1);await duplicate
 f.reads[0].resolve();await started
 assert.deepEqual(f.titles(),['Origem','Jardim escolhido','Rio escolhido']);assert.equal(f.commands.length,1)
})
test('failed preparation and invalid data do not mutate history, unchanged cold/warm forms still work',async()=>{
 const f=fixture(),rejected=f.call('fork');f.reads[0].reject(Error('Pacote indisponível'));await rejected
 assert.deepEqual(f.h.document,f.before);assert.match(f.get('error').value,/Pacote indisponível/)
 const g=fixture('fork','');g.get('first-scene').value='';await g.call('fork');assert.deepEqual(g.h.document,g.before);assert.ok(g.get('error').value)
 g.get('first-scene').value='Jardim escolhido';await g.call('fork')
 assert.deepEqual(g.titles(),['Origem','Jardim escolhido','Rio escolhido']);assert.equal(g.reads.length,0)
})

test('normal cold/warm append preserves one undoable chapter; stale pack error is visible after form changes',async()=>{
 const f=fixture('append','shore'),pending=f.call('append');f.reads[0].resolve();await pending
 assert.deepEqual(f.titles(),['Origem','Margem escolhida']);assert.equal(f.commands.length,1)
 const saved=f.h.document;f.h.undo();assert.deepEqual(f.h.document,f.before);f.h.redo()
 assert.deepEqual(validate(JSON.parse(JSON.stringify(saved))),saved)
 const g=fixture('append','');await g.call('append');assert.equal(g.reads.length,0)
 assert.deepEqual(g.titles(),['Origem','Margem escolhida'])
 const b=fixture('bridge'),old=b.call('append');b.get('location').value=''
 b.reads[0].reject(Error('Pacote atrasado indisponível'));await old
 assert.deepEqual(b.h.document,b.before);assert.equal(b.commands.length,0)
 assert.match(b.get('error').value,/mudou|mudaram/);assert.equal(b.get('location').value,'')
})
