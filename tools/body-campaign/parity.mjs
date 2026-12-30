// Compare the individual records, including the common assistance window
// frozen in the published CSV. An equal number of successes isn't parity.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const root=process.argv[2]??'dist/parity'
const code=process.argv[3]??'B'
const [, ...lines]=readFileSync('docs/articulated/apoio/ensaios.csv','utf8').trim().split(/\r?\n/)
let total=0
for(const split of ['reference','validation','replication']){
  const rows=JSON.parse(readFileSync(root+'/'+split+'-'+code+'.json'))
  const base=lines.filter(s=>s.startsWith(split+',')&&s.split(',')[8]===code)
  assert.equal(rows.length,base.length)
  for(const [i,t] of rows.entries()){
    const o=t.input,w=t.decisionForces,p=t.feet,until=+base[i].split(',')[29]
    const row=[split,i,o.pair,Number(!!o.mirror),o.angle,o.percent,o.phase??0,o.slope,code,t.impulseNs,t.firstFall,t.start,
      t.decision,t.selected,w?.foot_l,w?.foot_r,t.extend,t.controlled,t.last,t.finalState,t.marginMm,t.risePenMm,t.maxPen,
      t.peakSelf,t.anchorMm,t.headNs,t.headPeak,t.peakEffort,t.sums[until-t.first],until,t.assistTotal,
      p.foot_l?.upNs,p.foot_r?.upNs,p.foot_l?.tangent,p.foot_r?.tangent]
    assert.equal(row.join(','),base[i],split+' #'+i)
    total++
  }
  console.log(code,split,rows.filter(t=>t.controlled!=null).length,'/',rows.length)
}
assert.equal(total,104)
console.log('Exact rows:',total)
