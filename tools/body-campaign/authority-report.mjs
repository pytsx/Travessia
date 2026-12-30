// Read the original takes, including unsuccessful exits. Fail closed if a
// run is incomplete. The final verdict is written after the evidence.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {gzipSync,gunzipSync} from 'node:zlib'
import {isDeepStrictEqual as same} from 'node:util'

const dir='docs/articulated/autoridade/',root='dist/authority/'
const verified=process.env.VERIFY_ROOT
const candidate=verified?verified+'/':root
const base=key=>key.startsWith('B-')||key.startsWith('gates-')?root:candidate
const get=file=>JSON.parse(readFileSync(file))
const save=(file,data)=>writeFileSync(dir+file,JSON.stringify(data,null,2)+'\n')
const zip=(file,data)=>writeFileSync(dir+file,gzipSync(data,{level:9}))
const plan=get(dir+'reserva.json')
const limit=plan.maxRiseMm/1000
const routes=['continuo','esparso','onze','reserva','morte']
const visits=['frente','lateral','degrau','segundo','duplo-lateral','borda']
const report={hz:plan.hz,limitMm:plan.maxRiseMm,patrolTicks:plan.minPatrolTicks,cases:{},pairs:{},grid:{}}
const series=new Map()
const table=['case,t,gameTick,hp,x,z,patrol,moving,owner,joints,kccSteps,adoptions,hits,returns,phase,stage,lead,marginM,pressureY,penetrationM,risePeakM,segmentA,segmentB,self,vx,vy,vz,spin,depthM']
const soles=['case,t,foot,collider,subshape,feature,contact,impulseNs,normalY,verticalN,gapM,minSolverGapM,surfaceY']
const at=(rows,pred)=>rows.find(pred)?.t??null
const max=(rows,key)=>Math.max(0,...rows.map(s=>s[key]??0))
const route=name=>get(base(name)+name+'/07-dizimo-body.json')
function bridge(s){
  const r=s.receipt??{}
  return {t:s.tick,gameTick:Math.round(s.time*plan.hz),hp:s.hp,position:s.pos,patrol:s.patrol,moving:s.moving,
    owner:r.owner,joints:r.joints,kcc:s.kcc,accepted:s.adoption.accepted,impacts:r.impacts,returns:r.returns,
    phase:r.phase,stage:r.control?.stage,lead:r.control?.lead,margin:r.margin,pressureY:r.pressureY,soles:r.soles,
    contacts:r.contactRows,center:r.center,tilt:r.tilt,pen:r.penetration,rise:r.peakRecoveryPenetration,deepest:r.deepest,velocity:r.velocity,spin:r.spin,depth:s.depth}
}
function visit(r,i,rows){
  return {...r,t:r.j,accepted:Number(r.owner==='kcc'&&r.returns===1&&r.joints===0&&rows[i-1]?.joints===14)}
}
function measure(key,rows,dead,status){
  const first=fn=>at(rows,fn)
  const hit=first(r=>r.joints===14)
  const up=rows.filter(r=>r.phase==='rising')
  const peak=Math.max(max(up,'pen'),max(rows,'rise'))
  const above=first(r=>r.phase==='rising'&&Math.max(r.pen??0,r.rise??0)>limit)
  const peakAt=peak?first(r=>r.phase==='rising'&&Math.max(r.pen??0,r.rise??0)===peak):null
  const stopped=first((r)=>r.t>up[0]?.t&&r.phase!=='rising'&&r.phase!=='controlled'&&r.owner==='rapier')
  const adopted=first(r=>r.owner==='kcc'&&r.returns===1&&r.joints===0&&r.accepted===1)
  const patrol=rows.filter(r=>adopted!=null&&r.t>adopted&&r.patrol==='patrol'&&r.moving>.1&&r.kcc===1&&r.owner==='kcc'&&r.joints===0)
  const violations=[]
  assert.equal(rows.length,plan.ticks,key)
  if(key.startsWith('P-'))assert.ok(up.every(r=>Number.isFinite(r.pen)),key)
  for(const [i,s] of rows.entries()){
    assert.equal(i,s.t)
    if((adopted!=null&&i>adopted&&s.joints)||s.kcc>1||(s.joints&&(s.kcc||s.accepted||s.owner!=='rapier'))||
      (s.accepted&&(rows[i-1]?.joints!==14||s.joints!==0||s.owner!=='kcc'||s.kcc)))violations.push(i)
    table.push([key,i,s.gameTick,s.hp,...s.position,s.patrol,s.moving,s.owner,s.joints,s.kcc,s.accepted,s.impacts,s.returns,
      s.phase,s.stage,s.lead,s.margin,s.pressureY,s.pen,s.rise,s.deepest?.a,s.deepest?.b,s.deepest?.own,
      ...(s.velocity??[null,null,null]),s.spin,s.depth].join(','))
    for(const p of s.soles??[])soles.push([key,i,p.id,p.handle,p.subshape,p.feature,p.index,p.impulse,p.ny,p.n,p.gap,p.solverGap,p.surfaceY].join(','))
  }
  const end=rows.at(-1),accepted=rows.reduce((n,r)=>n+r.accepted,0)
  const pass=!status&&!violations.length&&hit!=null&&(dead?
    !accepted&&!end.hp&&!end.joints&&!max(rows,'returns'):
    !!up.length&&end.hp>0&&adopted!=null&&peak<=limit&&patrol.length>=plan.minPatrolTicks&&
      accepted===1&&max(rows,'returns')===1&&end.joints===0)
  const result={pass,status,hit,fall:first(r=>r.phase==='falling'),rise:up[0]?.t??null,
    transfer:first(r=>r.stage==='transfer'),release:first(r=>r.lead),extend:first(r=>r.stage==='extend'),
    firstOver:above,firstPair:rows[above]?.deepest,peakMm:up.length?peak*1000:null,peakAt,peakPair:rows[peakAt]?.deepest,
    stopped,restAfter:stopped==null?null:first(s=>s.t>=stopped&&s.phase==='resting'),
    peakAllMm:key.startsWith('P-')?max(rows,'pen')*1000:null,
    before:rows[adopted-1]?.joints,adopted,accepted,jointsAtAdoption:rows[adopted]?.joints,
    patrol:patrol[0]?.t??null,patrolTicks:patrol.length,violations,
    death:first(r=>r.hp===0),lostReceipt:first(r=>r.missingReceipt),last:{hp:end.hp,owner:end.owner,phase:end.phase,joints:end.joints??null}}
  if(adopted!=null&&key.startsWith('P-')){
    result.support=rows[adopted-1].soles
    assert.ok(result.support?.some(p=>p.impulse>0&&p.handle!=null&&p.n>0&&p.ny>=.8&&p.gap<=.002&&p.solverGap<=.002),key)
  }
  return result
}
function compare(a,b,fields){
  assert.equal(a.length,b.length)
  for(const [i,row] of a.entries()){
    const changed=fields.filter(k=>!same(row[k],b[i][k]))
    if(changed.length)return {t:row.t,gameTick:row.gameTick,fields:changed}
  }
  return null
}
const shared=['hp','position','moving','owner','joints','kcc','accepted','returns','impacts','phase','stage','rise','margin']
const strict=[...shared,'contacts','center','tilt','patrol','lead','pressureY','pen','deepest','soles','velocity','spin']
for(const name of [...routes,...visits]){
  const bridgeRun=routes.includes(name)
  for(const mode of ['B','P']){
    const key=mode+'-'+name,folder=base(key)+key+'/'
    const {status,signal}=get(folder+'exit.json')
    assert.ok(signal==null&&Number.isInteger(status))
    let rows,meta
    if(bridgeRun){
      const d=route(key),w=d.witness.acquisition
      assert.ok(d.ordinary&&d.rosterIntact&&d.friends===plan.allies&&d.selected===plan.guard)
      assert.ok(d.paid.cost===12&&d.paid.projectiles===plan.casts&&d.projectile.terminals.length===plan.casts)
      assert.equal(d.projectile.terminals[0].targetId,plan.guard)
      assert.equal(d.paid.castWitness.actualDelay,name==='reserva'?plan.delay:name==='onze'?11:0)
      assert.ok(d.samples.every(r=>r.kcc+r.adoption.attempts<=1&&r.adoption.unchanged),key)
      assert.ok((mode==='B'||d.resources.worldBuilds===1)&&d.resources.blocked.length===0)
      rows=d.samples.map(bridge)
      if(name==='morte')assert.equal(d.resources.joints+d.resources.segments,0)
      meta={hpAtProbe:d.samples.find(s=>s.adoption.accepted)?.adoption.hpAtProbe,
        delay:d.paid.castWitness.actualDelay,activation:d.activation[0],acquiredClock:w?.pose.sampleClock,
        terminal:d.projectile.terminals[0],firstHost:at(rows,r=>r.owner==='host'),
        hitTick:w?Math.round(w.time*plan.hz):null,velocity:w?.velocity,impulse:w?.impulse,resources:d.resources,
        renderer:d.renderer,frames:d.film?.length,observedAdoption:true}
    }else{
      const d=get(folder+'game.json')
      assert.ok(d.setup.pilot&&!d.setup.free&&!d.setup.preview&&d.setup.paid===12&&d.result.checkpoints.length)
      assert.deepEqual(d.errors,[])
      assert.deepEqual(d.requests,[])
      rows=d.result.rows.map(visit)
      meta={resources:d.result.stats,slope:d.setup.slope,extra:d.result.additionalShots,observedAdoption:false}
    }
    if(mode==='P'&&name==='reserva'){
      const original=get(root+key+'/07-dizimo-body.json')
      assert.deepEqual(original.projectile.terminals,[meta.terminal])
      save('reserva-inicial.json',{paid:original.paid,terminal:original.projectile.terminals[0],
        acquisition:original.witness.acquisition,first:original.samples.slice(0,20).map(bridge),resources:original.resources})
    }
    if(mode==='P'&&verified){
      // Compare the retained first encounter even when it ended in death.
      const prior=root+key+'/'
      const record=bridgeRun?get(prior+'07-dizimo-body.json'):get(prior+'game.json')
      const original=bridgeRun?record.samples.map(bridge):record.result.rows.map(visit)
      const compared=rows.slice(0,original.length)
      meta.retainedTicks=original.length
      meta.firstChange=compare(original,compared,strict)
      if(original.length<plan.ticks)assert.ok(!original.at(-1).hp&&rows.slice(original.length).every(r=>r.missingReceipt))
    }
    series.set(key,rows)
    report.cases[key]={...measure(key,rows,name==='morte',status),...meta}
  }
  const [a,b]=['B-','P-'].map(k=>series.get(k+name))
  const pair=report.pairs[name]={firstCommonDifference:compare(a,b,shared),firstPosition:compare(a,b,['position'])}
  if(bridgeRun){
    const [x,y]=['B-','P-'].map(k=>route(k+name).witness.acquisition)
    pair.identicalJoints=x&&y?same(x.pose.joints,y.pose.joints):null
    pair.identicalVelocity=x&&y?same(x.velocity,y.velocity):null
    pair.firstDynamics=compare(a,b,['velocity','spin','rise'])
  }
}
const continuous=route('P-continuo')
for(const name of ['P-esparso','gates-onze','gates-reserva','clock-30','clock-60','clock-120','clock-irregular']){
  const d=route(name),ref=name.startsWith('gates-')?route(name.replace('gates-','P-')):continuous
  const first=compare(ref.samples.map(bridge),d.samples.map(bridge),strict)
  const exact=['pose','velocity','impulse'].every(k=>same(ref.witness.acquisition?.[k],d.witness.acquisition?.[k]))
  report.pairs[name]={first,exact,acquired:!!d.witness.acquisition}
}
// The instrumented repeat reads the predicates on the preceding frame.
// No alternate trial may replace the one in the verdict.
const delayed=JSON.parse(gunzipSync(readFileSync(root+'gates-onze/loads.json.gz')))
  .filter(r=>r.id===plan.guard+1&&r.decision.releaseGate)
