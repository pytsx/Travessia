import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {utility,fitPreferences} from '@travessia/engine/motor-learning'
const get=f=>JSON.parse(readFileSync('dist/'+f+'.json'))
const out=process.env.REPORT??'dist/final/summary'
const write=(f,obj)=>writeFileSync(out+'/'+f+'.json',JSON.stringify(obj,null,2)+'\n')
const pct=(xs,p=.5)=>[...xs].sort((a,b)=>a-b)[Math.ceil(p*xs.length)-1]
const sum=xs=>xs.reduce((a,b)=>a+b,0)
const {browser,renderer,results}=get('final/cost')
assert.equal(results.length,36)
const cost=[]
for(const key of ['base','candidate','late','plateau'])for(const n of [1,8,32]){
  const rows=results.filter(r=>r.key===key&&r.count===n)
  assert.ok(rows.length===3&&rows.every(r=>r.active===Math.min(n,8)&&r.release))
  const cpu=rows.filter(r=>r.pass<2),ticks=sum(cpu.map(r=>r.duration))
  const raw=cpu.flatMap(r=>r.times)
  const renders=rows.find(r=>r.pass===2).readbacks
  const meter=k=>sum(cpu.map(r=>r.meter[k]))
  const data={key,n,active:cpu[0].active,idle:cpu[0].idle,ticks,
    threadMs:sum(cpu.map(r=>r.threadMs))/ticks,p50:pct(raw),p95:pct(raw,.95),
    heapMiB:pct(cpu.map(r=>r.liveHeap))/1048576,
    axes:meter('axes'),activeTicks:meter('active'),inferenceMs:meter('network')/ticks,
    observationAndDispatchMs:(meter('prepare')+meter('apply')-meter('network'))/ticks,
    submitted:pct(renders.map(r=>r.submit)),readback:pct(renders.map(r=>r.fence)),samples:renders.length}
  cost.push(data)
  console.log(key,n,...[data.threadMs,data.p50,data.p95,data.heapMiB,data.observationAndDispatchMs,data.inferenceMs,data.submitted,data.readback].map(q=>q.toFixed(3)))
}
write('cost',{browser,renderer,cost})
const study=get('studio-film/study'),confirmation=get('final/study-eval')
const qualified=study.rounds.map(r=>{
  const scores=r.results.map(batch=>utility(batch[0],fitPreferences([]),r.objective))
  assert.ok(r.preference.ids.includes(study.reviews[0].id))
  return {seed:r.seed,change:r.change,without:scores,with:r.scores,best:r.best,withoutBest:scores.indexOf(Math.max(...scores))}
})
assert.deepEqual(confirmation.policies[2],study.policies[study.selected])
const followup=confirmation.policies.map((p,k)=>{
  const rows=confirmation.results.filter((r,i)=>i%3===k)
  assert.ok(rows.every((r,i)=>r.seed===309000+i&&r.split==='blind'))
  return {generation:p?.generation??null,n:rows.length,active:rows.filter(r=>r.active).length,
    passed:rows.filter(r=>r.pass).map(r=>r.seed),strict:rows.filter(r=>r.strict).map(r=>r.seed)}
})
function visit(folder,name){
  const {summary:s,rows}=JSON.parse(gunzipSync(readFileSync('dist/final/'+folder+'/'+name+'.json.gz')))
  assert.equal(rows.length,1020)
  assert.ok(rows.every(r=>r.kcc<=1&&(!r.joints||r.owner==='rapier'&&!r.kcc)))
  const opened=get('final/'+folder+'/'+name+'-reopened')
  assert.ok(opened.actors.length&&opened.actors.every(r=>r.owner==='kcc'&&!r.impacts&&!r.returns&&!r.joints))
  const full=Math.max(...rows.map(r=>(r.penetration??0)*1000))
  return {name,mm:s.mm,full,back:s.back,patrol:s.patrol,active:s.motorTicks??0,accepted:s.accepted}
}
const prospective={}
for(const key of ['base','candidate','late','plateau']){
  prospective[key]=['diagonal','margem','outra-rota'].map(n=>visit('visits/'+key,n))
}
const game=['frente','lateral','degrau','segundo','duplo-lateral','borda'].map(n=>visit('demo-game',n))
const matrix=['reference','validation','replication'].flatMap(k=>get('final/demo/'+k+'-P'))
assert.equal(matrix.length,104)
const demo={controlled:matrix.filter(x=>x.controlled!=null).length,
  clean:matrix.filter(x=>x.controlled!=null&&x.risePenMm<=4).length,
  full:matrix.filter(x=>x.controlled!=null&&x.maxPen<=4).length,game}
console.log('demo',demo.controlled,demo.clean,demo.full,game.filter(r=>r.accepted).length,game[1])
write('followup',{source:'automated test only',qualified,followup,demo,prospective})
const scene=get('final/sample')
assert.deepEqual(scene.result.map(r=>r.count),[1,8,32])
write('scene',{browser:scene.browser,scene:scene.result.map(r=>{
  const {raw,calls,wallSamples,wait,...view}=r
  assert.ok(r.generation===8&&r.maxWorlds===1&&r.released&&r.peak<=8&&raw.length===540&&r.frames.length===6)
  const frame=pct(r.frames.map(f=>f.total))
  return {...view,medianSampleMs:frame,sampleEquivalentFps:1000/frame}
})})
