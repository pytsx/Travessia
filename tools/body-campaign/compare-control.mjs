// Compare immutable receipts. Input A uses 93fdd72. Never infer a return
// from elapsed time or a patrol from a draw call or mere root motion.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'

const dir=process.argv[2]??'dist/controle'
mkdirSync(dir,{recursive:true})
const get=file=>JSON.parse(readFileSync('dist/'+file+'.json'))
const unzip=file=>JSON.parse(gunzipSync(readFileSync('dist/'+file+'.json.gz')))
const write=(name,o)=>writeFileSync(dir+'/'+name+'.json',JSON.stringify(o,null,2)+'\n')
const views=['frente','lateral','degrau','segundo','duplo-lateral','borda']
function visit(folder,name){
  const {rows,summary}=unzip(folder+'/'+name)
  assert.equal(rows.length,1020)
  assert.ok(rows.every(r=>r.kcc<=1&&(!r.joints||!r.kcc&&r.owner==='rapier')))
  const rising=rows.filter(r=>r.phase==='rising')
  const support={}
  for(const r of rising)for(const role of new Set(r.control?.load??[]))support[role]=(support[role]??0)+1
  const peak=Math.max(...rising.map(r=>r.penetration))
  assert.equal(peak*1000,summary.mm)
  const adopted=rows.filter((r,i)=>r.returns&&!rows[i-1]?.returns)
  assert.ok(adopted.length<=1&&adopted.every(r=>r.hp>0&&!r.joints&&r.owner==='kcc'&&!r.kcc))
  const back=adopted[0]?.j
  const patrol=rows.filter(r=>r.j>back&&r.patrol==='patrol'&&r.kcc===1&&r.moving>.1)
  assert.equal(patrol.length,summary.patrol)
  assert.equal(summary.accepted,peak<=.004&&patrol.length>=120)
  const opened=get(folder+'/'+name+'-reopened')
  assert.ok(opened.actors.length&&opened.actors.every(r=>!r.impacts&&!r.returns&&!r.joints&&r.owner==='kcc'))
  return {...summary,firstPatrol:patrol[0]?.j??null,reopened:opened.chapter,supportTicks:support}
}
const direct=views.map(name=>({name,before:visit('before',name),after:visit('after',name)}))
function bridge(folder,lethal){
  const {samples,paid,witness,resources}=get(folder+'/07-dizimo-body')
  const death=samples.find(s=>s.hp<=0)
  const accepted=samples.filter(s=>s.adoption.accepted)
  const back=accepted[0]?.tick
  assert.equal(samples.length,1020)
  assert.equal(paid.cost,12)
  assert.ok(samples.every(s=>s.kcc+s.adoption.attempts<=1&&s.adoption.unchanged&&(!s.receipt?.joints||!s.kcc)))
  assert.equal(accepted.length,lethal?0:1)
  if(lethal){
    assert.equal(death?.receipt?.joints,14)
    assert.equal(resources.joints+resources.segments,0)
  }else assert.ok(!death&&accepted[0].receipt.owner==='kcc')
  const patrol=samples.filter(r=>r.tick>back&&r.patrol==='patrol'&&r.moving>.1&&r.kcc===1)
  const peak=Math.max(...samples.map(r=>r.receipt?.peakRecoveryPenetration??0))
  const request=witness.requests[0]
  return {delay:paid.castWitness.actualDelay,wind:request.wind,acquired:samples.find(s=>s.receipt?.joints)?.tick,
    back:back??null,mm:peak*1000,patrol:patrol.length,death:death?.tick??null,adoptions:accepted.length,
    accepted:lethal?!accepted.length:peak<=.004&&patrol.length>=120}
}
const bridges=['esparso','onze','reserva','morte'].map(name=>({name,
  before:bridge('base/B-'+name,name==='morte'),
  after:bridge(name==='esparso'?'candidate/clock-30':'candidate/P-'+name,name==='morte')}))
const accepted=r=>r.controlled!=null&&r.risePenMm<=4
const grid={},table=[['split','index','angle','percent','mirror','phase','slope','controlA','mmA','controlB','mmB','peakTick','stage','first','second','own','acceptedA','acceptedB']]
for(const split of ['reference','validation','replication']){
  const a=get('gridA/'+split+'-P'),b=get('peaksP/'+split+'-P')
  assert.equal(a.length,b.length)
  const total=rows=>({controlled:rows.filter(r=>r.controlled!=null).length,within4:rows.filter(r=>r.risePenMm<=4).length,
    accepted:rows.filter(accepted).length,maxMm:Math.max(...rows.map(r=>r.risePenMm))})
  const lost=[],gained=[],stuck={}
  for(const [i,y] of b.entries()){
    const x=a[i],u=x.input,d=y.peakContact
    assert.deepEqual(u,y.input)
    if(accepted(x)&&!accepted(y))lost.push(i)
    if(!accepted(x)&&accepted(y))gained.push(i)
    if(y.controlled==null){const k=y.lastRise?.stage??'none';stuck[k]=(stuck[k]??0)+1}
    table.push([split,i,u.angle,u.percent,!!u.mirror,u.phase??0,u.slope,x.controlled,x.risePenMm,
      y.controlled,y.risePenMm,d?.tick,d?.stage,d?.a,d?.b,d?.own,accepted(x),accepted(y)])
  }
  grid[split]={n:b.length,before:total(a),after:total(b),lost,gained,stuck,
    selfOver4:b.filter(r=>r.risePenMm>4&&r.peakContact?.own).length}
}
assert.equal(table.length,105)
writeFileSync(dir+'/matriz.csv',table.map(row=>row.join(',')).join('\n')+'\n')
const clocks=get('candidate/clock-report')
assert.ok(Object.values(clocks).length===4&&Object.values(clocks).every(v=>!v.divergence&&!v.firstClockError))
write('cadencias',clocks)
write('resultados',{direct,bridges,grid})
const {results,renderer,browser}=get('body-campaign/paired-thread-sample-render')
const median=series=>{const x=series.toSorted((a,b)=>a-b),i=x.length>>1;return (x[i]+x[x.length-1-i])/2}
const costs=[]
for(const count of [1,8,32])for(const revision of ['93fdd72','candidate']){
  const runs=results.filter(s=>s.count===count&&s.revision===revision)
  assert.equal(runs.length,3,'incomplete paired run')
  assert.ok(runs.every(s=>s.release&&s.hipRecovery&&s.actorsRecruited===s.active&&s.readbacks.length===12))
  const frames=runs.flatMap(s=>s.readbacks)
  costs.push({count,revision,active:runs[0].active,idle:runs[0].idle,
    cpuThreadMsPerTick:median(runs.map(s=>s.threadMs/s.duration)),
    wallMs:median(runs.flatMap(s=>s.times)),
    wallP95:median(runs.map(s=>s.ms[1])),
    submitMs:median(frames.map(f=>f.submit)),readbackMs:median(frames.map(f=>f.fence)),
    blockingFrameMs:median(frames.map(f=>f.submit+f.fence))})
}
write('custo',{renderer,browser,costs})
const physics=get('body-campaign/paired-thread-physics').results
assert.equal(physics.length,18)
write('cpu',costs.map(({count,revision,active,idle})=>{
  const runs=physics.filter(r=>r.count===count&&r.revision===revision)
  assert.equal(runs.length,3)
  assert.ok(runs.every(r=>r.release&&r.hipRecovery&&!r.draw&&!r.readbacks))
  return {count,revision,active,idle,meanCpuMs:median(runs.map(r=>r.threadMs/r.duration)),
    wallP95Ms:median(runs.map(r=>r.ms[1]))}
}))
