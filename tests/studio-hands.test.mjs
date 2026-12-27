import test from 'node:test'
import assert from 'node:assert/strict'
import { createHandPerformance } from '@travessia/engine/hand-poses'
import { nativeHands } from './native-hands.mjs'
import { codec, compatible, initial, library, score } from '../studio/hand-score.js'
import { history } from '../studio/history.js'

test('Studio retains an editable, validated score through undo, redo and JSON roundtrip',()=>{
  const edits=history(initial,codec)
  for(const change of [{duration:0},{extra:1},{model:'other'},{layer:'constructor'},
    {next:'pinch-r'},{amplitude:null},{layer:'pinch-r',joint:'pinky-1'},{joint:'index-1'}]){
    assert.throws(()=>edits.edit(d=>Object.assign(d,change)))
  }
  assert.deepEqual(edits.document,initial)
  edits.edit(doc=>Object.assign(doc,{primary:'interlace',next:'disentangle',
    layer:'lift-woven-indices',joint:'index-2'}))
  const config=score(edits.document).config
  assert.deepEqual(config.tracks[1].segments[0].gesture.mask,{l:['index-2'],r:['index-2']})
  edits.undo()
  assert.deepEqual(edits.document,initial)
  edits.redo()
  const loaded=codec.load(JSON.parse(JSON.stringify(edits.document)))
  assert.deepEqual(score(loaded).config,config)
  assert.ok(!compatible('point-r').includes('point-l'))
})

test('Every catalog entry compiles in Studio for both native bodies without mutating the form',()=>{
  for(const model of ['man','woman']){
    const {bones,clips,reset,view}=nativeHands(model)
    for(const primary of Object.keys(library.gestures)){
      const doc=Object.freeze({...initial,model,primary})
      const {config,catalog}=score(doc)
      const playback=createHandPerformance(bones,clips,catalog,config)
      reset()
      playback.sample(playback.duration*.8)
      for(const bone of Object.values(bones))assert.ok(Number.isFinite(bone.quaternion.lengthSq()),primary)
    }
    view.dispose()
  }
})
