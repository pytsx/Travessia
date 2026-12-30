// Reduce traces without discarding denials or adverse peaks. Each row of the
// compressed CSV corresponds to a real Game.tick after casting the spell.
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {gzipSync,gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
const dir='docs/articulated/apoio/'
const get=file=>JSON.parse(readFileSync(file))
const distinct=(rows,read)=>rows.flatMap((r,i)=>i===0||read(r)!==read(rows[i-1])?[[r.t,read(r)]]:[])
const peak=(rows,key)=>Math.max(...rows.map(s=>s[key]??0))
const report={routes:{},encounters:{},repeat:{},totalTicks:0}
const csv=['case,t,hp,x,z,patrol,moving,owner,joints,kccSteps,adoptions,hits,returns,phase,stage,lead,arms,braced,marginM,leftN,rightN,leftGapM,rightGapM,penetrationM,risePeakM,depthM']
function summarize(name,rows,known){
  assert.equal(rows.length,1020)
  const first=pred=>rows.find(pred)?.t??null
  for(const [i,s] of rows.entries()){
    const {owner,joints,kcc,accepted,soles}=s
    assert.equal(s.t,i)
    assert.ok(kcc<=1&&(!joints||owner==='rapier'&&!kcc&&!accepted),name+' ownership @ '+i)
    function foot(id){
      const patches=soles?.filter(p=>p.id===id)
      const gap=patches?.map(p=>p.gap).filter(Number.isFinite)
      return [patches?.reduce((n,p)=>n+p.n,0),gap?.length?Math.min(...gap):null]
    }
    const [left,lg]=foot('foot_l'),[right,rg]=foot('foot_r')
    csv.push([name,i,s.hp,...s.position,s.patrol,s.moving,owner,joints,kcc,accepted,s.impacts,s.returns,s.phase,s.stage,s.lead,
      s.active,s.braced,s.margin,left,right,lg,rg,s.pen,s.rise,s.depth].map(v=>typeof v==='number'?+v.toFixed(8):v).join(','))
  }
  const adopt=first(s=>s.returns===1&&s.owner==='kcc'&&!s.joints)
  const patrol=rows.filter(s=>adopt!==null&&s.t>adopt&&s.patrol==='patrol'&&s.kcc===1&&s.moving>.1)
  const up=rows.filter(s=>s.phase==='rising')
  const maxRise=Math.max(peak(up,'pen'),peak(rows,'rise'))
  const previous=adopt!==null?rows[adopt-1]:null
  const supports=previous?.soles??[]
  if(previous&&known)assert.ok(previous.joints===14&&supports.some(p=>p.n>0&&p.gap<=.002))
  assert.ok(peak(rows,'returns')<=1)
  const hp=distinct(rows,r=>r.hp)
  const stopped=rows.at(-1)
  report.totalTicks+=rows.length
  return {ticks:rows.length,hp,firstPhysical:first(r=>r.joints>0),firstFall:first(r=>r.phase==='falling'),protection:first(r=>r.stage==='protect'),
    armActive:rows.filter(r=>r.active).length,braced:known?rows.filter(r=>r.braced).length:null,
    firstRise:up[0]?.t??null,release:first(r=>r.lead),stages:distinct(rows,r=>r.stage??null),
    recoveryPeakMm:1000*maxRise,over4mm:maxRise>.004,peakAllMm:known?1000*peak(rows,'pen'):null,
    lowestMarginM:Math.min(...up.map(r=>r.margin).filter(Number.isFinite)),impacts:distinct(rows,r=>r.impacts??0),
    supportBeforeAdoption:known?supports:null,adopt,returns:peak(rows,'returns'),patrol:patrol[0]?.t??null,patrolTicks:patrol.length,
    last:{owner:stopped.owner,phase:stopped.phase,joints:stopped.joints??0},violations:0}
}
function bridgeRow(r){
  const f=r.receipt??{}
  return {t:r.tick,hp:r.hp,position:r.pos,patrol:r.patrol,moving:r.moving,owner:f.owner,joints:f.joints,kcc:r.kcc,
    accepted:r.adoption.accepted,impacts:f.impacts,returns:f.returns,phase:f.phase,stage:f.control?.stage,lead:f.control?.lead,
    active:f.armActive,braced:f.braced,margin:f.margin,soles:f.soles,pen:f.penetration,rise:f.peakRecoveryPenetration,depth:r.depth}
}
let original
for(const name of ['classico','reserva-nova','morte','continuo','controle-b','detalhe']){
  const folder='dist/'+name+'/',d=get(folder+'07-dizimo-body.json')
  const rows=d.samples.map(bridgeRow),result=summarize(name,rows,name!=='controle-b')
  assert.ok(d.ordinary&&d.rosterIntact&&d.friends===2&&d.paid.cost===12)
  assert.equal(d.paid.castWitness.actualDelay,name==='reserva-nova'?11:0)
  assert.ok(d.samples.every(r=>r.kcc+r.adoption.attempts<=1&&r.adoption.unchanged))
  assert.equal(rows.reduce((s,r)=>s+r.accepted,0),result.returns)
  if(name==='morte')assert.ok(!result.returns&&!d.resources.joints&&rows.some(r=>!r.hp&&r.joints===14))
  if(name==='continuo')original=rows
  if(d.film){
    assert.ok(d.film.every((f,i)=>f.t===i*4&&Math.abs(f.gameTime-(f.t+1)/60)<1e-6))
    const series=r=>[r.position,r.joints,r.owner,r.kcc,r.accepted,r.stage,r.rise,r.hp]
    assert.deepEqual(rows.map(series),original.map(series))
  }
  report.routes[name]={...result,delay:d.paid.castWitness.actualDelay,activePose:d.activation[0].poseClock,
    acquired:d.witness.acquisition.pose.sampleClock,renderer:d.renderer,cost:d.paid.cost,damage:d.paid.damage,allies:d.friends,
    impactNs:peak(d.samples.map(s=>s.receipt??{}),'acceptedNs'),frames:d.film?.length,resources:d.resources}
  if(name==='detalhe'){
    report.route=get(folder+'route-receipts.json')
    writeFileSync(dir+'quadros.csv','frame,t,section,chapter,shot,seconds\n'+d.film.map((f,i)=>[i,f.t,f.section,f.chapter,f.shot,f.gameTime.toFixed(6)].join(',')).join('\n')+'\n')
  }
}
// Same unmodified acquisition, reobserved to characterize the denial.
// Only compare physical fields. Profiling clocks vary across launches.
for(const [again,prior] of [['pre-patrulha','classico'],['segunda-leitura','reserva-nova']]){
  const read=name=>get('dist/'+name+'/07-dizimo-body.json')
  const a=read(again),b=read(prior)
  const project=r=>[r.pos,r.hp,r.kcc,r.adoption.accepted,r.receipt?.joints,r.receipt?.phase,r.receipt?.penetration,r.receipt?.control?.stage]
  const same=a.samples.every((r,i)=>JSON.stringify(project(r))===JSON.stringify(project(b.samples[i])))
  report.repeat[again]={identical:same,prior,maxDeltaM:Math.max(...a.samples.map((r,i)=>
    Math.hypot(r.pos[0]-b.samples[i].pos[0],r.pos[1]-b.samples[i].pos[1])))}
  if(!same)report.repeat[again].result=summarize(again,a.samples.map(bridgeRow),true)
  if(again==='pre-patrulha'){
    report.preCast=a.preCast
    assert.ok(a.preCast.some(s=>s.moving>.1&&s.patrol==='patrol'))
  }else{
    const trace=JSON.parse(gunzipSync(readFileSync('dist/'+again+'/loads.json.gz')))
    const rows=trace.filter(r=>r.decision.releaseGate)
    const byGate={},extensions={}
    for(const {decision:d} of rows){
      const veto=Object.entries(d.releaseGate.gates).find(([,open])=>!open)?.[0]??'open'
      byGate[veto]=(byGate[veto]??0)+1
      for(const [k,open] of Object.entries(d.transfer.gates))if(!open)extensions[k]=(extensions[k]??0)+1
    }
    report.delayed={samples:rows.length,firstVeto:byGate,extensionVetos:extensions,
      first:rows[0]?.decision.releaseGate,last:rows.at(-1)?.decision.releaseGate}
    writeFileSync(dir+'reserva.json.gz',gzipSync(JSON.stringify(rows.map(({tick,decision})=>({tick,...decision}))),{level:9}))
  }
}
const status=get('dist/visits.json'),controlStatus=get('dist/base-visits.json')
report.paired={}
for(const name of ['frente','lateral','degrau','segundo','duplo-lateral','borda']){
  const folder='dist/caso-'+name+'/',source=folder+'game.json'
  if(!existsSync(source)){
    report.encounters[name]={exit:status[name],reason:readFileSync(folder+'run.log','utf8').match(/(?:AssertionError|Error).{0,120}/)?.[0]}
    continue
  }
  const {setup,summary,result,errors,requests}=get(source)
  assert.deepEqual(errors,[])
  assert.deepEqual(requests,[])
  assert.ok(setup.pilot&&!setup.free&&!setup.preview&&setup.paid===12&&result.checkpoints.length)
  function convert(rows){
    return rows.map(r=>({...r,t:r.j,accepted:r.owner==='kcc'&&r.returns===1&&r.joints===0&&rows[r.j-1]?.joints===14?1:0}))
  }
  const rows=convert(result.rows)
  const stats=summarize(name,rows,true)
  const trace=JSON.parse(gunzipSync(readFileSync(folder+'loads.json.gz')))
  const loads=trace.flatMap(f=>f.patches.filter(p=>p.obstacle&&p.ns>0).map(p=>({...p,tick:f.tick})))
  const roles={}
  for(const row of loads)roles[row.role]=(roles[row.role]??0)+1
  const step=result.nearestStep
  const matched=loads.filter(({obstacle:o})=>step&&Math.hypot(o.x-step.x,o.z-step.z)<1e-4&&Math.abs(o.h-step.stepHeight)<1e-4)
  const repeated=rows.find(r=>r.impacts===2)
  if(name==='segundo'||name==='duplo-lateral'){
    assert.deepEqual(result.additionalShots,[{j:36,cost:12,created:1}])
    assert.ok(repeated?.joints===14&&repeated.hosts===rows[stats.firstPhysical].hosts&&repeated.hp<=setup.hp-72)
  }
  report.encounters[name]={exit:status[name],...stats,seed:setup.seed,cost:setup.paid,extras:result.additionalShots,
    angle:summary.angle,grade:setup.slope,obstacle:step,positivePatches:loads.length,matchedStep:matched.length,roles,
    maxObstacleN:peak(matched,'normalN'),firstObstacleContact:matched[0],lastResources:result.stats}
  const base=get('dist/base-'+name+'/game.json')
  const control=convert(base.result.rows)
  const previous=summarize('B-'+name,control,false)
  const delta=control.map((r,i)=>Math.hypot(r.position[0]-rows[i].position[0],r.position[1]-rows[i].position[1]))
  const same=r=>[r.hp,r.joints,r.phase,r.stage,r.kcc,r.owner,r.returns,r.impacts,r.rise]
  const different=control.filter((r,i)=>JSON.stringify(same(r))!==JSON.stringify(same(rows[i]))).length
  report.paired[name]={exit:controlStatus[name],maxPositionDeltaM:Math.max(...delta),differentTicks:different,
    controlPeakMm:previous.recoveryPeakMm,actualPeakMm:stats.recoveryPeakMm,controlReturn:previous.adopt,controlPatrol:previous.patrol}
  const prior='dist/v-'+name+'/game.json'
  if(existsSync(prior)){
    const before=convert(get(prior).result.rows)
    const project=({rise,...row})=>row
    const same=before.length===rows.length&&rows.every((r,i)=>JSON.stringify(project(r))===JSON.stringify(project(before[i])))
    report.repeat[name]={identical:same}
    if(!same)report.repeat[name].firstRun=summarize('inicial-'+name,before,true)
  }
}
const archive=get(dir+'movimento.json')
const audit=get('dist/final46.json'),more=[...get('dist/motion/body.json'),...get('dist/motion-extra/body.json')]
for(const [rows,ref] of [[audit,archive.audit],[more,archive.impacts.filter(r=>r.mode==='integrated')]]){
  assert.equal(rows.length,ref.length)
  for(const row of rows){
    const base=ref.find(r=>r.name===row.name)
    assert.ok(base)
    for(const key of Object.keys(base))assert.deepEqual(row[key],base[key],row.name+' '+key)
  }
}
report.historical={audit:audit.length,integrated:more.length}
writeFileSync(dir+'telemetria.csv.gz',gzipSync(csv.join('\n')+'\n',{level:9}))
writeFileSync(dir+'provas.json',JSON.stringify(report,null,2)+'\n')
console.log('Ticks',report.totalTicks)
for(const [name,p] of Object.entries(report.paired)){
  assert.ok(p.actualPeakMm<=p.controlPeakMm+1e-7,name+' penetration regression')
  if(p.controlReturn!=null)assert.ok(report.encounters[name].adopt!=null&&report.encounters[name].patrol!=null,name+' return lost')
}
for(const [name,r] of Object.entries({...report.routes,...report.encounters}))console.log(name,r.adopt,r.patrol,r.recoveryPeakMm,r.roles)
