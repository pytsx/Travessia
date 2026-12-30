// Quick consistency check of the published measurements, without Chrome.
// This does not replace the live simulation or turn a failed gate green.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'

const folder=new URL('../../docs/articulated/autoridade/',import.meta.url)
const read=name=>readFileSync(new URL(name,folder))
const get=name=>JSON.parse(name.endsWith('.gz')?gunzipSync(read(name)):read(name))
const report=get('provas.json'),plan=get('reserva.json')
const clocks=get('cadencias.json'),trace=get('travessia.json.gz')
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
assert.equal(report.hz,plan.hz)
assert.equal(report.limitMm,plan.maxRiseMm)
assert.equal(report.patrolTicks,plan.minPatrolTicks)
assert.deepEqual(Object.keys(clocks),['30','60','120','irregular'])
for(const [key,hash] of Object.entries(clocks['30'].hashes))
  assert.equal(digest(trace.raw.map(row=>row[key])),hash,key)
assert.equal(trace.acquired.bodies.length,15)
assert.equal(trace.acquired.tick,report.cases['P-continuo'].hitTick)
assert.equal(trace.raw.length,clocks['30'].ticks)
assert.equal(trace.raw.filter(r=>r.pose).length,clocks['30'].poses)
assert.equal(trace.raw.filter(r=>r.frame!=null).length,report.frames)
for(const [i,row] of trace.raw.entries()){
  assert.equal(row.tick,i+1)
  assert.equal(row.frame,i%4===0?i/4:undefined)
}
for(const r of Object.values(clocks)){
  assert.deepEqual(r.hashes,clocks['30'].hashes)
  assert.equal(r.acquisitionHash,clocks['30'].acquisitionHash)
  assert.equal(r.divergence,null)
  assert.equal(r.firstClockError,null)
}
const [header,...lines]=gunzipSync(read('telemetria.csv.gz')).toString().trim().split('\n')
const fields=header.split(','),cases=new Map()
assert.equal(lines.length,report.ticks)
for(const line of lines){
  const values=line.split(',')
  assert.equal(values.length,fields.length)
  const r=Object.fromEntries(fields.map((k,i)=>[k,values[i]]))
  if(!cases.has(r.case))cases.set(r.case,[])
  const rows=cases.get(r.case)
  assert.equal(Number(r.t),rows.length)
  if(+r.joints)assert.ok(r.owner==='rapier'&&!Number(r.kccSteps)&&!Number(r.adoptions))
  if(+r.adoptions)assert.ok(+rows.at(-1).joints===14&&r.joints==='0'&&r.owner==='kcc')
  rows.push(r)
}
assert.equal(cases.size,22)
const failed=[]
for(const [key,rows] of cases){
  const c=report.cases[key]
  assert.equal(rows.length,plan.ticks)
  const up=rows.filter(r=>r.phase==='rising')
  const peak=r=>Math.max(+r.penetrationM,+r.risePeakM)
  const excess=up.find(r=>peak(r)>plan.maxRiseMm/1000)
  assert.equal(excess?+excess.t:null,c.firstOver,key)
  if(up.length)assert.equal(Math.max(...up.map(peak))*1000,c.peakMm,key)
  const hand=rows.find(r=>+r.adoptions===1)
  assert.equal(hand?+hand.t:null,c.adopted,key)
  const count=rows.filter(r=>hand&&+r.t>+hand.t&&r.owner==='kcc'&&+r.kccSteps===1&&
    +r.joints===0&&r.patrol==='patrol'&&+r.moving>.1).length
  assert.equal(count,c.patrolTicks,key)
  if(!key.startsWith('P-'))continue
  if(c.pass&&key!=='P-morte')assert.ok(hand&&up.length&&!excess&&count>=plan.minPatrolTicks,key)
  if(!c.pass)failed.push(key)
}
assert.equal(get('transferencia.json.gz').length,report.gates.count)
assert.equal(get('reserva-inicial.json').paid.castWitness.actualDelay,plan.delay)
console.log('Checked',trace.raw.length,'route ticks,',lines.length,'encounter ticks,',cases.size,'runs')
if(failed.length)assert.equal(report.accepted,false)
if(!report.accepted){
  console.error('Acceptance blocked:',failed.join(', '))
  process.exitCode=1
}
