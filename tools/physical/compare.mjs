import {readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const dir=process.env.OUT??'dist/physical'
const read=p=>JSON.parse(p.endsWith('.gz')?gunzipSync(readFileSync(p)):readFileSync(p))
const count=(a,f)=>a.filter(f).length
const round=n=>Math.round(n*1000)/1000
const aggregates={}
for(const variant of ['A','B2','B3','B4','B']){
  const base=dir+'/panel/'+variant
  if(!existsSync(base))continue
  const all=read(base+'/summary.json')
  assert.equal(all.length,60)
  const dynamic=all.filter(m=>m.hit!=null)
  const stride=dynamic.filter(m=>m.name.startsWith('stride-'))
  const game=dir+'/game/'+variant
  const visits=readdirSync(game).filter(x=>x.endsWith('.json.gz')).sort().map(file=>read(game+'/'+file))
  assert.equal(visits.length,9)
  const cadences=all.flatMap(m=>m.cadence??[])
  assert.ok(cadences.every(c=>c.match))
  assert.equal(count(all,m=>m.overlap),0)
  const peak=dynamic.reduce((a,b)=>a.peakMm>b.peakMm?a:b)
  const perGame=visits.map(({summary:m,rows})=>{
    const native=rows.filter(r=>r.joints)
    const after=rows.filter(t=>t.j>m.back)
    let consecutive=0,walk=0
    for(const t of after){
      consecutive=t.owner==='kcc'&&t.moving>.1&&t.kcc===1?consecutive+1:0
      walk=Math.max(walk,consecutive)
    }
    const data=native.filter(t=>t.physical)
    const loads=re=>data.filter(t=>t.physical.loads.some(p=>re.test(p[0]))).length
    return {name:m.name,seed:m.seed,hit:m.hit,back:m.back??null,walk,strict:m.strict,mm:round(m.fullMm),
      maxHosts:Math.max(...rows.map(t=>t.hosts??0)),overlap:count(rows,t=>t.joints&&t.kcc),
      attemptPeak:m.mm==null?null:round(m.mm),
      ...(data.length?{head:loads(/^neck/),arm:loads(/^(hand|lowerarm)/),sole:loads(/^foot/),
        peakPD:round(Math.max(...data.flatMap(t=>t.physical.pd.map(p=>p[1]))))}:{})}
  })
  const returns=dynamic.filter(t=>t.back!=null)
  aggregates[variant]={
    takes:all.length,dynamic:dynamic.length,returns:returns.length,falls:count(dynamic,m=>m.fall!=null),
    fromGround:count(returns,m=>m.rise!=null),prevented:count(returns,m=>m.fall==null),
    within4:count(dynamic,m=>m.peakMm<=4),returnsWithin4:count(returns,m=>m.peakMm<=4),
    stride:count(stride,m=>m.back!=null),stairs:count(dynamic,m=>m.back!=null&&m.name.startsWith('ledge-')),
    arms:count(dynamic,m=>m.hands),legs:count(dynamic,m=>m.knee),soles:count(dynamic,m=>m.sole),
    head:count(dynamic,m=>m.head),headTicks:dynamic.reduce((n,t)=>n+t.head,0),replans:count(dynamic,m=>m.replans),
    peak:[peak.name,round(peak.peakMm),peak.peakTick,peak.pair.a,peak.pair.b],
    gapMm:round(Math.max(...dynamic.map(t=>t.gapMm))),peakPD:round(Math.max(...dynamic.map(t=>t.maxPD))),
    peakRiseAssist:round(Math.max(...dynamic.map(t=>t.assistNm))),
    maxJumpMm:Math.max(...returns.map(t=>t.jumpMm)),maxRotationRad:Math.max(...returns.map(t=>t.yawJump)),
    maxVelocityChange:Math.max(...returns.map(t=>t.speedJump)),cadenceComparisons:cadences.length,
    campaign:{returns:count(perGame,m=>m.back!=null),strict:count(perGame,m=>m.strict),
      continued:count(perGame,m=>m.walk>=120),peak:Math.max(...perGame.map(m=>m.mm)),visits:perGame},
  }
}
const keys=['A','B']
const cohort=keys.map(k=>read(dir+'/unseen/'+k+'/summary.json'))
assert.ok(cohort.every(a=>a.length===6))
const cadence={}
for(const k of keys){
  const reference=read(dir+'/cadence/60/drySame/'+k+'/trace.json').rows
  const results=[30,60,144].map(fps=>{
    const {rows,frames,errors,requests}=read(dir+'/cadence/'+fps+'/drySame/'+k+'/trace.json')
    assert.equal(errors.length+requests.length,0)
    const physical=rows.map(({ms,...r})=>r)
    const changes=new Set()
    let first,poseMax=0,mismatchedDynamic=0
    for(const [i,r] of rows.entries()){
      const base=reference[i]
      for(const key of new Set([...Object.keys(base),...Object.keys(r)])){
        if(key==='ms'||JSON.stringify(r[key])===JSON.stringify(base[key]))continue
        first??=i
        changes.add(key)
        if(r.joints||base.joints)mismatchedDynamic++
      }
      if(r.position&&base.position)poseMax=Math.max(poseMax,1000*Math.hypot(...r.position.map((v,j)=>v-base.position[j])))
    }
    return {fps,frames,first,changes:[...changes],poseMm:round(poseMax),mismatchedDynamic,digest:createHash('sha256').update(JSON.stringify(physical)).digest('hex'),
      hit:rows.find(r=>r.joints)?.tick,back:rows.find(r=>r.returns)?.tick??null,peak:round(1000*Math.max(...rows.map(t=>t.peak??0)))}
  })
  cadence[k]={equal:new Set(results.map(t=>t.digest)).size===1,results}
}
const costs=read(dir+'/cost.json')
const timing={}
for(const [name,pair] of Object.entries(costs.byCase)){
  timing[name]=keys.map(k=>{
    const a=pair[k]
    const q=p=>round(a[Math.floor((a.length-1)*p)])
    return {k,count:a.length,p50:q(.5),p95:q(.95)}
  })
}
const browser=keys.map(k=>{
  const {rows,errors,requests,shot,every}=read(dir+'/browser/drySeed/'+k+'/trace.json')
  assert.equal(errors.length+requests.length,0)
  return {k,shot,every,hit:rows.find(r=>r.joints)?.tick,back:rows.find(r=>r.returns)?.tick??null,
    maxMm:round(1000*Math.max(...rows.map(r=>r.peak??0))),maxMoveOrProbe:Math.max(...rows.map(r=>r.moves+r.probes)),
    overlap:count(rows,r=>r.moves&&r.joints)}
})
writeFileSync(dir+'/results.json',JSON.stringify({aggregates,cadence,browser,timing,
  holdout:cohort.map(a=>({n:a.length,returns:count(a,m=>m.back!=null),within4:count(a,m=>m.peakMm<=4)}))},null,2))
