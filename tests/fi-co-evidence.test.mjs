import test from 'node:test'
import assert from 'node:assert/strict'
import {classify} from '../tools/fi-co/verify.mjs'

// Synthetic boundary checks only. A passing fixture is never a game visit.
function fixture(){
  const summary={shots:[12],damage:[{kind:'magia',amount:36,before:90,after:54}]}
  const rows=Array.from({length:1020},(_,j)=>{
    const dynamic=j>=1&&j<16,feet=j>=4
    const reactions=['l','r'].map(s=>({id:(feet?'foot_':'hand_')+s,ns:1}))
    const supportPatches=reactions.map(r=>({...r,pad:feet,point:{x:r.id.endsWith('_l')?-.1:.1,y:0,z:0},friction:.6,normal:{y:1}}))
    return {j,water:0,id:3,hosts:1,acceptedNs:110.56,actuation:j===1?[[4,'pelvis','applyImpulse',110.56]]:[],
      phase:j===15?'controlled':j===16?'handoff':j>16?'supported':j>1?'rising':'falling',
      joints:dynamic?14:0,owner:dynamic?'rapier':'kcc',probes:+(j===16),kcc:+(j>16),returns:+(j>=16),
      tilt:0,spin:0,penetration:.004,position:[j*.01,0],pelvis:{at:[0,1,0],q:[0,0,0,1]},
      moving:1,center:[0,1,.055],velocity:[0,0,0],control:{assistNm:0},margin:0,comMargin:0,reactions,supportPatches}
  })
  return {summary,rows}
}
test('FI/CO verifier rejects incomplete or assisted receipts, including early penetration and interrupted walking',()=>{
  assert.equal(classify(fixture()).ok,true)
  for(const [expected,mutate] of [
    ['penetration',r=>r[1].penetration=.004000001],
    ['supported-12',r=>r[5].center[2]=.070],
    ['supported-12',r=>r[4].margin=-1e-12],
    ['supported-12',r=>r[15].comMargin=-1e-12],
    ['supported-12',r=>r[7].reactions.push({id:'hand_r',ns:.001})],
    ['supported-12',r=>delete r[8].supportPatches],
    ['hands-to-feet',r=>r.slice(2,4).forEach(a=>a.reactions=[])],
    ['native-return',r=>r[17].probes=1],
    ['native-return',r=>r[16].kcc=1],
    ['external-actuation',r=>r[2].actuation.push([4,'pelvis','applyTorqueImpulse',.0001])],
    ['external-actuation',r=>r[10].actuation.push([4,'pelvis','setTranslation',.1])],
    ['continuous-walk',r=>r.forEach(t=>{if(t.j%120===0)t.moving=0})],
    ['continuous-walk',r=>r.forEach(t=>t.position=[1,0])],
    ['continuity',r=>r[16].pelvis.at[0]=.001],
    ['trace',r=>r.splice(80,1)]
  ]){
    const d=fixture()
    mutate(d.rows)
    assert.ok(classify(d).failures.includes(expected),expected)
  }
})
