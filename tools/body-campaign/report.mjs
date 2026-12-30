// Run only after batch.mjs has written ABCDEF, with all failures intact.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {validation,reference} from './conditions.mjs'
import {replication} from './replication.mjs'
const out=process.argv[2]??'dist/support'
const dest=process.argv[3]??'docs/articulated/apoio'
mkdirSync(dest,{recursive:true})
const success=t=>Number(t.controlled!=null)
const avg=vs=>vs.reduce((s,v)=>s+v,0)/vs.length
function paired(rows,k){
  // Exact percentile bootstrap over whole two-orientation scenarios.
  // Preserve within-pair dependence. This only describes the frozen grid,
  // not a CI for new guards, random map seeds or human plausibility.
  const groups=new Map()
  let gained=0,lost=0
  for(const r of rows){
    const d=success(r.F)-success(r[k])
    if(d>0)gained++
    if(d<0)lost++
    const i=r.input.pair
    groups.set(i,(groups.get(i)??0)+d)
  }
  assert.equal(groups.size*2,rows.length)
  for(const pair of groups.keys()){
    const orientations=rows.filter(x=>x.input.pair===pair).map(x=>x.input.mirror)
    assert.deepEqual(orientations,[false,true])
  }
  let dist=new Map([[0,1]])
  for(let j=0;j<groups.size;j++){
    const next=new Map()
    for(const [d,p] of dist)for(const v of groups.values())
      next.set(d+v,(next.get(d+v)??0)+p/groups.size)
    dist=next
  }
  function quantile(p){
    for(const [n,mass] of [...dist].sort((a,b)=>a[0]-b[0])){
      if((p-=mass)<=0)return n/rows.length
    }
  }
  return {gained,lost,delta:(gained-lost)/rows.length,paired95:[quantile(.025),quantile(.975)]}
}
const result={}
const csv=['set,index,pair,mirror,angle_deg,percent,phase,slope_deg,strategy,impulse_Ns,fall,start,decision,selected,left_N,right_N,extend,controlled,end,state,margin_mm,risePen_mm,maxPen_mm,dominantSelf_mm,anchor_mm,head_Ns,peakHead_Ns,peakDemand_Nm,assistCommon_Nms,until,assistTotal_Nms,leftUp_Ns,rightUp_Ns,leftSlip_m_s,rightSlip_m_s']
for(const [split,expected] of Object.entries({reference,validation,replication})){
  const rows=JSON.parse(readFileSync(out+'/'+split+'.json'))
  assert.deepEqual(rows.map(r=>r.input),JSON.parse(JSON.stringify(expected)))
  const summary=result[split]={}
  for(const k of split==='replication'?'ABF':'ABCDEF'){
    const v=rows.map(r=>({...r[k],input:r.input}))
    const mean=name=>avg(v.map(t=>t[name]))
    const max=name=>Math.max(...v.map(t=>t[name]))
    const positive=v.filter(success)
    summary[k]={n:v.length,stable:positive.length,mirror:positive.filter(t=>t.input.mirror).length,
      left:v.filter(t=>t.selected==='foot_l').length,right:v.filter(t=>t.selected==='foot_r').length,
      meanRiseTicks:positive.length?avg(positive.map(t=>t.controlled-t.start)):null,
      meanAssist:mean('assistTotal'),meanCommon:mean('assistCommon'),meanSelf:mean('peakSelf'),
      worstSelf:max('peakSelf'),worstPen:max('maxPen'),worstAnchor:max('anchorMm'),
      peakHeadNs:max('headPeak'),meanHeadNs:mean('headNs'),peakRequestNm:max('peakEffort'),
      failedStages:v.filter(t=>!success(t)).reduce((out,t)=>{
        const key=t.lastRise?.stage??'no-rise'
        out[key]=(out[key]??0)+1
        return out
      },{}),
      ...(split!=='reference'&&k!=='F'?{Fminus:paired(rows,k)}:{})}
    for(const [i,t] of v.entries()){
      const o=t.input,w=t.decisionForces,p=t.feet
      const line=[split,i,o.pair,Number(!!o.mirror),o.angle,o.percent,o.phase??0,o.slope,k,t.impulseNs,t.firstFall,t.start,t.decision,t.selected,w?.foot_l,w?.foot_r,t.extend,t.controlled,t.last,t.finalState,t.marginMm,t.risePenMm,t.maxPen,t.peakSelf,t.anchorMm,t.headNs,t.headPeak,t.peakEffort,t.assistCommon,rows[i].until,t.assistTotal,p.foot_l?.upNs,p.foot_r?.upNs,p.foot_l?.tangent,p.foot_r?.tangent]
      assert.equal(line.length,csv[0].split(',').length)
      csv.push(line.join(','))
    }
  }
}
writeFileSync(dest+'/ensaios.csv',csv.join('\n')+'\n')
writeFileSync(dest+'/resumo.json',JSON.stringify(result,null,2)+'\n')
console.table(result.validation)
