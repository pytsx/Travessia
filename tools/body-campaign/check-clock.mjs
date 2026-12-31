import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'

const prefix=process.argv[2]??'dist/clock'
const get=name=>JSON.parse(readFileSync(name))
const digest=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex')
const result={}
let base
for(const rate of ['30','60','120','irregular']){
  const root=prefix+'-'+rate
  const {cadence,castOnly,inFrame,hidden,draws,raw,acquired}=get(root+'/clock.json')
  const {samples,paid,witness}=get(root+'/07-dizimo-body.json')
  assert.equal(cadence,rate)
  const guard=raw.filter(r=>r.pose)
  const hit=samples.find(s=>s.receipt?.joints)
  assert.equal(acquired.bodies.length,15)
  assert.equal(raw[acquired.tick-1].shot,hit.tick)
  assert.equal(guard.length,raw.length-guard[0].tick+1)
  assert.equal(paid.cost,12)
  assert.equal(paid.castWitness.actualDelay,0)
  assert.equal(samples.length,1020)
  if(rate!=='irregular')assert.equal(draws,Math.ceil((raw.length+1)*Number(rate)/60)-1)
  const initial={acquired,pose:witness.acquisition.pose,velocity:witness.acquisition.velocity,impulse:witness.acquisition.impulse}
  const keys=['input','player','chapter','section','shot','actor','clock','pose','velocity','contacts','native']
  base??={raw,initial}
  let divergence=null
  for(const [i,row] of raw.entries()){
    assert.equal(row.tick,i+1)
    const fields=keys.filter(k=>!isDeepStrictEqual(row[k],base.raw[i]?.[k]))
    if(fields.length){divergence={tick:i+1,fields};break}
  }
  if(!divergence&&raw.length!==base.raw.length)divergence={tick:raw.length+1,fields:['length']}
  if(!isDeepStrictEqual(initial,base.initial)&&(!divergence||acquired.tick<divergence.tick))
    divergence={tick:Math.min(acquired.tick,base.initial.acquired.tick),fields:['acquisition']}
  const bad=guard.find((r,i)=>Math.abs(r.clock-(i+1)/60)>1e-10)
  if(castOnly){
    assert.ok(inFrame>0)
    if(rate==='irregular')assert.ok(hidden>0)
  }
  result[rate]={castOnly,inFrame,hidden,draws,ticks:raw.length,birth:guard[0].tick,poses:guard.length,acquired:acquired.tick,shot:hit.tick,
    firstClockError:bad?.tick??null,divergence,acquisitionHash:digest(initial),
    hashes:Object.fromEntries(keys.map(k=>[k,digest(raw.map(row=>row[k]))]))}
  console.log(rate,result[rate].ticks,draws,'first divergence',divergence,'clock error',bad?.tick??null)
}
writeFileSync(prefix+'-report.json',JSON.stringify(result,null,2)+'\n')
assert.ok(Object.values(result).every(r=>!r.divergence&&!r.firstClockError))
