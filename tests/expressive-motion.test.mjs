import test from 'node:test'
import assert from 'node:assert/strict'
import {measure} from './natural-metrics.mjs'
import {falling} from './fall-metrics.mjs'
import {actor} from './body-rig.mjs'
import {humanoidBody,protectiveBody,validateBody} from '../engine/src/articulation/public.js'
import {compileBodyRecipe} from '../engine/src/body-catalog.js'

test('a body score remains classic unless it explicitly selects the study',()=>{
  const score={version:'1.0.0',steps:[{action:'point'}]}
  assert.equal(compileBodyRecipe(score).style,undefined)
  assert.throws(()=>compileBodyRecipe({...score,style:'other'}))
  const {rig}=actor('man')
  const original=humanoidBody(rig),snapshot=structuredClone(original)
  const mapped=protectiveBody(original)
  assert.deepEqual(original,snapshot)
  const mass=r=>r.segments.reduce((sum,s)=>sum+s.mass,0)
  assert.ok(Math.abs(mass(mapped)-mass(original))<1e-6)
  validateBody(mapped,rig)
  const arm=mapped.segments.find(s=>s.from==='upperarm_r')
  arm.joint.response.torque=arm.joint.torque+1
  assert.throws(()=>validateBody(mapped,rig),/response/)
  mapped.protection.contact=['missing']
  assert.throws(()=>validateBody(mapped,rig),/protection/)
})

for(const model of ['man','woman']){
  for(const side of ['l','r'])test(model+' '+side+' social sequence • palms, fingers, weight and continuity',()=>{
    const a=measure(model,side,1,false),b=measure(model,side,1,true),light=measure(model,side,.55,true)
    assert.ok(a.down<.5&&a.beckon<.01)
    assert.ok(b.width>light.width && light.width>a.width*3)
    for(const sample of [b,light]){
      assert.ok(sample.wave>.8&&sample.up>.8&&sample.beckon>.12)
      assert.ok(sample.down>.92&&sample.index>.9&&sample.fingers>.65)
      assert.ok(sample.nod>.017&&sample.lowest>1.10)
      assert.ok(sample.peak<a.peak*.65&&sample.acceleration<a.acceleration*.6)
      assert.equal(sample.unloaded,0)
      assert.ok(sample.base>.02&&sample.drift<.001&&sample.depth<.001)
    }
  })
  test(model+' fall • loss, forward reaction, contact, settling and handoff',()=>{
    const a=falling(model,1,false),b=falling(model),back=falling(model,-1)
    assert.ok(a.contact.hand>=a.contact.head)
    assert.ok(b.contact.knee<b.contact.hand&&b.contact.hand+15<b.contact.head)
    assert.ok(b.peakResponse>.95&&b.depth<a.depth&&b.spin<a.spin)
    assert.equal(back.peakResponse,0)
    for(const f of [b,back]){
      assert.deepEqual(f.transitions.map(t=>t[1]),['stepping','balancing','falling','resting','rising','controlled','supported'])
      assert.ok(f.transitions[4][0]-f.transitions[3][0]>=24)
      assert.ok(f.gap<.004&&f.depth<.05)
      assert.ok(f.frames.every(r=>Number.isFinite(r.spin)&&r.brace>=0&&r.brace<=1))
      assert.ok(f.frames.filter(r=>r.state==='resting').every(r=>r.contacts.length))
    }
  })
}
test('an arm already on the ground cannot start a late protective reach',()=>{
  const delayed=falling('man',1,true,2.3,.70)
  assert.ok(delayed.contact.hand<36+.70*60)
  assert.equal(delayed.peakResponse,0)
})
