// Recompute the paired evidence from real runtime output. Reject partial runs.
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {gunzipSync} from 'node:zlib'
const read=p=>JSON.parse(readFileSync('dist/'+p+'.json'))
const raw=p=>JSON.parse(gunzipSync(readFileSync('dist/'+p+'.json.gz')))
const sum=(a,f)=>a.reduce((s,r)=>s+f(r),0)
const pct=(a,p)=>[...a].sort((a,b)=>a-b)[Math.ceil(a.length*p)-1]
const before=read('before'),after=read('after'),live=read('live46')
assert.equal(before.length,46)
assert.deepEqual(before,after)
assert.deepEqual(before.map(r=>[r.name,r.terrain,r.commands,r.events,r.returns]),
  live.map(r=>[r.name,r.terrain,r.commands,r.events,r.returns]))
const changed=before.filter((v,i)=>JSON.stringify(v)!==JSON.stringify(live[i])).map(r=>r.name)
assert.deepEqual(live,before)
const {episodes,game}=read('report')
const pick=(group,mode)=>episodes.filter(e=>e.group===group&&e.mode===mode)
const trials=[],runs=[]
for(const [groupA,groupB,n] of [['reference','side46',31],['series','side21',21],['extra','side12',12]]){
  const a=pick(groupA,'observe'),b=pick(groupB,'integrated')
  assert.equal(a.length,n)
  assert.equal(b.length,n)
  for(const [i,control] of a.entries()){
    const test=b[i]
    for(const key of ['name','terrain','commands'])assert.deepEqual(control[key],test[key])
    if(groupA==='reference'){
      const source=before.find(s=>s.name===control.name)
      assert.equal(source.rapier.ticks,control.n,control.name)
      assert.equal(live.find(s=>s.name===test.name).rapier.ticks,test.n,test.name)
    }
    if(groupA!=='extra')assert.ok(test.back!==null&&control.back!==null)
    for(const s of [control,test]){
      assert.equal(s.origins.impact.count,s.commands.filter(c=>c.force).length)
      assert.ok(Math.abs(s.assist-s.aggregate.auxiliary.direct.total)<1e-6)
      runs.push(s)
    }
    if(test.intervention)trials.push({matrix:groupA,name:test.name,active:test.intervention,
      back:[control.back,test.back],assist:[control.assist,test.assist],head5:[control.head5,test.head5],
      headTicks:[control.headTicks,test.headTicks],maxLeg:[control.leg,test.leg]})
  }
}
assert.equal(pick('side21','integrated').filter(s=>s.fall===null).length,2)
const metrics=r=>({n:r.length,returns:r.filter(s=>s.back!==null).length,falls:r.filter(s=>s.fall!==null).length,
  direct:sum(r,s=>s.assist),head5:sum(r,s=>s.head5??0),headTicks:sum(r,s=>s.headTicks),axisCommands:sum(r,s=>s.axisCommands)})
const total=['observe','integrated'].map(k=>metrics(runs.filter(s=>s.mode===k)))
const games=game.filter(s=>s.mode==='integrated')
assert.equal(games.length,4)
for(const g of games){
  const ref=game.find(a=>a.mode==='observe'&&a.scene===g.scene)
  for(const a of [g,ref]){
    assert.equal(a.overlaps+a.depth,0)
    assert.equal(a.adoptions,1)
    assert.equal(a.hp,54)
    assert.ok(a.physical>0&&a.back!==null&&a.resumed>a.back)
  }
}
const liveA=read('live/lateral'),liveB=read('live-study/lateral')
assert.equal(liveB.npc.adaptiveReach,true)
delete liveB.npc.adaptiveReach
assert.deepEqual(liveA,liveB)
const poses=[read('live/lateral-proof').at(-1),read('live-study/lateral-proof').at(-1)]
assert.match(poses[0][1],/RAPIER/)
assert.match(poses[1][1],/KCC/)

// A cycle here requires at least three ticks of positive vertical reaction
// on each side of a completely unloaded interval. It need not be a
// preventive step. Count only continuous observations under one lease.
function cycles(segments,id){
  const results=[]
  for(let i=3;i<segments.length-5;i++){
    const a=segments[i-1]
    if(segments[i].loads[id]||!segments.slice(i-3,i).every(s=>s.loads[id]>0))continue
    let j=i
    while(j<segments.length&&!segments[j].loads[id])j++
    if(j-i<3||j+2>=segments.length||!segments.slice(j,j+3).every(s=>s.loads[id]>0))continue
    const b=segments[j]
    if(b.t-a.t!==j-i+1)continue
    results.push({id,end:a.t,reload:b.t,phase:b.phase,ticks:j-i,
      before3:sum(segments.slice(i-3,i),s=>s.loads[id])/3,
      after3:sum(segments.slice(j,j+3),s=>s.loads[id])/3,
      mm:1000*Math.hypot(...a.positions[id].map((x,k)=>x-b.positions[id][k]))})
  }
  return results
}
const support={}
for(const group of ['transfer','transfer-pilot'])for(const name of ['light','slope','riser','edge-65','right','rearSide','oblique']){
  const {trace,segments,frames}=raw(group+'/'+name)
  const c=trace.flatMap(t=>t.contacts),p=trace.flatMap(t=>t.patches)
  const bearing=c.filter(v=>v.bears)
  const roles={}
  for(const role of ['sole','palm','elbow']){
    const ps=p.filter(a=>a.role===role)
    if(!ps.length)continue
    roles[role]={patches:ps.length,verified:ps.filter(a=>a.verified).length,sustained:ps.filter(a=>a.supporting).length,
      verticalNs:sum(ps,a=>a.ns*a.normal.y),sliding:ps.filter(a=>a.sliding).length}
  }
  const split=trace.filter(r=>r.patches.some(a=>a.role==='sole'&&r.patches.some(b=>b.role==='sole'
    &&b.id!==a.id&&Math.abs(a.center.y-b.center.y)>.08)))
  support[group+'/'+name]={back:frames.find(r=>r[3])?.[0]??null,raw:c.length,loaded:c.filter(v=>v.loaded).length,
    rejected:c.filter(v=>v.loaded&&!v.finite).length,bearing:bearing.length,aligned:bearing.filter(v=>v.skin?.aligned).length,
    split:split.length,firstSplit:split[0]?.t,roles,cycles:['foot_l','foot_r','hand_l','hand_r'].flatMap(id=>cycles(segments,id))}
}
const cost=[]
for(const path of ['physics','render','render-repeat']){
  const {browser,results}=read('actuation/'+path)
  for(const count of [1,4,8])for(const mode of ['plain','integrated']){
    const r=results.filter(s=>s.mode===mode&&s.count===count)
    assert.equal(r.length,3)
    assert.ok(r.every(s=>s.release&&s.times.length===240))
    const stat=a=>[.5,.95,.99].map(p=>pct(a,p))
    const simulation=r.flatMap(s=>s.times)
    cost.push({path,browser,count,mode,simulation:stat(simulation),perActor:stat(simulation.map(x=>x/count)),
      submitted:path.startsWith('render')?stat(r.flatMap(s=>s.submission)):null,perPass99:r.map(s=>s.submit[2])})
  }
}
const evidence={...read('brief'),total,changed,trials,support,poses,cost}
writeFileSync('dist/evidence.json',JSON.stringify(evidence,(_,v)=>typeof v==='number'?+v.toFixed(5):v,2)+'\n')
console.log({changed,total})
