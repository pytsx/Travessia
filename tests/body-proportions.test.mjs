import test from 'node:test'
import assert from 'node:assert/strict'
import {compileHumanBody,proportionLimits,proportionFault,bodyFault} from '@travessia/engine/body-factory'
import {sculptPatch} from '../engine/src/body-sculpt.js'

const build=input=>compileHumanBody(null,input)
const check=source=>{
  const {physics,recipe}=source
  assert.equal(bodyFault(physics),null)
  assert(Math.abs(physics.height-recipe.body.height)<1e-5)
  for(const [key,[lo,hi]] of Object.entries(proportionLimits)){
    const value=physics.proportions[key]
    assert(value>=lo&&value<=hi,key+' '+value)
  }
}

test('the same adult proportions hold on both templates at minimum and maximum stature',()=>{
  for(const model of ['man','woman'])for(const height of [1.48,1.83,2.12]){
    const neutral=build({model,body:{height}})
    check(neutral)
    assert(Math.abs(neutral.physics.proportions.span-1)<.01)
    for(const k of [-1,1]){
      const s=build({model,body:{height,shoulderSpan:k,upperArmLength:k,forearmLength:k,
        torso:-k,thighLength:k,shinLength:k,waist:-k,hips:k,belly:-k},look:{chin:k,eyeSpan:k}})
      check(s)
      assert(s.adjustments.length)
      assert.equal(s.indices,neutral.indices)
      // Measure the final surface independently of the rig.
      let a=Infinity,b=-Infinity
      for(let i=0;i<s.points.length;i+=3){a=Math.min(a,s.points[i]);b=Math.max(b,s.points[i])}
      assert(Math.abs((b-a)/height-s.physics.proportions.span)<1e-6)
    }
  }
})

test('soft tissue masks relief, preserves height and leaves the elbow chain independent of waist corrections',()=>{
  const body={height:1.65,muscle:1,upperArmLength:-1,forearmLength:.5}
  const lean=build({body:{...body,fat:-.75}})
  const soft=build({body:{...body,fat:.75}})
  const fitted=build({body:{...body,fat:.75,waist:-1,hips:1}})
  for(const s of [lean,soft,fitted])check(s)
  assert(lean.tissues.muscle>soft.tissues.muscle)
  assert(lean.tissues.skeleton>soft.tissues.skeleton)
  assert(lean.tissues.soft<soft.tissues.soft)
  assert(lean.physics.mass<soft.physics.mass)
  for(const id of ['upperarm_l','lowerarm_l'])assert.equal(fitted.physics.segments[id].length,soft.physics.segments[id].length)
  assert.equal(proportionFault({...soft.physics.proportions,span:1.5}),'span')
  assert.equal(bodyFault({...soft.physics,proportions:{...soft.physics.proportions,eyes:NaN}}),'eyes')
})

test('concentrated strokes cannot stretch a face edge beyond the local budget and still match the preview',()=>{
  const s=build({model:'woman'})
  const at=[.041,1.663,.075],radius=.013,mirror=true
  const stroke={at,radius,mirror,delta:[0,0,.0032]}
  const sculpt=Array(14).fill(stroke)
  const previous=build({...s.recipe,sculpt:sculpt.slice(1)})
  const preview=previous.points.slice()
  sculptPatch(previous,at,radius,mirror)(preview,stroke)
  const result=build({...s.recipe,sculpt})
  check(result)
  assert(result.adjustments.includes('sculpt'))
  assert(result.points.every((v,i)=>Math.abs(v-preview[i])<1e-6))
  const diff=(p,a,b)=>Math.hypot(p[a]-p[b],p[a+1]-p[b+1],p[a+2]-p[b+2])
  for(let k=0;k<s.indices.length;k++){
    const a=s.indices[k]*3,b=s.indices[k+(k%3===2?-2:1)]*3
    assert(diff(result.offsets,a,b)<=.761*diff(s.points,a,b)+1e-7)
  }
})

test('jaw strokes and an extreme chin still give a usable adult face after import',()=>{
  for(const d of [-1,1]){
    const shape={model:'woman',body:{height:d<0?1.48:2.12},look:{chin:-d},
      sculpt:[{at:[0,1.597,.058],radius:.065,delta:[0,d*.016,0],mirror:true}]}
    const s=build(shape)
    check(s)
    assert(s.sculptGain<1)
    assert.deepEqual(s.physics.proportions,build(JSON.parse(JSON.stringify(s.recipe))).physics.proportions)
  }
})
