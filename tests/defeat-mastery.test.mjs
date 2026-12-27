import test from 'node:test'
import assert from 'node:assert/strict'
import {AbilityBook} from '@travessia/engine'
const mastery={stepsPerRank:3,thresholds:[8,8,8,24,24,24,24,24],window:12}
const spec={ranks:[{cost:10,cooldown:1},{cost:8,cooldown:1},{cost:6,cooldown:1}],practice:[8,24],mastery}
const book=p=>new AbilityBook({one:spec,two:spec},p,{defeatMastery:true})
test('all nine permanent stages, real defeat identity, latest useful paid cast and migration',()=>{
 const p={ranks:{one:1,two:2},practice:{one:7,two:11},points:4,rewards:['legacy']},b=book(p)
 assert.deepEqual(b.progress('one'),{rank:1,sublevel:1,need:8,earned:7,defeats:0,legacyCredit:7})
 assert.equal(b.progress('two').rank,2);assert.equal(b.progress('two').legacyCredit,11)
 assert.equal(b.improve('one'),false);assert.equal(p.points,4)
 const useful=b.castTracked('one',0,100,()=>true);b.recordPractice(useful.token,0)
 const dead={};let e=b.recordDefeat(dead,1,'static-1');assert.equal(e.sublevel,2);assert.equal(e.to,undefined);assert.equal(e.advanced,true)
 assert.equal(b.recordDefeat(dead,1),null);assert.equal(b.recordDefeat({},1,'static-1'),null)
 const restored=book(structuredClone(p));assert.equal(restored.sublevel('one'),2);assert.equal(restored.recordDefeat({},1,'static-1'),null);assert.equal(restored.recordPractice(useful.token,1),null)
 assert.equal(restored.recordDefeat({},1),null,'no candidate after reload')
 const transitions=[];let now=1
 for(let i=0;i<160;i++){now+=2;const cast=restored.castTracked('one',now,100,()=>true);restored.recordPractice(cast.token,now);const progress=restored.recordDefeat({},now);if(progress?.advanced)transitions.push([progress.rank,progress.sublevel,progress.to??0])}
 assert.deepEqual(transitions,[[1,3,0],[2,1,2],[2,2,0],[2,3,0],[3,1,3],[3,2,0],[3,3,0]])
 assert.equal(restored.progress('one').need,0);assert.equal(restored.progress('two').legacyCredit,11)
 assert.equal(restored.current('one').cost,6)
})
test('latest useful attribution is exclusive, stale/missed/replayed actions do not advance',()=>{
 const b=book({ranks:{one:1,two:1}})
 const a=b.castTracked('one',0,100,()=>true);b.recordPractice(a.token,0)
 assert.equal(b.castTracked('two',1,100,()=>false),null)
 assert.equal(b.recordDefeat({},2).id,'one')
 const c=b.castTracked('two',3,100,()=>true);b.recordPractice(c.token,3)
 assert.equal(b.recordDefeat({},4).id,'two');assert.equal(b.recordDefeat({},16),null)
 b.recordPractice(a.token,16);assert.equal(b.recordDefeat({},16),null)
 assert.throws(()=>new AbilityBook({one:{...spec,mastery:{...mastery,thresholds:[1]}}},{},{defeatMastery:true}))
})
