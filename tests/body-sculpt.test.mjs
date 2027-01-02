import test from 'node:test'
import assert from 'node:assert/strict'
import {compileHumanBody,bodyRecipe} from '@travessia/engine/body-factory'
import {brushWeight,sculptPatch,strokeLimit} from '../engine/src/body-sculpt.js'
import {skinEdges} from '../engine/src/body-brush-grid.js'

const stroke={at:[.038,1.673,.080],radius:.021,mirror:true,delta:[.002,0,.004],erase:0}
const base=compileHumanBody(null,{model:'woman'})

test('sculpt strokes survive JSON round trips without changing old recipes',()=>{
  assert.equal('sculpt' in base.recipe,false)
  const recipe=bodyRecipe({...base.recipe,sculpt:[stroke]})
  assert.deepEqual(recipe,bodyRecipe(JSON.parse(JSON.stringify(recipe))))
  assert(Object.isFrozen(recipe.sculpt[0].at))
  for(const bad of [null,Array(strokeLimit+1).fill(stroke),[{}],[{...stroke,radius:.005}],
      [{...stroke,radius:.161}],[{...stroke,delta:[.042,0,0]}],[{...stroke,at:[NaN,1,0]}],
      [{...stroke,erase:null}],[{...stroke,mirror:1}]]){
    assert.throws(()=>bodyRecipe({sculpt:bad}),RangeError)
  }
})

test('grid and deformation share the brush falloff, symmetry and protected regions',()=>{
  const eye=base.reference.eyes[0][1]
  const [x,y,z]=stroke.at
  const center=brushWeight(x,y,z,stroke,eye)
  assert(center>.99&&center<=1)
  assert.equal(brushWeight(-x,y,z,stroke,eye),center)
  assert.equal(brushWeight(-x,y,z,{...stroke,mirror:false},eye),0)
  assert.equal(brushWeight(x+.022,y,z,stroke,eye),0)
  assert(brushWeight(x+.015,y,z,stroke,eye)<brushWeight(x+.005,y,z,stroke,eye))
  for(const at of [[.032,eye,.074],[.11,.001,.07]]){
    assert.equal(brushWeight(...at,{...stroke,at},eye),0)
  }
})

test('a drag previews exactly the vertices changed by the saved stroke, independent of event count',()=>{
  let source=base
  for(const step of [stroke,{...stroke,mirror:false,erase:.5,delta:[0,0,0]}]){
    const start=source.points.slice(),preview=start.slice()
    const apply=sculptPatch(source,step.at,step.radius,step.mirror)
    apply(preview,{...step,delta:[0,.001,0]})
    assert(apply(preview,step))
    const next=compileHumanBody(null,{...source.recipe,sculpt:[...(source.recipe.sculpt??[]),step]})
    const sides=new Set()
    for(let i=0;i<preview.length;i+=3){
      const [x,y,z]=source.pattern.subarray(i,i+3)
      const f=brushWeight(x,y,z,step,source.reference.eyes[0][1])
      for(let k=i;k<i+3;k++){
        assert(Math.abs(next.points[k]-preview[k])<1e-6)
        if(preview[k]!==start[k]){
          assert(f>0)
          sides.add(Math.sign(x))
        }
      }
    }
    assert.equal(sides.size,step.mirror?2:1)
    assert.deepEqual(source.points,start)
    assert.equal(next.indices,base.indices)
    source=next
  }
})

test('wide grid is the default and thins real face edges while retaining the original surface',()=>{
  const levels=[1,2,3].map(n=>skinEdges(base,n))
  assert.equal(skinEdges(base),levels[2])
  const counts=levels.map(lines=>{
    assert.equal(lines.length%2,0)
    assert(lines.every(i=>i<base.pattern.length/3))
    return lines.filter(i=>i>=base.bodyCount).length
  })
  assert(counts[0]>counts[1]&&counts[1]>counts[2])
})
