import test from 'node:test'
import assert from 'node:assert/strict'
import {bodyRecipe,compileHumanBody} from '@travessia/engine/body-factory'
import {features,hairStyles} from '../engine/src/body-recipe.js'
import {hairMesh} from '../engine/src/human-hair.js'

test('seeded appearance and wardrobe are independent, validated and portable',()=>{
  const neutral=bodyRecipe({model:'woman',seed:104})
  const dressed=bodyRecipe({...neutral,outfit:{cut:'travel',fabric:'#012AbC',cape:false}})
  assert.deepEqual(neutral.look,dressed.look)
  assert.equal(dressed.outfit.fabric,'#012abc')
  assert.deepEqual(bodyRecipe(JSON.parse(JSON.stringify(dressed))),dressed)
  assert.notDeepEqual(bodyRecipe({seed:105}).look,neutral.look)
  assert(Object.isFrozen(dressed.look)&&Object.isFrozen(dressed.outfit))
  for(const input of [{look:null},{look:{eyeTilt:1.01}},{look:{earSize:NaN}},
    {look:{skin:'red'}},{look:{style:'constructor'}},{outfit:{cut:'other'}},
    {outfit:{cape:1}},{outfit:{fabric:'transparent'}},{outfit:{extra:false}}])
    assert.throws(()=>bodyRecipe(input),RangeError)
})

test('facial traits deform one connected skin and keep eyes and brows aligned',()=>{
  const base=compileHumanBody(null,{model:'woman'})
  for(const key in features){
    const shape=compileHumanBody(null,{model:'woman',look:{[key]:.9}})
    assert.equal(shape.indices,base.indices)
    assert(shape.normals.every(Number.isFinite))
    if(key==='brow')assert.notDeepEqual(shape.brows.points,base.brows.points)
    else assert(shape.points.some((x,i)=>x!==base.points[i]),key)
    if(key==='eyeSpan'){
      assert(shape.eyes[0][0]>base.eyes[0][0])
      assert.equal(shape.eyes[0][0],-shape.eyes[1][0])
    }
  }
})

test('all hairstyles have finite geometry at both statures and leave anatomy unchanged',()=>{
  for(const height of [1.48,2.12]){
    const source=compileHumanBody(null,{body:{height}})
    const start=source.points.slice()
    for(const style in hairStyles){
      const recipe=bodyRecipe({...source.recipe,look:{style}})
      const owned=[]
      const mesh=hairMesh({...source,recipe},recipe.look.hair,owned)
      if(style==='shaved'){assert(!mesh);continue}
      const {geometry}=mesh
      assert.equal(owned.length,2)
      for(const field of Object.values(geometry.attributes))assert(field.array.every(Number.isFinite))
      assert(geometry.index.array.every(index=>index<geometry.attributes.position.count))
      geometry.computeBoundingBox()
      assert(Math.abs(geometry.boundingBox.max.y-height)<.07)
      for(const resource of owned)resource.dispose()
    }
    assert.deepEqual(source.points,start)
  }
})
