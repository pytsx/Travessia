import test from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Vector3 } from 'three'
import { nativeHands } from './native-hands.mjs'
import {
  createNativeHandCatalog, createHandGestureSampler, createHandPerformance,
  defineDigitalPose, handJointLimits, standardHandCatalog,
} from '@travessia/engine/hand-poses'

const source = {clip:'prepare',phase:.5}
const joint = (channel,adjust) => defineDigitalPose({source,joints:{[channel]:{...source,adjust}}})
test('native hand library is opt-in and joint offsets stay in a bounded authored neighbourhood',()=>{
  assert.equal(Object.keys(standardHandCatalog.gestures).length,10)
  assert.throws(()=>createNativeHandCatalog('unknown'))
  assert.throws(()=>joint('ring-2',{spread:.01}))
  assert.throws(()=>joint('index-3',{flex:-.11}))
  assert.throws(()=>joint('thumb-1',{flex:.14,spread:.12,roll:.12}))
  assert.throws(()=>joint('index-1',{roll:NaN}))
  assert.throws(()=>joint('index-1',{other:0}))
  assert.throws(()=>defineDigitalPose({source:{...source,adjust:{flex:.1}}}))
  assert.ok(Object.isFrozen(joint('thumb-1',{roll:.1}).joints['thumb-1'].adjust))
  assert.equal(handJointLimits('middle-2').spread,0)
})

for (const model of ['man','woman']) {
  const catalog = createNativeHandCatalog(model)
  test(model+' • seek, overlap, smooth cancellation, timing, masks and occupied slots',()=>{
    const {bones,clips,reset,view} = nativeHands(model)
    const track = {id:'point',priority:2,offset:.2,fadeIn:.2,fadeOut:.2,
      segments:[{gesture:'extend-index-r',duration:1}]}
    const compile = config => createHandPerformance(bones,clips,catalog,config)
    const cfg = {speed:2,tracks:[track]}
    const plan = compile(cfg)
    assert.equal(plan.duration,.6)
    assert.equal(plan.markers[0].name,'s0-held')
    assert.equal(plan.markers[0].time,.35)
    assert.throws(()=>compile({...cfg,speed:0}))
    assert.throws(()=>compile({...cfg,amplitude:2}))
    assert.throws(()=>compile({tracks:[track,{...track,id:'duplicate'}]}))
    assert.throws(()=>compile({tracks:[{...track,fadeIn:.99}]}))
    assert.throws(()=>plan.sample(-1))
    const snapshot = () => Object.fromEntries(Object.entries(bones).map(([n,b])=>[n,b.quaternion.toArray()]))
    reset()
    const idle = snapshot()
    const read = (t,opts) => {reset();plan.sample(t,opts);return snapshot()}
    assert.deepEqual(read(.05),idle)
    assert.deepEqual(read(.35,{occupied:['r']}),idle)
    const peak=read(.35)
    assert.deepEqual(Object.keys(peak).filter(n=>String(idle[n])!==String(peak[n])).sort(),
      ['index_01_r','index_02_r','index_03_r'])
    const cancel={cancelAt:.35,release:.2}
    assert.deepEqual(read(.35,cancel),peak)
    assert.deepEqual(read(.56,cancel),idle)
    const distance = p=>new Quaternion(...idle.index_01_r).normalize()
      .angleTo(new Quaternion(...p.index_01_r).normalize())
    assert.ok(Math.abs(distance(read(.45,cancel))/distance(peak)-.5)<1e-5)
    assert.deepEqual(read(.35),peak)
    reset()
    compile({...cfg,amplitude:.5}).sample(.35)
    assert.ok(Math.abs(distance(snapshot())/distance(peak)-.5)<1e-5)
    const mixed=compile({tracks:[{id:'base',priority:0,segments:[
      {gesture:'open-r',duration:.3},{gesture:'fist-r',duration:.4,transition:.3}]},track]})
    let last
    for(let i=0;i<=120;i++){
      reset();mixed.sample(i/100)
      if(last)assert.ok(last.angleTo(bones.index_01_r.quaternion)<.13)
      last=bones.index_01_r.quaternion.clone()
    }
    view.dispose()
  })

  test(model+' • authored wrist continuity and separation of skinned pinch surfaces',()=>{
    const {bones,clips,reset,vertices,view}=nativeHands(model)
    for(const side of ['l','r']){
      const turn=createHandGestureSampler(bones,clips,catalog,'turn-'+side)
      const pinch=createHandGestureSampler(bones,clips,catalog,'pinch-'+side)
      const hand=bones['hand_'+side]
      let last
      for(let i=0;i<=60;i++){
        reset();turn(i/60)
        assert.ok(hand.quaternion.angleTo(new Quaternion())<=.951)
        if(last)assert.ok(last.angleTo(hand.quaternion)<.1)
        last=hand.quaternion.clone()
        reset();pinch(i/60)
        const points=vertices(side).map(p=>hand.worldToLocal(p))
        const select=d=>points.filter(p=>p.joint.startsWith(d))
        const a=select('index'), b=select('thumb')
        const axes=[[.04,.977,.208],[-.184,.554,.812],[-1,0,0],[-.7,.6,0],[-.4,.9,0],[-.5,.5,.6],[-.45,.9,.15]]
        const gap=Math.max(...axes.map(([x,y,z])=>{
          const n=new Vector3(side==='l'?x:-x,y,z).normalize()
          return Math.min(...a.map(p=>p.dot(n)))-Math.max(...b.map(p=>p.dot(n)))
        }))
        assert.ok(gap>0,model+' '+side+' phase '+i+' gap '+gap)
        if(i===60){
          let near=Infinity
          for(const p of select('index_03'))for(const q of select('thumb_03'))near=Math.min(near,p.distanceTo(q))
          assert.ok(near<.004, String(near))
        }
      }
    }
    view.dispose()
  })
}
