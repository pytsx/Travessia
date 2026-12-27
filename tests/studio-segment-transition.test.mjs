import test from 'node:test'
import assert from 'node:assert/strict'
import { studioTransition } from '../studio/scene-transition.js'

test('Studio authored halves retain shared identity, unload exclusive visibility and restore edit mode',async()=>{
  const doc={entities:[{id:1,kind:'block',z:-16,scale:1},{id:2,kind:'block',z:16,scale:1},
    {id:3,kind:'ball',z:0,scale:1},{id:4,kind:'platform',z:0,scale:1}]}
  const snapshot=structuredClone(doc),roots=new Map(doc.entities.map(e=>[e.id,{identity:'root-'+e.id,visible:true}]))
  const view={segmentObject:id=>({...roots.get(id)}),segmentVisibility:(id,visible)=>{roots.get(id).visible=visible}}
  const s=studioTransition(doc,view)
  await s.start(12)
  assert.equal(s.state().current,'positive');assert.equal(s.state(true).objects[0].visible,false)
  assert.equal(s.state(true).objects[2].references,1)
  s.update(2);await new Promise(setImmediate);s.update(-2)
  assert.equal(s.state(true).objects[2].references,2)
  s.update(-12);await new Promise(setImmediate);s.update(-12)
  assert.equal(s.state().current,'negative')
  assert.equal(s.state(true).objects[1].visible,false)
  assert.equal(s.state(true).objects[2].identity,'root-3')
  assert.equal(s.state(true).objects[2].references,1)
  s.dispose();s.dispose()
  assert.ok([...roots.values()].every(r=>r.visible))
  assert.deepEqual(doc,snapshot)
})

test('segment membership and vegetation LOD independently gate the actual visibility field',async()=>{
  const {setStudioVisibility}=await import('../studio/scene-transition.js')
  const visual={root:{visible:true}}
  setStudioVisibility(visual,{segment:false})
  setStudioVisibility(visual,{lod:true})
  assert.equal(visual.root.visible,false,'camera may not revive released segment')
  setStudioVisibility(visual,{lod:false})
  setStudioVisibility(visual,{segment:true})
  assert.equal(visual.root.visible,false,'acquire may not bypass LOD')
  setStudioVisibility(visual,{lod:true})
  assert.equal(visual.root.visible,true)
  setStudioVisibility(visual,{segment:false})
  setStudioVisibility(visual,{segment:true})
  assert.equal(visual.root.visible,true,'restore retains current LOD')
})
