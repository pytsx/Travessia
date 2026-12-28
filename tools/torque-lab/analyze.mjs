// Compare fixed-step traces, including rejected cases. No thresholds used by controller.
import {readFileSync as read, writeFileSync as write} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
const json=p=>JSON.parse(read(p))
const game=process.argv[2],a=json('dist/finalbase/current-native-off.json'),b=json('dist/finalqp/qp.json')
const e=json('dist/finalLift/qp.json').map(t=>({...t,mode:'lift'}))
const rows=(name,mode)=>JSON.parse(gunzipSync(read('dist/'+(mode==='qp'?'finalqp':mode==='lift'?'finalLift':'finalbase')+'/'+name+'-'+(mode==='lift'?'qp':mode)+'.json.gz')))
const measures={studio:[],game:[],examples:{},validation:{},scaling:{}}
const sums=a=>a.reduce((s,v)=>s+v,0)
const project=(row,id)=>(row.byId[id]?.[1]??0)*60
const rounded=(k,v)=>typeof v==='number'?Number(v.toPrecision(7)):v
const checks=[0,0,0,0]
let residual=0,maxTau=0,solves=0
const rates={};measures.defer=json('dist/defer/qp.json').map(({name,fall,returned,peakMm,legMm,qp})=>({name,fall,returned,peakMm,legMm,qp}))
const count=r=>r.filter(x=>x.command?.tau).length
function audit(data){
  for(const r of data){
    if(!r.command)continue
    const c=r.command
    rates[c.status]=(rates[c.status]??0)+1
    for(let i=0;i<4;i++)checks[i]=Math.max(checks[i],c.check[i])
    if(!c.tau)continue
    solves++
    residual=Math.max(residual,c.residual)
    maxTau=Math.max(maxTau,...c.tau.map(Math.abs))
  }
}
function feet(r){
  return Object.fromEntries(Object.entries(r.byId).map(([k,[n,y,h,s]])=>[k,
    {normalN:n*60,verticalN:y*60,height:n?h/n:null,tangentSpeed:n?s/n:null}]))
}
function classify(data,ret){
  const swing=data.find(r=>r.command?.swing)?.command.swing
  if(!swing)return null
  const other=Object.keys(data[0].feet).find(k=>k!==swing)
  const t=data.filter(r=>r.command?.swing===swing)
  const start=t[0].feet[swing]
  const stride=r=>Math.hypot(start[0]-r.feet[swing][0],start[2]-r.feet[swing][2])
  let clear=0,peakClear=0
  for(const r of t){
    clear=project(r,swing)===0&&project(r,other)>100?clear+1:0
    peakClear=Math.max(clear,peakClear)
  }
  const last=t.at(-1),post=data.slice(last.tick+1,last.tick+4)
  const held=post.length===3&&post.every(r=>project(r,swing)>100)
  return {swing,peakClear,held,advance:stride(last),success:!ret.fall&&!!ret.returned&&peakClear>=3&&held&&stride(last)>=.06}
}
function aux(data){
  return [0,1].map(k=>sums(data.map(x=>x.aux[k])))
}
function equivalent(a,b,samePolicy=false){
  // tryStep can change a label as soon as the very first frame is read.
  // The underlying physical state must coincide across policies.
  if(samePolicy)assert.equal(a.state,b.state)
  for(const k of ['com','vel','H','feet','byId','K','aux','patch','pen','gap'])assert.deepEqual(a[k],b[k],k)
}
for(const t of [...a,...b,...e]){
  const {rows:data,log}=rows(t.name,t.mode)
  assert.equal(log.length,1000)
  assert.equal(log.at(-1)[5],1)
  audit(data)
  assert.deepEqual(aux(data),t.aux)
  if(['qp','off','lift'].includes(t.mode))assert.equal(sums(t.aux),0)
  if(['qp','lift'].includes(t.mode)){
    // Compare the state after acquisition, before the first torque decision.
    const {rows:other}=rows(t.name,'native')
    equivalent(data[0],other[0])
  }
  const {name,mode,fall,returned,owner,native,land,slipSkin,slipKcc,skinN,peakMm,legMm,net}=t
  measures.studio.push({name,mode,fall,returned,owner,native,land,slipSkin,slipKcc,skinN,peakMm,legMm,
    aux:t.aux,net,qp:count(data),step:classify(data,t)})
  if(name==='push-0-37'&&mode==='qp'){
    measures.examples.step=data.slice(0,19).map(r=>[r.t,...r.feet.foot_r,project(r,'foot_l'),project(r,'foot_r'),r.margin])
  }
  if(name==='push-180-37'&&mode==='lift'){
    const heel=JSON.parse(gunzipSync(read('dist/heel/push-180-37-qp.json.gz'))).rows
    assert.equal(heel.length,data.length)
    for(let i=0;i<data.length;i++)equivalent(heel[i],data[i],true)
    measures.examples.lift=heel.map(r=>[r.t,...r.feet.foot_l,project(r,'foot_l'),project(r,'foot_r'),r.margin,r.skin?.foot_l?.[2]??null])
  }
  if(name==='steps-grip-0.95'&&mode==='current')measures.examples.stairs=feet(data.find(r=>r.t===473))
  if(name==='push--45-48'&&mode==='qp'){
    const variant=JSON.parse(gunzipSync(read('dist/defer/push--45-48-qp.json.gz')))
    const peaks=rs=>({joules:Math.max(...rs.map(r=>r.K)),anchorMm:1000*Math.max(...rs.map(r=>r.gap)),
      penetrationMm:1000*Math.max(...rs.map(r=>r.pen)),solves:count(rs)})
    equivalent(data[0],variant.rows[0])
    measures.examples.protection={qp:peaks(data),defer:peaks(variant.rows)}
  }
}
assert.equal(measures.studio.length,170)
for(const mode of ['native','off','qp'])measures.scaling[mode]=json('dist/scaling-'+mode+'.json')
for(const test of ['drySame','drySeed']){
  let first
  for(const mode of ['current','riseOff','off','qp','lift']){
    const base=game+'/dist/'+mode+'-'+test
    const {proof:{samples:s},errors,requests,launch,scenario}=json(base+'/report.json').physical
    const data=json(base+'/loads.json')
    assert.equal(s.length,1000)
    assert.equal(launch.cost,12)
    assert.equal(launch.projectiles,1)
    assert.equal(s.at(-1).hp,54)
    assert.equal(s.at(-1).receipt.impacts,1)
    assert.equal(errors.length+requests.length,0)
    assert.ok(s.every(x=>x.kcc<=1&&(x.receipt?.owner!=='rapier'||!x.kcc)))
    assert.ok(s.every(x=>x.depth===0))
    if(!first)first=data
    equivalent(first[0],data[0])
    let prefix=0
    while(first[prefix]&&data[prefix]&&JSON.stringify(first[prefix].com)===JSON.stringify(data[prefix].com))prefix++
    if(mode==='riseOff'){
      assert.ok(prefix>=first.findIndex(r=>r.state==='rising'))
    }
    const back=s.find(x=>x.receipt?.returns===1&&x.receipt.owner==='kcc'&&!x.receipt.joints)?.tick??null
    const resumed=back!=null&&s.some(x=>x.tick>back&&x.receipt?.owner==='kcc'&&x.moving>.1)
    const stats={test,mode,seed:scenario.seed,entered:data[0].t,fall:data.find(r=>r.state==='falling')?.t,
      rise:data.find(r=>r.state==='rising')?.t,back,resumed,aux:aux(data),qp:count(data),prefix,
      peakPenMm:Math.max(...data.map(r=>r.pen))*1000,peakGapMm:Math.max(...data.map(r=>r.gap))*1000,
      tangentialMps:sums(data.flatMap(r=>[r.byId.foot_l[3],r.byId.foot_r[3]]))/sums(data.flatMap(r=>[r.byId.foot_l[0],r.byId.foot_r[0]]))}
    if(['qp','off','lift'].includes(mode))assert.equal(sums(stats.aux),0)
    if(mode==='current')assert.ok(resumed)
    if(test==='drySame'&&(mode==='current'||mode==='qp')){
      const shots=json(game+'/dist/movie-'+mode+'-'+test+'/loads.json')
      assert.equal(shots.length,data.length)
      for(let i=0;i<data.length;i++)equivalent(shots[i],data[i],true)
    }
    if(test==='drySame'&&mode==='current')measures.examples.game=feet(data.find(r=>r.t===171))
    measures.game.push(stats)
    audit(data)
  }
}
measures.validation={checks,solves,maxTau,residual,rates,calibration:json('dist/calibration.json')}
write('dist/outcomes.json',JSON.stringify(measures,rounded,2)+'\n')
console.log(measures.validation)
