import test from 'node:test'
import assert from 'node:assert/strict'
import { nativeHands } from './native-hands.mjs'
import { compileHandSequence, defineHandSequence, handSequenceRegistry } from '@travessia/engine/hand-poses'
import example from '../engine/examples/hand-sequence.json' with {type:'json'}

test('data contract is closed, bounded, versioned and keeps exact revisions',()=>{
  const store = handSequenceRegistry()
  const d = structuredClone(example)
  const saved = store.register(d)
  d.clips[0].intensity=0
  assert.equal(saved.clips[0].intensity,1)
  assert.ok(Object.isFrozen(saved.clips[0]))
  assert.throws(()=>store.register(d))
  store.register({...d,revision:2})
  assert.equal(store.get(d.id,1),saved)
  assert.equal(store.list().length,2)
  for (const bad of [{version:2},{catalogVersion:'3.0.0'},{script:'x'},{clips:[]},{id:'__proto__'},
    {speed:0},{cancel:{release:-1}},{markers:[{at:10,id:'late'}]},
    {markers:[example.markers[0],example.markers[0]]},{poses:{x:{base:'open',joints:{'index-2':{spread:.1}}}}}])
    assert.throws(()=>defineHandSequence({...example,...bad}))
  for (const bad of [{id:'apoio'},{speed:-1},{curve:'run()'},{intensity:1.01},{onEnter:'x'},
    {start:.1,priority:-1},{mask:['index','index-1']},{gesture:'missing'},{hand:'feet'},
    {speed:.1,start:59},{mask:['wrist'],gesture:'point-r'},{fadeOut:9},{duration:Infinity}])
    assert.throws(()=>defineHandSequence({...example,clips:[example.clips[0],{...example.clips[1],...bad}]}))
  assert.ok(defineHandSequence({...example,catalogVersion:'1.0.0',markers:[],clips:[example.clips[6]]}))
})
test('global speed retimes markers, clip speed changes only its own length',()=>{
  const plan = compileHandSequence({...example,speed:2,clips:[{...example.clips[0],speed:2}],markers:[example.markers[0]]})
  assert.equal(plan.duration,2.25)
  assert.deepEqual(plan.markers,[{id:'palmas',at:1}])
})

for(const model of ['man','woman']) {
  const {reset,bones,view,clips} = nativeHands(model)
  for(const [camera,rig] of [['3P',bones],['1P',view.bones]]) {
    test(model+' '+camera+' • JSON replay, isolated overlay, continuous wrists, busy hand and cancellation',()=>{
      const doc = defineHandSequence({...example,model})
      const bind = d=>compileHandSequence(d).bind(rig,clips)
      const a = bind(doc), b = bind(JSON.parse(JSON.stringify(doc)))
      const base = bind({...doc,clips:doc.clips.filter(c=>c.id!=='indicadores')})
      const snap = ()=>Object.fromEntries(Object.entries(rig).map(([k,v])=>[k,v.quaternion.toArray()]))
      function sample(plan,t,options) {reset();plan.sample(t,options);return snap()}
      reset()
      const idle = snap()
      for (const t of [3.27,1,4.81,2,5.41,7.2,0,9,2.25,5.2]) assert.deepEqual(sample(a,t),sample(b,t))
      const peak = sample(a,5.4), plain = sample(base,5.4)
      const changed = Object.keys(peak).filter(n=>String(peak[n])!==String(plain[n]))
      assert.ok(changed.length && changed.every(n=>n.startsWith('index_')))
      const busy = sample(a,5.4,{occupied:['r']})
      for (const name of Object.keys(busy)) if (name.endsWith('_r')) assert.deepEqual(busy[name],idle[name])
      assert.deepEqual(sample(a,5.4,{cancelAt:5.4}),peak)
      assert.deepEqual(sample(a,5.73,{cancelAt:5.4}),idle)
      const wrists = [rig.hand_l,rig.hand_r]
      const prior = wrists.map(b=>b.quaternion.clone())
      let max = 0
      for(let i=0;i<=540;i++) {
        reset()
        a.sample(i/60)
        wrists.forEach((bone,k)=>{
          max=Math.max(max,prior[k].angleTo(bone.quaternion))
          prior[k].copy(bone.quaternion)
        })
      }
      assert.ok(max<.28,'largest wrist step '+max)
    })
  }
  test(model+' • custom pose and envelope affect exactly one joint',()=>{
    const {gesture,...clip} = example.clips[1]
    const custom = {...example,model,poses:{fine:{base:'open',joints:{'ring-2':{flex:.08}}}},markers:[],
      clips:[{...clip,pose:'fine',hand:'l',mask:['ring-2'],start:0,fadeIn:1}]}
    const angle = curve=>{
      const plan = compileHandSequence({...custom,clips:[{...custom.clips[0],curve}]}).bind(bones,clips)
      reset()
      const before = Object.entries(bones).map(([n,b])=>[n,b.quaternion.clone()])
      plan.sample(.25)
      const diff = before.filter(([n,q])=>!q.equals(bones[n].quaternion))
      assert.deepEqual(diff.map(([n])=>n),['ring_02_l'])
      return diff[0][1].normalize().angleTo(bones.ring_02_l.quaternion.clone().normalize())
    }
    assert.ok(angle('smooth')<angle('linear'))
  })
}
