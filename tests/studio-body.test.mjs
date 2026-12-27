import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { bodyClips, createBodyActions } from '@travessia/engine/body-actions'
import { examples, previewHost, previewRecipe } from '../studio/body-preview.js'
import { actor, humans } from './body-rig.mjs'

await prepareCharacters()
function run(input,model,frameTime) {
  const spec=previewRecipe(input), sim=previewHost(spec)
  const {rig,parent,clips}=actor(model)
  const pose=createBodyActions(rig,clips,humans.groundActionMotion(rig,clips,{floor:()=>0,contextual:bodyClips}))
  const frames=[]
  let slip=0,last=sim.object
  try {
    while(!sim.frame.done)sim.advance(frameTime,(body,t,resolve,dt)=>{
      parent.position.set(body.x,body.y+body.support,body.z)
      const before={...body}, item=sim.object
      const [s]=pose(dt,body,spec.recipe,t,{resolve})
      assert.deepEqual(body,before)
      assert.deepEqual(sim.object,item)
      if(item)slip=Math.max(slip,new Vector3().copy(item).distanceTo(last))
      last=item
      frames.push({action:s?.action,error:s?.palm?.error,held:sim.held,item,z:body.z,
        pelvis:rig.bones.pelvis.getWorldPosition(new Vector3()).y,base:rig.root.userData.action,
        moving:body.moving,phase:rig.root.userData.gait.phase})
    })
    return {frames,slip,commits:sim.commits}
  } finally {sim.dispose()}
}
test('real support → rise → pick up → walk with Rapier body → drop → locomotion, both rigs',()=>{
  for(const model of ['man','woman']){
    const {frames,commits,slip}=run(examples.load,model,1/30)
    assert.ok(frames[50].pelvis<.59 && frames[132].pelvis>.82)
    assert.deepEqual(commits.map(c=>c.action),['seated','stand','reach','pickup','carry','release'])
    assert.equal(new Set(commits.map(c=>c.token)).size,6)
    const carried=frames.filter(f=>f.held)
    const worst=Math.max(...carried.map(f=>f.error))
    assert.ok(carried.length>150 && worst<.015)
    assert.ok(slip<.04 && carried.some(f=>f.item.y>1.11 && f.moving>.9))
    const end=frames.at(-1)
    assert.ok(!end.held && end.z>2.6 && end.moving>1 && end.phase!==frames.at(-2).phase)
    assert.ok(Math.abs(end.item.y-1.01)<.01 && Math.abs(end.item.z-1.28)<.03)
    console.log({model,heldSamples:carried.length,worst,slip})
  }
})
test('reaction and recovery keep physics invariant under a different presentation cadence',()=>{
  const a=run(examples.balance,'woman',1/60)
  const b=run(JSON.parse(JSON.stringify(examples.balance)),'woman',.08)
  assert.deepEqual(a,b)
  assert.deepEqual(a.commits,[])
  assert.equal(a.frames.at(-1).moving,0)
  assert.ok(a.frames.some(f=>f.action==='stumble'&&f.moving>1))
})
test('cancel before or after pickup cannot apply or undo a commit',()=>{
  for(const [time,held] of [[3.3,null],[3.6,'r']]){
    const sim=previewHost(previewRecipe(examples.load))
    try {
      for(let i=0;i<time*60;i++)sim.advance(1/60,()=>{})
      sim.cancel()
      assert.equal(sim.advance(.1,()=>assert.fail()),null)
      assert.equal(sim.held,held)
      assert.equal(sim.commits.filter(c=>c.action==='pickup').length,Number(!!held))
    } finally {sim.dispose()}
  }
  for(const walk of [[[0,1,Infinity]],[[1,2,1],[1.5,3,2]],[[0,99,1]]])
    assert.throws(()=>previewRecipe({...examples.load,walk}))
})

test('motion study preserves support, grants and trajectories at each tick on both rigs',()=>{
  for(const model of ['man','woman'])for(const key of ['load','force','balance','posture','sport']){
    const a=run(examples[key],model,1/60)
    const b=run({...examples[key],style:'observed'},model,1/30)
    assert.deepEqual(a.commits,b.commits)
    const authoritative=({error,pelvis,...rest})=>rest
    assert.deepEqual(a.frames.map(authoritative),b.frames.map(authoritative))
    if(key==='load'){
      const carried=b.frames.filter(f=>f.held)
      assert.ok(carried.length>150 && carried.every(f=>f.error<.015))
    }
    if(key==='sport'){
      const range=frames=>Math.max(...frames.slice(45,150).map(f=>f.pelvis))-Math.min(...frames.slice(45,150).map(f=>f.pelvis))
      assert.ok(range(b.frames)>.10)
      assert.ok(b.frames[43].pelvis>a.frames[43].pelvis)
    }
  }
})