const firstVeto={},extendVeto={}
assert.ok(delayed.length)
for(const {decision:{releaseGate:g,transfer}} of delayed){
  const veto=Object.entries(g.gates).find(([k,open])=>!open&&!(k==='solePair'&&g.shinJam))?.[0]??'open'
  firstVeto[veto]=(firstVeto[veto]??0)+1
  for(const [k,open] of Object.entries(transfer.gates))if(!open)extendVeto[k]=(extendVeto[k]??0)+1
}
const start=report.cases['P-onze'].hit
report.gates={count:delayed.length,from:start+delayed[0].tick,to:start+delayed.at(-1).tick,firstVeto,extendVeto}
zip('transferencia.json.gz',JSON.stringify(delayed.map(({tick,decision})=>({t:tick+start,release:decision.releaseGate,transfer:decision.transfer}))))
const observed=route('gates-reserva')
save('entrada.json',{entry:observed.witness.entry,requests:observed.witness.requests,events:observed.projectile.terminals})
const {film}=continuous
assert.ok(film.every((f,i)=>f.t===i*4&&Math.abs(f.gameTime-(f.t+1)/plan.hz)<1e-6))
assert.ok(film.at(-1).shot>=plan.ticks-4)
report.frames=film.length
report.ticks=table.length-1
zip('telemetria.csv.gz',table.join('\n')+'\n')
zip('solas.csv.gz',soles.join('\n')+'\n')
const clock=get(candidate+'clock-report.json')
save('cadencias.json',clock)
const source=get(candidate+'clock-30/clock.json')
assert.deepEqual(Object.keys(clock),['30','60','120','irregular'])
assert.equal(source.raw.length,clock['30'].ticks)
assert.equal(source.acquired.tick,report.cases['P-continuo'].hitTick)
if(verified){
  const first=get(root+'clock-report.json')
  report.repeatClock=Object.entries(clock).map(([rate,d])=>({rate,same:same(d,first[rate])}))
}
const frames=new Map(film.map((r,i)=>[r.t+1,i]))
for(const r of source.raw)if(frames.has(r.tick))r.frame=frames.get(r.tick)
zip('travessia.json.gz',JSON.stringify(source))
const audit=get('dist/check46.json')
const extra=get('dist/verifiedExtra/body.json')
const motion=get('dist/verifiedMotion/body.json')
assert.deepEqual([audit.length,motion.length,extra.length],[46,21,12])
zip('estudio.json.gz',JSON.stringify({audit,motion,extra}))
const grid=['group,trial,controlledB,controlledP,risePeakMmB,risePeakMmP,firstFallB,firstFallP,startB,startP,decisionB,decisionP,extendB,extendP,selectedB,selectedP']
for(const k of ['reference','validation','replication']){
  const [B,P]=['B','P'].map(v=>get((v==='P'&&verified?verified+'Grid':'dist/grid'+v)+'/'+k+'-'+v+'.json'))
  assert.equal(B.length,P.length)
  const won=[],lost=[],higher=[]
  const stats=rows=>({recovered:rows.filter(r=>r.controlled!=null).length,
    within:rows.filter(r=>r.controlled!=null&&r.risePenMm<=plan.maxRiseMm).length})
  for(const [i,p] of P.entries()){
    const b=B[i]
    assert.deepEqual(b.input,p.input)
    if(p.controlled!=null&&b.controlled==null)won.push(i)
    if(p.controlled==null&&b.controlled!=null)lost.push(i)
    if(p.risePenMm>b.risePenMm)higher.push(i)
    grid.push([k,i,...['controlled','risePenMm','firstFall','start','decision','extend','selected'].flatMap(f=>[b[f],p[f]])].join(','))
  }
  report.grid[k]={n:B.length,B:stats(B),P:stats(P),won,lost,higher}
}
assert.equal(grid.length,105)
writeFileSync(dir+'matriz.csv',grid.join('\n')+'\n')
report.accepted=Object.entries(report.cases).every(([key,r])=>!key.startsWith('P-')||r.pass)&&
  Object.values(clock).every(row=>row.divergence==null&&row.firstClockError==null)&&
  Object.values(report.pairs).every(p=>!p.first&&p.exact!==false)&&
  Object.values(report.cases).every(c=>!c.firstChange)&&
  (!report.repeatClock||report.repeatClock.every(r=>r.same))
save('provas.json',report)
console.table(Object.entries(report.cases).map(([key,r])=>({key,pass:r.pass,hit:r.hit,firstOver:r.firstOver,
  peak:r.peakMm,peakAt:r.peakAt,adopted:r.adopted,patrol:r.patrol,ticks:r.patrolTicks,stopped:r.stopped})))
console.log(report.gates)
if(!report.accepted){
  console.error('Campaign acceptance failed. The opt-in must stay off.')
  process.exitCode=1
}
