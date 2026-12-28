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

test('authored three-zone X corridor uses the same native view leases, retains crossing and dynamic IDs, visits back',async()=>{
 const {studioSegmentPlan}=await import('../studio/scene-transition.js')
 const config={version:1,axis:'x',cuts:[-8,8],ahead:2,behind:2}
 assert.deepEqual(studioSegmentPlan(JSON.parse(JSON.stringify(config))).profile.zones,[{id:'segment-0',start:-32,end:-8},{id:'segment-1',start:-8,end:8},{id:'segment-2',start:8,end:32}])
 assert.throws(()=>studioSegmentPlan({...config,cuts:[8,-8]}));assert.throws(()=>studioSegmentPlan({...config,cuts:[-31]}));assert.throws(()=>studioSegmentPlan({...config,script:'no'}))
 const doc={entities:[{id:1,kind:'block',x:-20,z:20,scale:1},{id:2,kind:'block',x:0,z:-20,scale:1},{id:3,kind:'block',x:20,z:0,scale:1},{id:4,kind:'platform',x:-8,z:0,scale:1},{id:5,kind:'ball',x:20,z:0,scale:1}]}
 const saved=structuredClone(doc),roots=new Map(doc.entities.map(e=>[e.id,{identity:'root-'+e.id,visible:true}])),view={segmentObject:id=>({...roots.get(id)}),segmentVisibility:(id,visible)=>{roots.get(id).visible=visible}}
 const s=studioTransition(doc,view,null,config),body={x:-20,z:20}
 try{
  await s.start(body.z,body);assert.equal(s.state().current,'segment-0');assert.equal(s.state().visited,1)
  assert.equal(roots.get(1).visible,true);assert.equal(roots.get(2).visible,false);assert.equal(roots.get(5).visible,true)
  for(const x of [-7,0,9,20,9,0,-7,-20]){body.x=x;s.update(body.z,body);await new Promise(setImmediate);s.update(body.z,body)}
  assert.equal(s.state().visited,5);assert.equal(s.state().current,'segment-0');assert.equal(roots.get(4).visible,true);assert.equal(roots.get(3).visible,false);assert.equal(s.state(true).objects[4].identity,'root-5')
 }finally{s.dispose()}
 assert.ok([...roots.values()].every(r=>r.visible));assert.deepEqual(doc,saved)
})

test('ordinary authored world round trips resident segment configuration and rejects incompatible modes without silently dropping',async()=>{
 const {blank,validate}=await import('../studio/world.js');const base=blank(),sceneSegments={version:1,axis:'x',cuts:[-8,8],ahead:2,behind:3},doc={...base,sceneSegments}
 assert.deepEqual(validate(JSON.parse(JSON.stringify(doc))),doc);assert.equal(validate(base).sceneSegments,undefined)
 assert.throws(()=>validate({...doc,worldSize:256}),/64 m/);assert.throws(()=>validate({...doc,terrainProfile:{version:1}}),/64 m/)
 assert.throws(()=>validate({...doc,sceneSegments:null}));assert.throws(()=>validate({...doc,sceneSegments:{...sceneSegments,cuts:[8,-8]}}))
})
