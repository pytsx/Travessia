import test from 'node:test'
import assert from 'node:assert/strict'
import {editorTabs} from '../studio/workspace/editor-tabs.js'
test('document tabs retain identity, isolate drafts and prevent accidental close',()=>{
  const tabs=editorTabs(),a=tabs.open('hands'),b=tabs.open('hands')
  assert.notEqual(a,b);assert.equal(tabs.active,b)
  tabs.update(a,{title:'ritual',key:'ritual',dirty:true})
  assert.equal(tabs.close(a),false)
  assert.equal(tabs.open('hands',{key:'ritual'}),a)
  assert.equal(tabs.list().find(x=>x.id===a).dirty,true)
  assert.equal(tabs.open('scene'),'scene')
  assert.equal(tabs.list().find(x=>x.id===a).dirty,true)
  assert.equal(tabs.close(a,true),true);assert.equal(tabs.close('scene',true),false)
  assert.deepEqual(tabs.list().map(t=>t.id),['scene',b])
})
import {facialScore,faceScoreSampler} from '../studio/animation-score.js'
import {blank,validate} from '../studio/world.js'
import {saveRecipe,bindRecipe} from '../studio/authoring/library.js'
test('typed body/face documents are distinct per domain, and actual project faces persist',()=>{
  const tabs=editorTabs(),a=tabs.open('hands',{key:'same'}),b=tabs.open('body',{key:'same'}),c=tabs.open('face',{key:'same'})
  assert.equal(new Set([a,b,c]).size,3)
  const doc=blank();doc.entities.push({id:1,kind:'actor',solid:true,x:0,y:0,z:0,yaw:0,scale:1})
  saveRecipe(doc,'face','olhar',{version:1,cues:[{at:.2,layer:{emotion:'anger',duration:.5}},{at:.8,layer:{emotion:'blink'}}]})
  bindRecipe(doc,'olhar',1);assert.doesNotThrow(()=>validate(doc))
  assert.deepEqual(validate(JSON.parse(JSON.stringify(doc))),doc)
  assert.throws(()=>facialScore({version:1,cues:Array.from({length:9},()=>({at:0,layer:{emotion:'anger'}}))}))
})
test('facial timeline schedules the existing native presentation port, seek resets without replaying events',()=>{
  const calls=[],face={play:r=>calls.push(['play',r.layers[0].emotion]),step:(dt,o)=>calls.push(['step',dt,o.time]),neutralize:()=>calls.push(['reset']),dispose(){}}
  const score=facialScore({version:1,cues:[{at:.2,layer:{emotion:'anger'}},{at:.5,layer:{emotion:'blink'}}]})
  const sampler=faceScoreSampler(face,score);sampler.sample(.6)
  assert.deepEqual(calls.filter(c=>c[0]==='play'),[['play','anger'],['play','blink']]);sampler.sample(.1)
  assert.equal(calls.filter(c=>c[0]==='reset').length,1);sampler.sample(.3);assert.deepEqual(calls.filter(c=>c[0]==='play').at(-1),['play','anger'])
})
