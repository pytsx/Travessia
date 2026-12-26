import test from 'node:test'
import assert from 'node:assert/strict'
import { AbilityBook } from '@travessia/engine'
const definitions={spell:{practice:[2,3],ranks:[{cost:10,cooldown:2},{cost:8,cooldown:1},{cost:6,cooldown:.5}]}}
test('Only a tracked accepted cast can advance a skill, once, with exact original cost and rank',()=>{
  const profile={ranks:{spell:1},points:7,rewards:['old']}
  const b=new AbilityBook(definitions,profile)
  assert.equal(b.castTracked('spell',0,100,()=>false),null)
  assert.equal(b.recordPractice({id:'spell',rank:1}),null)
  const a=b.castTracked('spell',0,100,()=>true)
  assert.equal(b.castTracked('spell',1,100,()=>true),null)
  assert.equal(a.spec.cost,10); assert.equal(a.rank,1)
  assert.deepEqual(b.recordPractice(a.token),{id:'spell',rank:1,earned:1,need:2})
  assert.equal(b.recordPractice(a.token),null)
  const revived=new AbilityBook(definitions,structuredClone(profile))
  assert.equal(revived.recordPractice(a.token),null)
  const next=revived.castTracked('spell',2,100,()=>true)
  assert.deepEqual(revived.recordPractice(next.token),{id:'spell',rank:2,from:1,to:2})
  assert.equal(next.spec.cost,10)
  assert.equal(revived.current('spell').cost,8)
  assert.equal(revived.profile.points,7)
  assert.deepEqual(revived.profile.rewards,['old'])
  assert.deepEqual(revived.progress('spell'),{rank:2,earned:0,need:3})
  for(let i=0;i<3;i++){
    const cast=revived.castTracked('spell',5+i*2,100,()=>true)
    const progress=revived.recordPractice(cast.token)
    assert.equal(progress.to,i===2?3:undefined)
  }
  assert.equal(revived.rank('spell'),3)
  const capped=revived.castTracked('spell',12,100,()=>true)
  assert.equal(revived.recordPractice(capped.token),null)
  assert.equal(revived.rank('spell'),3)

})
test('Old ranks and rewards preserved without synthetic historical practice; invalid thresholds fail',()=>{
  const p={ranks:{spell:2},points:4,rewards:['legacy']}
  const book=new AbilityBook(definitions,p)
  assert.deepEqual(book.progress('spell'),{rank:2,earned:0,need:3})
  assert.equal(book.profile.points,4)
  assert.throws(()=>new AbilityBook({spell:{...definitions.spell,practice:[0,3]}},{}))
})
