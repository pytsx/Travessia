// Recompute every count from the paired observations, never from train reward.
import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
const out=process.env.REPORT??'dist/final/summary'
mkdirSync(out,{recursive:true})
const read=f=>JSON.parse(readFileSync('dist/'+f+'.json'))
const write=(f,j)=>writeFileSync(out+'/'+f+'.json',JSON.stringify(j,null,2)+'\n')
const csv=(f,rows)=>writeFileSync(out+'/'+f+'.csv',rows.map(row=>row.map(x=>x??'').join(',')).join('\n')+'\n')
const passes=r=>r.controlled!=null&&r.risePenMm<=4
const versions=['base','v8','v16','v22']
const dirs=['neural','neural','refine','plateau']
const dirs104=['neural/A','neural/B','refine/B','plateau/B','neural/internal','final/base-internal','final/no-load','final/zero']
const series=[...versions,'v8Internal','baseInternal','masked','zero']
const filtered=dirs104.filter(d=>['reference','validation','replication'].every(s=>existsSync('dist/'+d+'/'+s+'-P.json')))
if(!process.env.PARTIAL)assert.equal(filtered.length,series.length)
const main=[['split','index','angle','percent','mirror','phase','slope',...filtered.flatMap(d=>
  ['tick','riseMm','maxMm','active','assistNms','pass'].map(x=>series[dirs104.indexOf(d)]+'_'+x))]]
