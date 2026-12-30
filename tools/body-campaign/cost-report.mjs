import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
const dest=process.argv[2]??'docs/articulated/apoio'
mkdirSync(dest,{recursive:true})
const paired=JSON.parse(execFileSync(process.execPath,['tools/body-campaign/percentiles.mjs',
  '-','-','dist/body-campaign/paired-physics.json'],{windowsHide:true})).runs[0]
const stats={paired}
for(const mode of ['tick','draw']){
  const {browser,result}=JSON.parse(readFileSync('dist/game-cost-'+mode+'.json'))
  assert.deepEqual(result.map(r=>r.count),[1,8,32])
  for(const r of result){
    assert.equal(r.peak,Math.min(8,r.count))
    assert.equal(r.peakResident,r.count)
    assert.equal(r.maxWorlds,1)
    assert.equal(r.released,true)
    assert.equal(r.raw.length,120)
    if(r.count>8)assert.ok(r.blocked.includes('native-body-capacity'))
  }
  stats[mode]={browser,result:result.map(({raw,calls,...rest})=>({...rest,n:raw.length}))}
}
writeFileSync(dest+'/custo.json',JSON.stringify(stats,null,2)+'\n')
