import {spawn} from 'node:child_process'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const [split='reference',codes='ABCDE',out='dist/support']=process.argv.slice(2)
assert.ok(['reference','validation','replication'].includes(split))
const run=code=>new Promise((ok,fail)=>{
  const child=spawn(process.execPath,['tools/body-campaign/matrix.mjs',code,split,out],{stdio:'inherit',windowsHide:true})
  child.on('error',fail)
  child.on('close',c=>c?fail(Error('policy '+code+' exited '+c)):ok())
})
const jobs=[...codes]
async function worker(){while(jobs.length)await run(jobs.shift())}
if(!process.argv.includes('--combine'))await Promise.all(Array.from({length:Math.min(4,jobs.length)},worker))
const data=Object.fromEntries([...codes].map(k=>[k,JSON.parse(readFileSync(out+'/'+split+'-'+k+'.json'))]))
const rows=data[codes[0]].map(({input},i)=>{
  const until=Math.min(...Object.values(data).map(x=>x[i].last))
  const row={input,until}
  for(const [k,v] of Object.entries(data)){
    const {sums,input:actual,first,...result}=v[i]
    assert.deepEqual(actual,input)
    row[k]={...result,assistCommon:sums[until-first]}
    assert.ok(Number.isFinite(row[k].assistCommon))
  }
  if(row.B)for(const k of ['C','D','E'])if(row[k]){
    assert.equal(row[k].decision,row.B.decision)
    assert.deepEqual(row[k].decisionForces,row.B.decisionForces)
  }
  return row
})
if(split==='reference'&&codes.startsWith('ABCDE')){
  for(const [k,n] of Object.entries({A:3,B:18,C:3,D:2,E:19}))
    assert.equal(rows.filter(r=>r[k].controlled!=null).length,n,k)
}
writeFileSync(out+'/'+split+'.json',JSON.stringify(rows))
