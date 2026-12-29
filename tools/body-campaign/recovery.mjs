// Run after campaign.mjs on both builds. All impulses below are integrals,
// never the requested motor torque. The contact point speed is not friction.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
const read=p=>JSON.parse(readFileSync('dist/'+p+'.json'))
const load=p=>JSON.parse(gunzipSync(readFileSync('dist/'+p+'/loads.json.gz')))
const pair=(key,a,b)=>[a,b].map(dir=>take(dir+'/'+key))
const sum=(a,f)=>a.reduce((s,v)=>s+f(v),0)
const max=(a,f)=>Math.max(...a.map(f))
const p99=a=>a.sort((x,y)=>x-y)[Math.ceil(a.length*.99)-1]??null
const ns=(r,...roles)=>sum(r.patches,p=>roles.includes(p.role)?p.ns:0)
function footTravel(a){
  const travel={}
  for(const {patches} of a){
    const loaded=patches.filter(p=>p.role==='sole'&&p.normal.y>=.55&&p.ns>0)
    for(const id of new Set(loaded.map(p=>p.id))){
      const pad=loaded.filter(p=>p.id===id)
      const t=travel[id]??={ticks:0,mm:0,ns:0}
      const total=sum(pad,p=>p.ns*p.normal.y)
      t.ticks++
      t.mm+=sum(pad,p=>p.slip*p.ns*p.normal.y)/total*1000/60
      t.ns+=total
    }
  }
  return travel
}
function take(k){
  const {setup,result,summary,errors,requests}=read(k+'/game')
  const a=load(k).filter(r=>r.id===setup.id+1)
  const {rows}=result
  assert.deepEqual(errors,[])
  assert.deepEqual(requests,[])
  assert.ok(setup.pilot&&!setup.preview&&!setup.free&&setup.paid===12&&summary.wet===0)
  assert.equal(summary.hp,setup.hp-36)
  assert.ok(result.checkpoints.length&&a.length>0)
  assert.ok(rows.every(r=>r.kcc<=1&&(!r.joints||r.owner==='rapier'&&r.joints===14&&!r.kcc)))
  assert.ok(a.every(r=>Number.isFinite(r.legMm)), 'Missing calibrated leg witness')
  const impulses=a.flatMap(r=>r.impulses),impact=impulses.filter(p=>p.origin==='impact')
  assert.equal(impact.length,1)
  assert.equal(a.length,rows.filter(r=>r.joints===14).length)
  const auxiliary=sum(impulses,p=>Math.hypot(...p.direct))
  const foot=a.flatMap(r=>r.patches.filter(p=>p.role==='sole'))
  const supported=foot.filter(p=>p.normal.y>=.55&&p.ns>0)
  const drift=a.flatMap(r=>Object.values(r.skin).flatMap(v=>v?.slip==null?[]:[v.slip*1000]))
  const rock=result.nearestStep
  const actual=a.flatMap(r=>r.patches.filter(({obstacle:o})=>o&&rock&&
    Math.hypot(o.x-rock.x,o.z-rock.z)<.0001&&Math.abs(o.h-rock.stepHeight)<.0001))
  const roles=['sole','palm','elbow','head']
  return {setup,summary,stance:rows.find(r=>r.j===summary.first-1)?.moving,
    impact:Math.hypot(...impact[0].linear),auxiliary,headPeak:max(a,f=>ns(f,'head')),
    total:Object.fromEntries(roles.map(k=>[k,sum(a,r=>ns(r,k))])),
    maxLeg:max(a,r=>r.legMm),legTicks:a.filter(r=>r.legMm>0).length,
    anchor:max(a,r=>r.gap)*1000,penetration:max(a,r=>r.pen)*1000,kinetic:max(a,r=>r.kinetic),
    footTravel:footTravel(a),contactSpeed99:p99(supported.map(p=>p.slip)),skinPairs:drift.length,skin99:p99(drift),
    firstArm:a.findIndex(r=>ns(r,'palm','elbow')>0),
    firstHead:a.findIndex(r=>ns(r,'head')>0),
    pivot:a.findIndex((r,i)=>i>2&&new Set(r.patches.filter(p=>p.role==='sole'&&p.normal.y>=.55&&p.ns>0).map(p=>p.id)).size===2),
    recruited:a.findIndex(r=>r.active),hpEnd:rows.at(-1).hp,
    step:{...rock,contacts:actual.length,total:sum(actual,p=>p.ns),
      elbowUp:sum(actual,p=>p.role==='elbow'&&p.normal.y>=.55?p.ns*p.normal.y:0),ids:[...new Set(actual.map(p=>p.id))]}}
}
function compare(a,b){
  assert.deepEqual(a.setup,b.setup)
  assert.equal(a.summary.first,b.summary.first)
  assert.equal(a.impact,b.impact)
  assert.ok(Math.abs(b.impact-110.56)<1e-4)
  assert.equal(a.stance,b.stance)
  assert.ok(b.summary.walk>b.summary.back&&b.summary.back>b.summary.first)
  assert.ok(b.summary.walk<=a.summary.walk&&b.auxiliary<=a.auxiliary)
  assert.ok(b.maxLeg<=a.maxLeg)
  const drift=x=>sum(Object.values(x.footTravel),v=>v.mm)
  assert.ok(drift(b)<=drift(a))
}
const report={}
for(const key of ['front','flank','back']){
  const [a,b]=pair(key,'c2/FilmP','c2/FilmB')
  const native=take('c2/N/'+key)
  compare(a,b)
  compare(native,b)
  assert.ok(a.summary.active&&b.summary.walk<a.summary.walk)
  assert.ok(b.maxLeg===0&&b.stance>0)
  assert.ok(b.total.head<a.total.head&&b.total.head<=native.total.head)
  assert.ok(b.headPeak<=native.headPeak&&b.penetration<=native.penetration)
  if(key==='front'){
    assert.ok(b.recruited>0&&b.recruited<b.firstArm&&b.firstArm<b.firstHead)
    assert.ok(b.summary.active&&b.headPeak<=a.headPeak&&b.penetration<=a.penetration)
  }else{
    assert.ok(a.pivot>0&&a.pivot<a.recruited)
    assert.equal(b.summary.active,0)
    // Require the established physical trajectory, not just a pass count.
    const trajectory=k=>load(k+'/'+key).filter(r=>r.id===b.setup.id+1)
      .map(({center,velocity,angular,axes,impulses,kinetic,patches,pen,gap,legMm})=>
        [center,velocity,angular,axes,impulses,kinetic,patches,pen,gap,legMm])
    assert.deepEqual(trajectory('c2/FilmB'),trajectory('c2/N'))
  }
  report[key]={native,a,b}
}
{
  const [a,b]=pair('left','c2/extraP','c2/extraB')
  compare(a,b)
  assert.deepEqual(a,b)
  assert.ok(b.step.elbowUp>0&&b.step.contacts>0&&b.step.total>0&&b.step.ids.includes('lowerarm_l'))
  report.rockContact={a,b}
}
// No claim of recovery at the lip. Repeat the same input and
// compare before death and also after a successful player retreat.
for(const key of ['rim','rock','edge','off']){
  const select=dir=>{
    const path='c2/'+dir+'/'+key
    const {setup,summary,result,errors,requests}=read(path+'/game')
    const frames=load(path).filter(f=>f.id===setup.id+1)
    const step=result.nearestStep
    const contacts=frames.flatMap(f=>f.patches.filter(({obstacle:o})=>o&&
      Math.hypot(o.x-step.x,o.z-step.z)<.0001&&Math.abs(o.h-step.stepHeight)<.0001))
    assert.ok(!errors.length&&!requests.length&&!summary.wet&&setup.paid===12&&setup.hp-summary.hp===36)
    assert.ok(result.rows.every(r=>r.kcc<=1&&(!r.joints||!r.kcc)))
    assert.equal(frames.flatMap(f=>f.impulses).filter(i=>i.origin==='impact').length,1)
    return {setup,summary,peakLeg:max(frames,r=>r.legMm),pen:max(frames,r=>r.pen)*1000,
      contacts:contacts.length,total:sum(contacts,p=>p.ns),hp:result.rows.at(-1).hp,
      death:result.rows.find(r=>r.hp<=0)?.j,stage:result.rows.at(-1).stage}
  }
  const a=select('rockP'),b=select('rockB')
  assert.deepEqual(a,b)
  if(key==='rock'||key==='rim')assert.ok(b.contacts>0&&b.total>0)
  if(key==='rock')assert.ok(b.hp>0)
  report[key]={a,b}
}
for(const key of ['step','low','leave']){
  const [a,b]=pair(key,'c2/rockP','c2/rockB')
  compare(a,b)
  if(key==='leave'){
    for(const r of [a,b])assert.ok(r.summary.patrol>r.summary.back)
  }else{
    assert.ok(b.step.stepHeight>0&&b.step.clearance<1.5)
  }
  report[key]={a,b}
}
const headAndLeg=(dir,name)=>{
  const {result:r,trace}=JSON.parse(gunzipSync(readFileSync('dist/'+dir+'/integrated-'+name+'.json.gz')))
  return {leg:r.leg,assist:r.assist,back:r.back,slip99:r.slip99,headPeak:max(trace,t=>ns(t,'head')),
    head:sum(trace,t=>ns(t,'head')),penetration:r.pen,anchor:r.gap}
}
const old=read('before')
assert.equal(old.length,46)
assert.equal(old.filter(r=>r.returns).length,31)
assert.deepEqual(read('c2/after'),old)
report.regression={}
for(const [k,n] of [['reference',31],['series',21],['extra',12]]){
  const a=read(k+'-B/body'),b=read('c2/G/'+k+'/body')
  assert.equal(b.length,n)
  assert.deepEqual(a.map(r=>[r.name,r.commands]),b.map(r=>[r.name,r.commands]))
  assert.ok(b.every(r=>r.back!==null))
  if(k==='series')assert.ok(b.filter(r=>r.fall===null).length>=2)
  const same=r=>[r.changes,r.assist,r.pen,r.leg,r.gap,r.slip99,r.origins]
  for(let i=0;i<n;i++)if(b[i].name!=='rearSide')assert.deepEqual(same(a[i]),same(b[i]))
  const summary=rows=>({returns:rows.filter(r=>r.back!==null).length,leg:max(rows,r=>r.leg),
    anchor:max(rows,r=>r.gap),penetration:max(rows,r=>r.pen),assist:sum(rows,r=>r.assist)})
  report.regression[k]={a:summary(a),b:summary(b)}
}
const a=headAndLeg('extra-B','rearSide'),b=headAndLeg('c2/G/extra','rearSide')
assert.ok(b.leg<2.863&&b.leg<a.leg&&b.assist<a.assist&&b.back<a.back&&b.headPeak<=a.headPeak)
assert.ok(report.regression.extra.b.leg<=max(read('extra-A/body'),r=>r.leg))
report.rearSide={a,b}
report.dry={}
for(const key of ['drySame','drySeed','lateDrySame','published']){
  const [a,b]=['real','c2/dry'].map(root=>{
    const file=root+'/'+key+'/'
    const {samples}=key==='published'?read(file+'07-dizimo-body'):read(file+'report').physical.proof
    const acquired=samples.filter(r=>r.receipt?.owner==='rapier')
    assert.ok(acquired.length&&acquired.every(r=>r.receipt.joints===14&&!r.kcc))
    assert.equal(max(acquired,r=>r.receipt.impacts),1)
    const back=samples.findIndex(r=>r.receipt?.returns===1&&r.receipt.owner==='kcc'&&!r.receipt.joints)
    const walk=samples.findIndex((r,i)=>i>back&&r.moving>.1&&r.receipt?.owner==='kcc')
    assert.ok(back>0&&walk>back)
    return {back,walk,active:acquired.filter(r=>r.receipt.armActive).length}
  })
  assert.deepEqual(a,b)
  report.dry[key]=b
}
writeFileSync('dist/c2/comparison.json',JSON.stringify(report,null,2))
console.log('Campaign and Studio checks passed')
