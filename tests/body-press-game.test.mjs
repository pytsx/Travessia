import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {resolve} from 'node:path'
import {Quaternion,Vector3} from 'three'

const limbs=row=>new Set(row.physical.loads.filter(([,ns])=>ns>0).map(([id])=>id))
const soles=row=>{
  const set=limbs(row)
  return set.size===2&&set.has('foot_l')&&set.has('foot_r')
}

test('Aqueronte · real arm load, bilateral transfer, stable adoption and sustained pursuit',()=>{
  const dir=mkdtempSync(resolve('.body-press-'))
  try{
    execFileSync(process.execPath,['tools/physical/game.mjs','campaign'],{
      env:{...process.env,ACTIVE:'1',OUT:dir},stdio:'pipe'
    })
    const {summary:s,rows}=JSON.parse(gunzipSync(readFileSync(resolve(dir,'campaign.json.gz'))))
    assert.deepEqual(s.shots,[12])
    assert.ok(s.damage.some(d=>d.kind==='magia'&&d.before===90&&d.after===54))
    assert.ok(Math.abs(rows[s.hit].acceptedNs-110.56)<1e-5)
    assert.ok(s.strict&&s.fullMm<=4,JSON.stringify(s))
    assert.ok(s.hit<s.rise&&s.rise<s.back)
    const active=rows.slice(s.hit,s.back)
    assert.ok(active.some(r=>r.phase==='falling')&&active.some(r=>r.phase==='resting'))
    for(const row of active){
      assert.equal(row.owner,'rapier')
      assert.equal(row.joints,14)
      assert.equal(row.kcc,0)
      assert.equal(row.control.assistNm,0)
      assert.ok(row.physical.pd.every(([,nm])=>Number.isFinite(nm)&&nm<=161.50001))
    }
    const lift=rows.slice(s.rise,s.back)
    const arm=lift.findIndex(r=>limbs(r).has('hand_l')&&limbs(r).has('hand_r')&&!soles(r))
    const leg=lift.findIndex((r,i)=>i>arm&&limbs(r).has('thigh_r')&&!limbs(r).has('hand_r'))
    const one=lift.findIndex((r,i)=>i>leg&&limbs(r).size===1&&limbs(r).has('foot_r'))
    const extend=lift.findIndex(r=>r.control.stage==='extend')
    assert.ok(arm>=0&&leg>arm&&one>leg&&extend>one)
    // The target emitted at N must have a solved witness at N-1.
    assert.ok(soles(lift[extend-1])&&lift[extend].control.active.grip>0)
    assert.equal(lift.at(-1).phase,'controlled')
    for(const r of lift.slice(-12)){
      assert.ok(soles(r)&&r.margin>=-.02&&r.tilt<.18&&r.spin<2.5&&Math.hypot(...r.velocity)<.16)
    }
    const back=rows[s.back]
    assert.equal(back.owner,'kcc')
    assert.equal(back.kcc,0)
    assert.equal(back.joints,0)
    assert.ok(Math.abs(back.moving-Math.hypot(lift.at(-1).velocity[0],lift.at(-1).velocity[2]))<1e-6)
    const position=r=>new Vector3().fromArray(r.pelvis.at)
    const facing=r=>new Quaternion().fromArray(r.pelvis.q).normalize()
    assert.ok(position(lift.at(-1)).distanceTo(position(back))<1e-5)
    assert.ok(facing(lift.at(-1)).angleTo(facing(back))<1e-5)
    let run=0,longest=0
    for(const row of rows.slice(s.back+1)){
      run=row.kcc===1&&row.owner==='kcc'&&!row.joints&&row.moving>.1?run+1:0
      longest=Math.max(longest,run)
    }
    assert.ok(longest>=120)
  }finally{rmSync(dir,{recursive:true,force:true})}
})
