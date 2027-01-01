import {test} from 'node:test'
import assert from 'node:assert/strict'
import {summarize,verifyStudy,tasks} from '../tools/studio/c02-receipts.mjs'
const receipt=()=>({errors:[],tasks:tasks.map(id=>({id,status:'completed',strict:!['N03','N04','N08'].includes(id),setup:[],elapsedMs:1,screenshot:'proof.png',evidence:id==='N08'?{automatic:true,beforeSeed:1,afterSeed:2}:{ok:true},actions:id==='N08'?[]:[{kind:'click',clicks:1,events:[{trusted:true}]}]}))})
test('counts completed only and automatic suggestion is non-strict',()=>{
 const r=receipt();assert.equal(summarize(r).complete,true);assert.deepEqual(summarize(r).observed,{tasks:8,actions:7,clicks:7});assert.equal(summarize(r).strict.tasks,5)
 r.tasks[7].status='failed';assert.deepEqual(summarize(r).missing,['N07']);assert.equal(summarize(r).complete,false)
})
test('rejects forged, duplicate, or unproven automatic receipts',()=>{
 const r=receipt();r.tasks[0].actions[0].events[0].trusted=false;assert.throws(()=>summarize(r))
 const a=receipt();a.tasks[3].evidence.afterSeed=1;assert.throws(()=>summarize(a))
 const b=receipt();b.tasks[3].strict=true;assert.throws(()=>summarize(b))
 const c=receipt();c.tasks[1].id='N01';assert.throws(()=>summarize(c))
})
function studyFixture(){
 const policy={generation:8},review={id:'r',authorized:true,vote:'A',reason:'Retomada pouco natural',from:438,to:850,scenario:{seed:1,split:'train'},examples:[{}]}
 const round={version:2,options:[{}, {}, {}],preference:{ids:['r'],labels:1},parity:{error:0},comparisons:[{error:0}],results:[[{}],[{}],[{}]],policy,run:'round-x'}
 return [{reviews:[review],rounds:[round],validations:[{b:policy,rows:[2,3,4,5].map(seed=>({c:{seed,split:'validation'},metrics:[{},{}]}))}],lineage:[]},policy,{result:{run:'round-x',policy,preference:{ids:['r']}}},['/motor/start','/motor/finish'].map(path=>({path,method:'POST',status:200})),1]
}
test('validates synthetic round linkage, held-out separation, and native trainer requests',()=>{
 let args=studyFixture();assert.equal(verifyStudy(...args).holdouts,8)
 args=studyFixture();args[0].reviews[0].authorized=false;assert.throws(()=>verifyStudy(...args))
 args=studyFixture();args[0].validations[0].rows[0].c.split='train';assert.throws(()=>verifyStudy(...args))
 args=studyFixture();args[3][1].status=500;assert.throws(()=>verifyStudy(...args))
 args=studyFixture();args[1]={generation:9};assert.throws(()=>verifyStudy(...args))
})
