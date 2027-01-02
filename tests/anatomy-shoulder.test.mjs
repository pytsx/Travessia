import test from 'node:test'
import assert from 'node:assert/strict'
import {bodyRecipe,compileHumanBody,bodyFault,validateTopology} from '@travessia/engine/body-factory'
import {tissueInfluence} from '../engine/src/body-layers.js'
import profile from '../engine/src/shoulder-v1.json' with {type:'json'}
import evidence from '../docs/anatomy/evidence.json' with {type:'json'}

const pilot={referenceProfile:'shoulder-v1'}
const compile=input=>compileHumanBody(null,input)

test('anatomical calibration is explicit, deterministic and respects authored controls',()=>{
  assert.throws(()=>bodyRecipe({referenceProfile:'shoulder-v2'}))
  assert.throws(()=>bodyRecipe({referenceProfile:null}))
  const authored=bodyRecipe({seed:0,body:{upperArmLength:.3}})
  assert.ok(!('referenceProfile' in authored))
  const before=compile(authored)
  const after=compile({...authored,...pilot})
  assert.equal(compile(authored),before)
  assert.equal(compile(JSON.parse(JSON.stringify(after.recipe))),after)
  assert.deepEqual(before.recipe.body,after.recipe.body)
  assert.equal(before.indices,after.indices)
  assert.notEqual(before.physics.volume,after.physics.volume)
  assert.notDeepEqual(before.physics.center,after.physics.center)
  assert.notDeepEqual(before.weights,after.weights)
  for(const side of ['l','r']){
    for(const bone of ['clavicle','upperarm','lowerarm','hand']){
      const k=bone+'_'+side
      assert.notDeepEqual(before.physics.landmarks[k],after.physics.landmarks[k],k)
    }
    const arm='upperarm_'+side
    for(const k of ['mass','radius','length'])
      assert.notEqual(before.physics.segments[arm][k],after.physics.segments[arm][k])
  }
  for(const layer of ['muscle','skeleton']){
    const a=tissueInfluence(before,layer),b=tissueInfluence(after,layer)
    assert.ok(a.some((v,i)=>Math.abs(v-b[i])>1))
  }
})

test('conditional arm controls share residuals, independently for both cohorts',()=>{
  for(const model of ['man','woman']){
    let cross=0,xx=0,yy=0
    for(let seed=0;seed<2048;seed++){
      const input={...pilot,model,seed}
      const {body}=bodyRecipe(input)
      const x=body.upperArmLength,y=body.forearmLength
      cross+=x*y;xx+=x*x;yy+=y*y
      assert.deepEqual(bodyRecipe({...input,body:{upperArmLength:-1}}).body,{...body,upperArmLength:-1})
    }
    const {r}=profile.anthropometry[model==='man'?'male':'female']
    const expected=(r[4][5]-r[4][0]*r[5][0])/Math.sqrt((1-r[4][0]**2)*(1-r[5][0]**2))
    assert.ok(Math.abs(cross/Math.sqrt(xx*yy)-expected)<.05)
  }
})

for(const [model,group] of [['man','male'],['woman','female']]){
  test(model+' · compare fingertip span and independent segment proportions in the same pose',()=>{
    const {mean}=profile.anthropometry[group]
    const input={model,body:{height:mean[0]}}
    const a=compile(input),b=compile({...input,...pilot})
    const span=source=>{
      let lo=Infinity,hi=-Infinity
      for(let i=0;i<source.points.length;i+=3){
        lo=Math.min(lo,source.points[i]);hi=Math.max(hi,source.points[i])
      }
      return hi-lo
    }
    // Independent descriptive comparison only. Right-side scan segmentation
    // differs from rig axes and neither cohort represents an individual.
    const observed=id=>evidence.aggregate.find(row=>row.profile_id==='KUDZIA_2022_'+group+'_proposed'&&
      row.structure_id==='segment:'+id+'_r'&&row.quantity==='segment_longitudinal_length'&&row.stat_type==='aggregate_mean').value
    const ratio=source=>source.physics.segments.upperarm_r.length/source.physics.segments.lowerarm_r.length
    const target=observed('upper_arm')/observed('forearm')
    console.log({group,span:[span(a),span(b),mean[1]],ratio:[ratio(a),ratio(b),target]})
    assert.ok(Math.abs(span(b)-mean[1])<.001)
    assert.ok(Math.abs(span(b)-mean[1])<Math.abs(span(a)-mean[1]))
    assert.ok(Math.abs(ratio(b)-target)<Math.abs(ratio(a)-target))
  })

  test(model+' · shared surface and garment fit at opposing stature, mass and shoulder extremes',()=>{
    for(const height of [1.48,1.83,2.12])for(const k of [-1,1])for(const m of [-1,1]){
      const source=compile({...pilot,model,body:{height,mass:m,shoulderSpan:k,muscle:k,
        fat:m,shoulders:-m,upperArmLength:-k,forearmLength:m,upperArms:k}})
      assert.equal(bodyFault(source.physics),null)
      assert.ok(source.normals.every(Number.isFinite))
      assert.ok(source.weights.every(v=>v>=0&&v<=1))
      const {points,pattern,fitPoint}=source
      let count=0
      for(let i=0;i<source.bodyCount*3;i+=3){
        const x=pattern[i],y=pattern[i+1],z=pattern[i+2]
        if(Math.abs(x)<.07||Math.abs(x)>.42||y<1.30||y>1.50)continue
        const q=fitPoint(x,y,z)
        for(let j=0;j<3;j++)assert.ok(Math.abs(points[i+j]-q[j])<.00001)
        count++
      }
      assert.ok(count>100)
    }
    validateTopology(compile({model,...pilot}))
  })
}
