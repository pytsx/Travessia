import test from 'node:test'
import assert from 'node:assert/strict'
import {fresh,key,save,remember,saveSettings} from '../src/memoria.js'
import {storageScope} from '../campaign.js'
test('Divina legacy exact slot/profile/settings keys, no migration on read, no loss on corrupt input',()=>{
  const entries=new Map(),s={getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,String(v)),removeItem:k=>entries.delete(k)}
  const prior=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{value:s,configurable:true})
  try{
    const a={...fresh('Lívia'),levels:{fire:{rank:1,spent:4}},kills:7}
    const legacy=JSON.stringify(a),slot=key(a.name,a.free)
    s.setItem(slot,legacy);s.setItem('comedia.names','["Lívia"]')
    const before=[...entries]
    assert.deepEqual(remember(slot),a);assert.deepEqual([...entries],before)
    assert.equal(save(a),true);assert.equal(s.getItem(slot),legacy)
    const b=fresh('Outra pessoa',true)
    assert.equal(save(b),true);assert.equal(s.getItem(key(b.name,b.free)),JSON.stringify(b))
    assert.deepEqual(remember('comedia.names'),['Outra pessoa','Lívia'])
    assert.ok(saveSettings({third:false,postprocessing:true}));assert.equal(s.getItem('comedia.settings'),'{"third":false,"postprocessing":true}')
    assert.equal(save({...a,kills:8}),true);assert.equal(remember(slot).kills,8)
    s.setItem(slot,'corrupt-data');assert.equal(remember(slot),null)
    assert.equal(save({...a,kills:9}),false);assert.equal(s.getItem(slot),'corrupt-data')
    s.setItem('comedia.settings','unreadable');assert.equal(saveSettings({third:true}),false)
    assert.equal(s.getItem('comedia.settings'),'unreadable')
    assert.notEqual(storageScope({chapters:[null]}),storageScope({chapters:[{version:1}]}))
    assert.equal(storageScope({chapters:[null]}),storageScope({chapters:[null]}))
  }finally{if(prior)Object.defineProperty(globalThis,'localStorage',prior);else delete globalThis.localStorage}
})
