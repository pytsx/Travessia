// Derive compact tables from unrounded per-tick receipts. Keep KCC separate.
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
const read=p=>JSON.parse(p.endsWith('.gz')?gunzipSync(readFileSync(p)):readFileSync(p))
const zero=()=>({vector:[0,0,0],total:0})
function accumulate(acc,v){
  for(let i=0;i<3;i++)acc.vector[i]+=v[i]
  acc.total+=Math.hypot(...v)
}
const abs=v=>Math.hypot(v.x,v.y,v.z)
function measure(rows){
  const sources={},parts={},aggregate={external:{},auxiliary:{}}
  let loaded=0,unverified=0,mixed=0,commands=0,cooperative=0,maxK=0,maxH=0
  let head=null,head5=0
  for(const [i,r] of rows.entries()){
    assert.equal(new Set(r.axes.map(a=>a.id+'/'+a.i)).size,r.axes.length)
    commands+=r.axes.length
    maxK=Math.max(maxK,r.kinetic)
    maxH=Math.max(maxH,abs(r.angular))
    for(const p of r.impulses){
      const origin=sources[p.origin]??={count:0}
      origin.count++
      const group=p.origin==='impact'?aggregate.external:aggregate.auxiliary
      for(const k of ['linear','angular','direct']){
        accumulate(origin[k]??=zero(),p[k])
        accumulate(group[k]??=zero(),p[k])
      }
    }
    const loads=new Map(),planes=new Map()
    let sole=false,several=false
    for(const p of r.patches){
      const part=parts[p.id]??={role:p.role,ticks:0,normalNs:0,verticalNs:0,peakNormalN:0,first:r.t??r.tick}
      part.normalNs+=p.ns
      part.verticalNs+=p.ns*p.normal.y
      loads.set(p.id,(loads.get(p.id)??0)+p.normalN)
      if(p.role==='head'){
        head??=i
        if(i<head+5)head5+=p.ns
      }
      if(p.role==='sole'&&p.normal.y>0){
        sole=true
        const prev=planes.get(p.id),n=p.normal
        if(prev&&prev.x*n.x+prev.y*n.y+prev.z*n.z<.999)several=true
        planes.set(p.id,n)
      }
    }
    for(const [id,f] of loads){
      parts[id].ticks++
      parts[id].peakNormalN=Math.max(parts[id].peakNormalN,f)
    }
    if(sole)loaded++
    if(sole&&!r.support)unverified++
    if(several)mixed++
    if(sole&&r.axes.some(a=>a.share>0)&&r.state!=='falling')cooperative++
  }
  const intervention=rows.filter(r=>r.axes.some(a=>a.share>0)).length
  const headTicks=rows.filter(r=>r.patches.some(p=>p.role==='head')).length
  return {intervention,headTicks,commands,loaded,unverified,mixed,cooperative,maxK,maxH,head5:head===null?null:head5,parts,sources,aggregate}
}
const summary={},episodes=[],game=[]
for(const group of ['series','prior','reserve','confirmed','extra','blind','anomaly','deferred','reference','side46','side21','side12']){
  const dir='dist/'+group+'/'
  if(!existsSync(dir+'body.json'))continue
  for(const s of read(dir+'body.json')){
    if(group==='reference'&&s.mode!=='observe')continue
    const {trace,result}=read(dir+s.mode+'-'+s.name+'.json.gz')
    assert.deepEqual(result,s)
    const m=measure(trace)
    const agg=summary[group+'/'+s.mode]??={takes:0,physical:0,falls:0,returns:0,noReturn:0,commands:0,intervention:0,headTicks:0,head5:0,
      loaded:0,unverified:0,mixed:0,direct:0,maxGap:0,maxPen:0,maxLeg:0,maxK:0,maxSlip99:0,zeroPD:0}
    agg.takes++
    agg.physical+=Number(!!s.n)
    agg.falls+=Number(s.fall!==null)
    agg.returns+=Number(s.back!==null)
    agg.noReturn+=Number(s.n>0&&s.back===null)
    for(const k of ['commands','loaded','unverified','mixed','intervention','headTicks','head5'])agg[k]+=m[k]
    agg.direct+=s.assist
    agg.zeroPD+=s.passive
    for(const [k,v] of Object.entries({maxGap:s.gap,maxPen:s.pen,maxLeg:s.leg,maxK:s.energy,maxSlip99:s.slip99}))
      agg[k]=Math.max(agg[k],v??0)
    episodes.push({group,...s,...m,commands:s.commands,axisCommands:m.commands})
  }
}
for(const scene of ['drySame','drySeed','lateDrySame','published']){
  let baseline
  for(const mode of ['plain','observe','confirmed','integrated']){
    const dir='dist/combat/'+mode+'-'+scene+'/'
    const path=dir+(scene.toLowerCase().includes('dry')?'report.json':'07-dizimo-body.json')
    if(!existsSync(path))continue
    const file=read(path),proof=file.physical?.proof??file,s=proof.samples
    const rows=read(dir+'loads.json')
    const witness=s.map(t=>[t.tick,t.actor??t.pos,t.yaw,t.hp,t.kcc,t.receipt?.owner,t.receipt?.joints,t.receipt?.returns])
    if(mode==='plain')baseline=witness
    if(mode==='observe'&&baseline)assert.deepEqual(witness,baseline)
    if(mode!=='plain'){
      assert.ok(rows.length&&rows.flatMap(r=>r.impulses).filter(i=>i.origin==='impact').length===1)
      assert.ok(s.every(t=>t.depth===0&&!(t.receipt?.owner==='rapier'&&t.kcc)))
    }
    const back=s.find(t=>t.receipt?.owner==='kcc'&&t.receipt.returns===1)?.tick??null
    game.push({scene,mode,ticks:s.length,hp:s.at(-1).hp,depth:Math.max(...s.map(t=>t.depth)),
      physical:s.filter(t=>t.receipt?.owner==='rapier').length,back,
      resumed:back===null?null:s.find(t=>t.tick>back&&t.moving>.1)?.tick??null,
      overlaps:s.filter(t=>t.receipt?.owner==='rapier'&&t.kcc).length,
      adoptions:s.reduce((a,r)=>a+(r.adoption?.accepted??0),0),...measure(rows)})
  }
}
// A compact, versionable subset of the receipts. Full precision remains
// in report.json and the per-tick data. No acceptance flag from counts.
const slices=episodes.filter(s=>['series','side21','extra','side12'].includes(s.group)
  &&['observe','integrated'].includes(s.mode)
  &&['oblique','obliqueHard','right','rearSide','strong','riser','crossSteps','left','diagonal','shoulderSide','walkingSide'].includes(s.name))
  .map(({name,mode,fall,back,hand,head,head5,headTicks,assist,gap,pen,leg,energy,slip99,intervention})=>
    ({name,mode,fall,back,hand,head,head5,headTicks,assist,gap,pen,leg,energy,slip99,intervention}))
const combats=game.filter(t=>['observe','integrated'].includes(t.mode))
  .map(({scene,mode,depth,hp,physical,back,resumed,overlaps,adoptions,aggregate,intervention})=>
    ({scene,mode,depth,hp,physical,back,resumed,overlaps,adoptions,intervention,direct:aggregate.auxiliary.direct?.total}))
const brief={summary,slices,combats}
writeFileSync('dist/brief.json',JSON.stringify(brief,(_,v)=>typeof v==='number'?+v.toFixed(4):v,2)+'\n')
const output={summary,episodes,game}
writeFileSync('dist/report.json',JSON.stringify(output,null,2))
for(const [k,a] of Object.entries(summary))console.log(k,...Object.values(a).map(v=>+v.toFixed(3)))
for(const a of game)console.log(a.scene,a.mode,a.hp,a.depth,a.physical,a.back,a.resumed,a.overlaps,a.adoptions,a.aggregate.auxiliary.direct?.total.toFixed(2))
