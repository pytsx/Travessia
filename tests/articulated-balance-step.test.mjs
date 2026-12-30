import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3,Quaternion} from 'three'
import {chooseBalanceStep} from '../tools/body-campaign/research-policies.mjs'
import {validateBodyDefinition} from '../engine/src/articulation/recipe.js'
import {readFileSync} from 'node:fs'

test('the discarded balance policy is unavailable even on bilateral profiles',()=>{
  const {recipe}=JSON.parse(readFileSync(new URL('./fixtures/bilateral-stance.json',import.meta.url)))
  assert.equal(recipe.recovery.balanceSteps,undefined)
  recipe.recovery.balanceSteps=true
  assert.throws(()=>validateBodyDefinition(recipe),/balanceSteps/)
  recipe.recovery.bilateralReplant=true
  assert.throws(()=>validateBodyDefinition(recipe),/balanceSteps/)
  recipe.recovery.balanceSteps='yes'
  assert.throws(()=>validateBodyDefinition(recipe),/balanceSteps/)
})

// Small geometry tests only. They assert a motor request, not a successful
// physical stride. Native outcomes are recorded by the load audit.
function fixture(mirror=false){
  const feet=[-1,1].map((sign,i)=>{
    const x=sign*.11
    const hip={parent:{body:{rotation:()=>new Quaternion()}},length:.43,
      axis:new Vector3(1,0,0),local:new Vector3(),body:{rotation:()=>new Quaternion(),
        translation:()=>new Vector3(x,.78,0)}}
    return {s:{id:i},parent:{parent:hip,length:.43},length:.17,pad:{radius:.055,reach:.38},
      body:{translation:()=>new Vector3(x,.055,0)}}
  })
  const loads=feet.map((f,i)=>({id:i,ns:!!i===mirror?1:8,patch:{fixed:true,handle:2,
    point:f.body.translation().setY(0),tangent:0,friction:.7,normal:new Vector3(0,1,0)}}))
  const port={sampleFootprint:point=>({point,handle:2,normal:new Vector3(0,1,0)})}
  const capture=new Vector3(mirror ? .09 : -.09,0,.23)
  const pick=landed=>chooseBalanceStep(feet,loads,capture,port,1,.8,landed)
  return {feet,loads,port,capture,pick}
}

test('a reflected capture selects the opposite limb independently of array order',()=>{
  for(const mirror of [false,true]){
    const {feet,pick,capture}=fixture(mirror)
    const expected=feet[Number(mirror)],before=capture.clone()
    const a=pick()
    assert.equal(a.tip,expected)
    assert.ok(Math.abs(a.stride)<=.31&&a.cost>=0)
    feet.reverse()
    assert.equal(pick().tip,expected)
    assert.deepEqual(capture,before)
    // The freshly loaded foot must bear the next request.
    assert.notEqual(pick(expected)?.tip,expected)
    assert.equal(pick(feet.find(p=>p!==expected)).tip,expected)
  }
})

test('a step cannot borrow contact across a gap, a riser, a slippery stance or another collider',()=>{
  for(const sampleFootprint of [()=>null,point=>({point,handle:3,normal:new Vector3(0,1,0)}),
    p=>({point:p.clone().setY(.28),handle:2,normal:new Vector3(0,1,0)})]){
    const {pick,port}=fixture()
    port.sampleFootprint=sampleFootprint
    assert.equal(pick(),null)
  }
  for(const deny of [r=>r.ns=0,r=>r.patch.friction=0,r=>r.patch.fixed=false]){
    const {loads,pick}=fixture()
    loads.forEach(deny)
    assert.equal(pick(),null)
  }
})