const matrix={}
for(const d of filtered){
  const name=series[dirs104.indexOf(d)]
  const r=matrix[name]={controlled:0,pass:0,full:0,active:0,gained:[],lost:[],stage:{},splits:{}}
  let n=0
  for(const s of ['reference','validation','replication']){
    const a=read('neural/A/'+s+'-P'),b=read(d+'/'+s+'-P')
    assert.equal(a.length,b.length)
    r.splits[s]={n:b.length,controlled:b.filter(x=>x.controlled!=null).length,pass:b.filter(passes).length}
    for(const [i,x] of b.entries()){
      const y=a[i]
      assert.deepEqual(x.input,y.input)
      assert.equal(x.impulseNs,y.impulseNs)
      if(name.endsWith('Internal'))assert.equal(x.assistTotal,0)
      if(name==='zero')for(const k of ['controlled','risePenMm','maxPen','assistTotal'])assert.equal(x[k],y[k])
      const u=x.input
      n++
      if(d===dirs104[0])main.push([s,i,u.angle,u.percent,!!u.mirror,u.phase??0,u.slope])
      main[n].push(x.controlled,x.risePenMm,x.maxPen,x.motorTicks??0,x.assistTotal,Number(passes(x)))
      if(x.motorTicks)r.active++
      if(x.controlled!=null)r.controlled++
      else {const k=x.lastRise?.stage??'none';r.stage[k]=(r.stage[k]??0)+1}
      if(passes(x)){r.pass++;if(x.maxPen<=4)r.full++}
      if(passes(x)!==passes(y))r[passes(x)?'gained':'lost'].push(s+'/'+i)
    }
  }
  assert.equal(n,104)
  console.log(name,r.controlled,r.pass,r.full,r.active,'+',r.gained.length,'-',r.lost.length)
}
csv('matrix',main)
const earlier=JSON.parse(readFileSync('docs/articulated/controle/resultados.json'))
const direct={},studio={},trajectories=[['trial','policy','impact','return','riseMm','fullMm','steps','changeRad','patrol','streak','death','pass','full']]
for(const [k,name] of versions.entries()){
  const dir=dirs[k],tag=k?'B':'A'
  const rows=read(dir+'/npc'+tag+'/body')
  assert.equal(rows.length,21)
  studio[name]=rows.map(({name,fall,back,riseMm,pen,assist,slip99,energy})=>({name,fall,back,riseMm,pen,assist,slip99,energy}))
  direct[name]=[]
  for(const old of earlier.direct){
    const file=dir+'/game'+tag+'/'+old.name
    const {summary:s,rows}=JSON.parse(gunzipSync(readFileSync('dist/'+file+'.json.gz')))
    const opened=read(file+'-reopened')
    assert.ok(opened.actors.length&&opened.actors.every(r=>!r.impacts&&!r.returns&&!r.joints&&r.owner==='kcc'))
    if(!k)assert.equal(old.after.mm,s.mm)
    assert.equal(rows.length,1020)
    let patrol=0,max=0,n=0,full=0
    for(const r of rows){
      assert.ok(r.kcc<=1&&(!r.joints||!r.kcc&&r.owner==='rapier'))
      full=Math.max(full,(r.penetration??0)*1000)
      if(r.j>s.back&&r.patrol==='patrol'&&r.moving>.1&&r.kcc===1){patrol++;max=Math.max(max,++n)}
      else n=0
    }
    assert.equal(patrol,s.patrol)
    assert.equal(s.accepted,!!s.back&&s.mm<=4&&s.patrol>=120)
    const strict=s.accepted&&max>=120&&full<=4
    trajectories.push([s.name,name,s.hit,s.back,s.mm,full,s.motorTicks??0,s.maxDelta??0,s.patrol,max,s.death,s.accepted,strict])
    direct[name].push({...s,streak:max,full,strict,reopened:opened.chapter})
  }
  console.log(name,'game',direct[name].filter(x=>x.accepted).length,direct[name].filter(x=>x.strict).length,
    'studio',rows.filter(x=>x.back!=null&&x.riseMm<=4).length,...['oblique','shoulder_r-48-walk'].map(n=>rows.find(x=>x.name===n).riseMm.toFixed(2)))
}
csv('campaign',trajectories)
const validation={},training={},used=new Set()
const checks=[['split','policy','seed','kind','model','force','dynamic','return','post','riseMm','fullMm','active','impacts','pass','full']]
const result=(data,labels,label)=>{
  const {cases,results}=data
  assert.equal(results.length,labels.length*cases.length)
  for(const c of cases){assert.ok(!used.has(c.seed));used.add(c.seed)}
  return Object.fromEntries(labels.map((name,k)=>{
    const rows=results.filter((r,i)=>i%labels.length===k)
    for(const [i,r] of rows.entries()){
      const c=cases[i]
      assert.equal(c.seed,r.seed);assert.equal(c.split,r.split)
      checks.push([label,name,c.seed,c.kind,c.model,c.force,r.dynamic,r.returnTick,r.post,r.mm,r.fullMm,r.active,r.impacts,r.pass,r.strict])
    }
    const win=rows.filter(r=>r.pass)
    return [name,{n:rows.length,men:cases.filter(c=>c.model==='man').length,pass:win.length,
      strict:win.filter(r=>r.strict).length,recoveries:win.filter(r=>r.requested).length,
      active:rows.filter(r=>r.active).length,passed:win.map(x=>x.seed)}]
  }))
}
for(const [k,d] of dirs.entries()){
  if(!k)continue
  const log=read(d+'/train'),train=log.flatMap(r=>r.scenarios)
  for(const c of train){assert.equal(c.split,'train');assert.ok(!used.has(c.seed));used.add(c.seed)}
  training[versions[k]]={episodes:log.flatMap(r=>r.results.flat()).length,examples:train.length,men:train.filter(c=>c.model==='man').length,
    history:log.map(r=>[r.seed,r.policy.generation,r.best,...r.scores])}
  assert.deepEqual(log.at(-1).policy,JSON.parse(readFileSync('docs/articulated/neural/'+['','candidate','late','plateau'][k]+'.json')))
  for(const split of ['validation','blind']){
    const key=split+'-'+versions[k]
    const x=validation[key]=result(read(d+'/'+split),['base',versions[k]],key)
    console.log(key,...Object.values(x).map(t=>[t.pass,t.strict]))
  }
}
validation.confirm=result(read('final/confirm'),versions,'confirm')
console.log('confirm',...Object.values(validation.confirm).map(t=>[t.pass,t.strict,t.active,t.recoveries]))
csv('validation',checks)
const bridge={}
for(const [name,folder] of Object.entries({esparso:'cadence/clock-30',onze:'onze',reserva:'reserva',morte:'morte'})){
  const {samples,paid,resources}=read('refine/'+folder+'/07-dizimo-body')
  assert.equal(samples.length,1020);assert.equal(paid.cost,12)
  assert.ok(samples.every(s=>s.kcc+s.adoption.attempts<=1&&s.adoption.unchanged&&(!s.receipt?.joints||!s.kcc)))
  const taken=samples.filter(s=>s.adoption.accepted)
  const back=taken[0]?.tick
  const dead=samples.find(s=>s.hp<=0)
  assert.equal(taken.length,name==='morte'?0:1)
  if(name==='morte'){assert.equal(dead.receipt.joints,14);assert.equal(resources.joints+resources.segments,0)}
  const current={back,death:dead?.tick,mm:Math.max(...samples.map(s=>s.receipt?.peakRecoveryPenetration??0))*1000,
    active:samples.filter(s=>s.receipt?.motor?.active).length,
    patrol:samples.filter(s=>s.tick>back&&s.patrol==='patrol'&&s.moving>.1&&s.kcc===1).length}
  bridge[name]={previous:earlier.bridges.find(b=>b.name===name).after,current}
}
const cadence={}
for(const [k,d] of [['v8','neural'],['v16','refine']]){
  const clock=read(d+'/cadence/clock-report')
  cadence[k]={}
  for(const [rate,r] of Object.entries(clock)){
    const dir=d+'/cadence/clock-'+rate+'/'
    const status=read(dir+'exit').status
    const {samples}=read(dir+'07-dizimo-body')
    assert.ok(!r.divergence&&!r.firstClockError&&r.castOnly&&r.ticks===4363)
    cadence[k][rate]={ticks:r.ticks,hidden:r.hidden,castOnly:r.castOnly,divergence:r.divergence,status,
      peak:Math.max(...samples.map(s=>s.receipt?.peakRecoveryPenetration??0))*1000,
      back:samples.find(s=>s.adoption.accepted)?.tick}
  }
}
write('measurements',{matrix,training,validation,direct,studio,bridge,cadence})
