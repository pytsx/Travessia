// Strict, paired comparison. All IDs are zero based. The trace records the
// frame *before* the motor update, not the contact after the solver reacted.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
const [base='dist/baseline',prod='dist/current',out='dist/verified']=process.argv.slice(2)
mkdirSync(out,{recursive:true})
const read=p=>JSON.parse(readFileSync(p))
const keys=['maxPen','risePenMm','peakSelf','anchorMm','headPeak','peakEffort']
const cols=['set','index','B_tick','P_tick','B_release','P_release','shoe','B_stage','P_stage','last_unmet',
  'preselection','B_both','B_behind','B_self','B_pair','B_no_extension_forward','B_no_extension_low',
  ...keys.flatMap(k=>['B_'+k,'P_'+k]),'B_assistNms','P_assistNms']
const csv=[cols.join(',')],pairs=[],stats={}
for(const split of ['reference','validation','replication']){
  const before=read(base+'/'+split+'-B.json'),after=read(prod+'/'+split+'-P.json')
  assert.deepEqual(before.map(t=>t.input),after.map(t=>t.input))
  const counts=stats[split]={n:before.length,B:0,P:0,gains:[],lost:[],newReleases:[],noDecision:0,blocked:{},unchanged:0}
  for(const [i,b] of before.entries()){
    const p=after[i],d=b.diagnosis,m=d.missed,h=d.blocked
    const fail=!b.controlled&&!b.decision
    const gate=fail?['solePair','overlap','own','behind','both','gathered'].find(k=>h[k])??'no-window':null
    if(fail){
      counts.noDecision++
      counts.blocked[gate]=(counts.blocked[gate]??0)+1
    }
    counts.B+=Number(!!b.controlled)
    counts.P+=Number(!!p.controlled)
    if(b.controlled&&!p.controlled)counts.lost.push(i)
    if(!b.controlled&&p.controlled)counts.gains.push(i)
    for(const k of keys)assert.ok(p[k]<=b[k]+1e-8,[split,i,k,p[k],b[k]].join(' '))
    if(!b.decision&&p.decision){
      counts.newReleases.push(i)
      assert.ok(fail)
      const trace=JSON.parse(gunzipSync(readFileSync(prod+'/'+split+'-P-'+i+'.json.gz')))
      const release=trace.find(x=>x.tick===p.decision)
      assert.ok(release.shinJam&&release.pinned===p.selected&&release.light===p.selected)
      assert.ok(release.soles.every(s=>s.fixed&&s.loaded&&s.seated))
      pairs.push({split,i,release})
    }else{
      const physical=({diagnosis,...r})=>r
      assert.deepEqual(physical(p),physical(b))
      counts.unchanged++
    }
    if(split==='validation'&&i===22||split==='replication'&&[26,27].includes(i)){
      pairs.push({split,i,firstPin:d.firstPin})
      if(split==='validation')assert.equal(p.decision,null)
    }
    const row=[split,i,b.controlled,p.controlled,b.decision,p.decision,p.selected,b.lastRise?.stage,p.lastRise?.stage,gate,
      d.seen,h.both??0,h.behind??0,h.own??0,h.solePair??0,m.forward??0,m.free??0,...keys.flatMap(k=>[b[k],p[k]]),b.assistTotal,p.assistTotal]
    assert.equal(row.length,cols.length)
    csv.push(row.join(','))
  }
  assert.equal(counts.lost.length,0)
}
assert.equal(csv.length,105)
assert.ok(stats.replication.gains.includes(27))
writeFileSync(out+'/transferencia.csv',csv.join('\n')+'\n')
writeFileSync(out+'/bloqueios.json',JSON.stringify({stats,pairs},null,2)+'\n')
console.log(JSON.stringify(stats,null,2))
