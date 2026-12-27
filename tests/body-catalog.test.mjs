import test from 'node:test'
import assert from 'node:assert/strict'
import { bodyCatalog, bodyFrame, compileBodyRecipe } from '@travessia/engine/body-catalog'
import { humanMotionCatalog } from '../engine/src/action-catalog.js'
import { standardHandCatalog } from '@travessia/engine/hand-poses'

const recipe = (...steps) => ({version:'1.0.0', steps})
test('body references only bundled context clips and public digital gestures', () => {
  assert.equal(Object.keys(bodyCatalog.actions).length, 23)
  for (const [action, def] of Object.entries(bodyCatalog.actions)) {
    assert.ok(Object.isFrozen(def.mask.trunk))
    if (def.clip) assert.ok(humanMotionCatalog.contextual.includes(def.clip))
    for (const name of [def.gesture, def.close, def.open].filter(Boolean))
      for (const s of ['l','r']) assert.ok(standardHandCatalog.gestures[name+'-'+s])
    const score = compileBodyRecipe(recipe({action,...(def.target==='required'?{target:'handle'}:{})}))
    assert.equal(bodyFrame(score,score.duration).length,0)
    assert.equal(bodyFrame(score,score.duration/2)[0].gain,1)
  }
})
test('only a single continuous slot and target can bridge a contact', () => {
  const doc = recipe(...['reach','pickup','carry','release'].map(action=>({action,target:'box'})))
  const a = compileBodyRecipe(doc)
  const b = compileBodyRecipe(JSON.parse(JSON.stringify(doc)))
  for(const step of a.steps.slice(1)){
    assert.equal(bodyFrame(a,step.at)[0].gain,1)
    assert.deepEqual(bodyFrame(a,step.at),bodyFrame(b,step.at))
  }
  doc.steps[1].side='l'
  doc.steps[3].target='other'
  const split=compileBodyRecipe(doc)
  for(const step of split.steps.slice(1))assert.equal(bodyFrame(split,step.at)[0].gain,0)
  assert.equal(a.steps[1].side,'r')
})
test('bounded timeline, no arbitrary transforms, hidden effects or ambiguous priority', () => {
  const wave={action:'wave'}
  for(const invalid of [{}, {action:'constructor'}, {action:'reach'}, {...wave,target:'box'},
    {...wave,at:-1}, {...wave,side:1}, {...wave,priority:NaN}, {...wave,duration:0},
    {...wave,intensity:Infinity}, {...wave,transition:1}, {...wave,root:[1,2,3]}, {...wave,damage:1}])
    assert.throws(()=>compileBodyRecipe(recipe(invalid)))
  for(const doc of [recipe(),recipe(...Array(65).fill(wave)),{...recipe(wave),version:'1'},
    recipe(wave,{...wave,at:.5}),recipe({...wave,at:59})])assert.throws(()=>compileBodyRecipe(doc))
  const score=compileBodyRecipe(recipe(wave,{action:'stumble',at:.1}))
  assert.deepEqual(bodyFrame(score,.4).map(f=>f.step.action),['stumble','wave'])
  assert.throws(()=>bodyFrame(score,NaN))
})
