import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game} from '../src/jogo.js'
import * as memory from '../src/memoria.js'

// Fallback expresses the exact prior legacy host, so the A test reaches
// real gameplay and demonstrates the lost save rather than an import error.
function profile(name,free=false){
 return memory.openCampaignSlot?.(name,free)??{value:memory.remember(memory.key(name,free)),admit:data=>data}
}
function saveOwned(data){return memory.saveOwnedCampaign?.(data)??(memory.save(data)?'ok':'unavailable')}
function storage(t){
 const rows=new Map(),writes=[],previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
 let fail=null,failRemove=null,readAfterWrite=null,readFail=null
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem(k){if(k===readFail){readFail=null;throw Error('injected read failure')}return rows.get(k)??null},
  setItem(k,v){if(k===fail){fail=null;throw Error('injected quota')}writes.push(['set',k]);rows.set(k,String(v));if(k===readAfterWrite){readAfterWrite=null;readFail=k}},
  removeItem(k){if(k===failRemove){failRemove=null;throw Error('injected rollback failure')}writes.push(['remove',k]);rows.delete(k)},
 }})
 t.after(()=>{if(previous)Object.defineProperty(globalThis,'localStorage',previous);else delete globalThis.localStorage})
 return {rows,writes,failNext:k=>{fail=k},failRemoveNext:k=>{failRemove=k},failReceipt:k=>{readAfterWrite=k}}
}
const authored=(name,free=false)=>({...memory.fresh(name,free),origin:'fire',seeds:{0:234890,1:234891}})
const dataSlot=(name,free=false)=>memory.key(name,free)
async function native(t,data){
 const receipts=[]
 const game=new Game(data,(type,payload)=>{if(type==='save')receipts.push(saveOwned(payload))})
 // Standard native entry after the host's presentation intro, the same
 // boundary as the integrated CORE host fixture. No pose/progress setters.
 game.mode='play';await game.prepareMotion()
 t.after(()=>{game.disposeMotion();game.disposeForestVisit()})
 return {game,receipts,save(){game.save();return receipts.at(-1)}}
}
function swing(g){
 g.tick(1/60,{primary:true})
 for(let i=0;i<59;i++)g.tick(1/60,{})
}
test('normal Divina worlds: stale owner cannot overwrite a legitimately progressed same profile',async t=>{
 const s=storage(t),name='Proprietário causal',key=dataSlot(name)
 const a=await native(t,profile(name).admit(authored(name)))
 assert.equal(a.save(),'ok');assert.equal(memory.remember(key).blades,0)
 const bSource=profile(name),b=await native(t,bSource.admit(bSource.value))
 swing(b.game);assert.equal(b.game.data.blades,1);assert.equal(b.save(),'ok')
 const latest=s.rows.get(key),before=[...s.rows],writes=s.writes.length
 assert.equal(JSON.parse(latest).blades,1)
 a.game.tick(1/60,{z:.25})
 assert.equal(a.save(),'conflict')
 assert.deepEqual([...s.rows],before);assert.equal(s.writes.length,writes)
 assert.equal(a.save(),'conflict');assert.equal(s.writes.length,writes)
 profile(name).admit(a.game.data);assert.equal(a.save(),'conflict');assert.equal(s.writes.length,writes)
 const reopened=profile(name),c=await native(t,reopened.admit(reopened.value))
 assert.equal(c.game.data.blades,1)
 swing(b.game);assert.equal(b.game.data.blades,2);assert.equal(b.save(),'ok')
 const after=s.rows.get(key),nextWrites=s.writes.length
 assert.equal(JSON.parse(after).blades,2);assert.equal(c.save(),'conflict');assert.equal(s.rows.get(key),after);assert.equal(s.writes.length,nextWrites)
})
test('explicit fresh restart uses the observed predecessor; delayed restart cannot destroy newer progress',async t=>{
 const s=storage(t),name='Recomeço válido',key=dataSlot(name)
 const a=await native(t,profile(name).admit(authored(name)))
 swing(a.game);assert.equal(a.game.data.blades,1);assert.equal(a.save(),'ok')
 const original=s.rows.get(key)
 // Explicit restart with a legitimate different selected difficulty. An
 // exact byte-for-byte recreation is inherently indistinguishable without
 // a new durable identity; the legacy format is intentionally unchanged.
 const observed=profile(name),fresh=await native(t,observed.admit({...authored(name),difficulty:2}))
 assert.equal(fresh.save(),'ok');assert.equal(JSON.parse(s.rows.get(key)).blades,0)
 const older=profile(name),late=await native(t,older.admit(authored(name)))
 swing(fresh.game);assert.equal(fresh.save(),'ok')
 const latest=[...s.rows],writes=s.writes.length
 assert.notEqual(s.rows.get(key),original)
 assert.equal(late.save(),'conflict');assert.deepEqual([...s.rows],latest);assert.equal(s.writes.length,writes)
 assert.equal(a.save(),'conflict')
})
test('profile identity, separate atlas and normal names, exact legacy encoding and settings remain compatible',async t=>{
 const s=storage(t),name='Perfil autoral',other='Outro perfil'
 const a=profile(name),b=profile(other),free=profile(name,true)
 const campaign=a.admit(authored(name)),otherData=b.admit(authored(other)),atlas=free.admit(authored(name,true))
 assert.equal(saveOwned(campaign),'ok');assert.equal(saveOwned(otherData),'ok');assert.equal(saveOwned(atlas),'ok')
 assert.equal(s.rows.get(dataSlot(name)),JSON.stringify(campaign))
 assert.equal(s.rows.get(dataSlot(other)),JSON.stringify(otherData))
 assert.equal(s.rows.get(dataSlot(name,true)),JSON.stringify(atlas))
 assert.deepEqual(memory.remember('comedia.names'),[name,other])
 assert.equal(memory.saveSettings({third:false,postprocessing:true}),true)
 assert.equal(s.rows.get('comedia.settings'),'{"third":false,"postprocessing":true}')
 const source=profile(name,true),world=await native(t,source.admit(source.value))
 const before=s.rows.get(dataSlot(name))
 swing(world.game);assert.equal(world.save(),'ok');assert.equal(s.rows.get(dataSlot(name)),before)
 assert.equal(JSON.parse(s.rows.get(dataSlot(name,true))).blades,1)
 // Same data object is reused by the native free atlas on a new visit.
 const atlasIdentity=world.game.data;world.game.load(1);await world.game.prepareMotion()
 assert.equal(world.game.data,atlasIdentity);assert.equal(world.save(),'ok')
 assert.equal(JSON.parse(s.rows.get(dataSlot(name,true))).chapter,1)
 assert.equal(s.rows.get(dataSlot(name)),before)
 assert.throws(()=>profile(name).admit(authored(other)),/perfil|slot/i)
})
test('legacy journal quota rollback preserves prior profile and same owner can retry without changing format',t=>{
 const s=storage(t),name='Quota nova',other='Anterior'
 assert.equal(memory.save(authored(other)),true)
 const before=[...s.rows],owner=profile(name).admit(authored(name))
 s.failNext('comedia.names')
 assert.equal(saveOwned(owner),'unavailable');assert.deepEqual([...s.rows],before)
 assert.equal(saveOwned(owner),'ok');assert.equal(s.rows.get(dataSlot(name)),JSON.stringify(owner))
 assert.deepEqual(memory.remember('comedia.names'),[name,other])
 const again=profile(name).admit(authored(name)),beforeRetry=[...s.rows]
 // A legal different complete payload, not a partially authored record.
 again.difficulty=2
 s.failNext(dataSlot(name))
 assert.equal(saveOwned(again),'unavailable');assert.deepEqual([...s.rows],beforeRetry)
 assert.equal(saveOwned(again),'ok');assert.equal(s.rows.get(dataSlot(name)),JSON.stringify(again))
})
test('an actual interrupted legacy journal recovers its prior view before an old owner is denied',async t=>{
 const s=storage(t),name='Journal proprietário',key=dataSlot(name),third='Perfil interrompido'
 const a=await native(t,profile(name).admit(authored(name)));assert.equal(a.save(),'ok')
 const observed=profile(name),b=await native(t,observed.admit(observed.value))
 swing(b.game);assert.equal(b.save(),'ok')
 const before=[...s.rows],winner=s.rows.get(key),otherKey=dataSlot(third)
 const other=profile(third).admit(authored(third))
 s.failNext('comedia.names');s.failRemoveNext(otherKey)
 assert.equal(saveOwned(other),'unavailable')
 const journal=[...s.rows.keys()].find(k=>k.endsWith('/journal'))
 assert.ok(journal,'actual journal must remain after rollback interruption')
 assert.ok(s.rows.has(otherKey));assert.equal(memory.remember(otherKey),null)
 const begin=s.writes.length
 assert.equal(a.save(),'conflict')
 // Explicit recovery repairs the genuinely interrupted prior transaction.
 // The stale owner itself attempts no new campaign slot or journal write.
 assert.deepEqual([...s.rows],before);assert.equal(s.rows.get(key),winner)
 assert.deepEqual(s.writes.slice(begin),[['remove',otherKey],['set','comedia.names'],['remove',journal]])
 assert.equal(saveOwned(other),'ok');assert.equal(s.rows.get(otherKey),JSON.stringify(other))
 assert.equal(s.rows.get(key),winner)
})
test('unverified readback blocks stale retries and corrupt admission cannot replace existing bytes',t=>{
 const s=storage(t),name='Recebimento causal',key=dataSlot(name)
 const first=profile(name).admit(authored(name));assert.equal(saveOwned(first),'ok')
 first.difficulty=2;s.failReceipt(key)
 assert.equal(saveOwned(first),'unavailable')
 const actual=s.rows.get(key),count=s.writes.length
 assert.equal(JSON.parse(actual).difficulty,2)
 first.difficulty=3;assert.equal(saveOwned(first),'unavailable')
 assert.equal(s.rows.get(key),actual);assert.equal(s.writes.length,count)
 const read=profile(name),newOwner=read.admit(read.value)
 assert.equal(newOwner.difficulty,2);newOwner.difficulty=4;assert.equal(saveOwned(newOwner),'ok')
 s.rows.set(key,'corrupt')
 const rejected=profile(name).admit(authored(name)),prior=[...s.rows],writes=s.writes.length
 assert.equal(saveOwned(rejected),'corrupt');assert.deepEqual([...s.rows],prior);assert.equal(s.writes.length,writes)
})
test('production admission, explicit restart, free atlas and error presentation use the owner without changing research fences',()=>{
 const source=readFileSync(new URL('../src/main.js',import.meta.url),'utf8').replace(/\r\n/g,'\n')
 assert.match(source,/profile = openCampaignSlot\(name, free, openWorld\),\s+slot = profile\.value/)
 assert.match(source,/const start = \(data\) => \{\s+profile\.admit\(data\)/)
 assert.match(source,/button\('Recomeçar', \(\) => begin\(profile\.admit\(s\)\), true\)/)
 assert.match(source,/openCampaignSlot\(s\.name, true\)[\s\S]*?atlasMenu\(profile\.admit\(profile\.value \|\| fresh\(s\.name, true\)\), home\)/)
 assert.match(source,/motorTrainingPreview \|\| custom \|\| studioTest \|\| bridgeMode \|\| voxelMode \|\| dizimoBodyRequested \? 'ok' : saveOwnedCampaign\(data\)/)
 assert.match(source,/saveStatus === 'conflict'[\s\S]*?Outra sessão salvou este perfil/)
 assert.match(source,/saveStatus === 'ok'\s+\? 'Progresso salvo neste dispositivo\.'/)
})
