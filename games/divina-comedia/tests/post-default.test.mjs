import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Display } from '@travessia/engine/graphics'
import { gameSpec } from '../game.js'
import { postprocessingPreference, setPostprocessingPreference } from '../src/settings.js'

test('fresh and legacy preferences use the declared default; explicit off/on survive serialization', () => {
  for (const saved of [undefined,null,{}, {quality:0}, {postprocessing:null}, {postprocessing:'false'}])
    assert.equal(postprocessingPreference(saved,gameSpec.visuals),true)
  for (const enabled of [false,true]) {
    const settings={quality:0}
    assert.equal(setPostprocessingPreference(settings,enabled),null)
    const saved=JSON.parse(JSON.stringify(settings))
    assert.equal(postprocessingPreference(saved,gameSpec.visuals),enabled)
    assert.equal(saved.quality,0)
  }
})

test('unsupported HDR falls back to direct rendering without changing the preferred value', () => {
  const display=Object.assign(Object.create(Display.prototype),{gl:{extensions:{has:()=>false}},scale:1})
  const settings={}
  assert.equal(setPostprocessingPreference(settings,true,display),false)
  assert.equal(display.postprocessing,false)
  assert.equal(settings.postprocessing,true)
  assert.equal(postprocessingPreference(JSON.parse(JSON.stringify(settings)),gameSpec.visuals),true)
  assert.equal(setPostprocessingPreference(settings,false,display),false)
  assert.equal(settings.postprocessing,false)
})
