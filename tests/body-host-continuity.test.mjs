import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {Quaternion,Vector3} from 'three'

test('Aqueronte · first authored pose preserves the accepted world pelvis, without a second move',()=>{
  const out=mkdtempSync(join(tmpdir(),'travessia-pose-'))
  try{
    execFileSync(process.execPath,['tools/fi-co/game.mjs','campaign'],{
      env:{...process.env,OUT:out,NO_ASSIST:'0'},stdio:'pipe'
    })
    const {summary:s,rows}=JSON.parse(gunzipSync(readFileSync(join(out,'campaign.json.gz'))))
    assert.deepEqual(s.shots,[12])
    assert.equal(s.damage[0].amount,36)
    assert.ok(Math.abs(rows[s.hit].acceptedNs-110.56)<1e-5)
    assert.ok(s.hit<s.rise&&s.rise<s.back)
    const before=rows[s.back-1],after=rows[s.back]
    assert.equal(before.phase,'controlled')
    assert.ok(rows.slice(s.hit,s.back).every(r=>r.joints===14&&r.owner==='rapier'&&!r.kcc&&!r.probes))
    assert.equal(rows.reduce((count,r)=>count+r.probes,0),1)
    assert.equal(after.probes,1)
    assert.equal(after.owner,'kcc')
    assert.equal(after.kcc,0)
    assert.equal(after.joints,0)
    const at=r=>new Vector3().fromArray(r.pelvis.at)
    const q=r=>new Quaternion().fromArray(r.pelvis.q).normalize()
    assert.ok(at(before).distanceTo(at(after))<1e-6,'world pelvis moved on handoff')
    assert.ok(q(before).angleTo(q(after))<1e-6,'world pelvis rotated on handoff')
    assert.ok(at(after).distanceTo(at(rows[s.back+1]))<.02,'jump delayed to the next reference')
    let series=0,longest=0
    for(const r of rows.slice(s.back+1)){
      series=r.kcc===1&&r.owner==='kcc'&&r.moving>.1&&!r.joints?series+1:0
      longest=Math.max(longest,series)
    }
    assert.ok(longest>=120)
  }finally{rmSync(out,{recursive:true,force:true})}
})
