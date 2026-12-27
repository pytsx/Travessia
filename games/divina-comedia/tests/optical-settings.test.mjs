import test from 'node:test'
import assert from 'node:assert/strict'
import {gameSpec} from '../game.js'
import {opticalPreferences} from '../src/settings.js'
import {preferenceRecord} from '@travessia/engine'
import {createCameraOptics} from '@travessia/engine/graphics'
test('fresh and legacy Divina preferences inherit conservative profile; independent explicit off survives',()=>{
  for(const saved of [undefined,null,{}, {quality:0},{depthOfField:'false',motionBlur:null}])
    assert.deepEqual(opticalPreferences(saved,gameSpec.visuals),{depthOfField:true,motionBlur:true})
  for(const depthOfField of [false,true])for(const motionBlur of [false,true]){
    const saved=JSON.parse(JSON.stringify(preferenceRecord({quality:2,future:'preserve'},{depthOfField,motionBlur})))
    assert.deepEqual(opticalPreferences(saved,gameSpec.visuals),{depthOfField,motionBlur})
    assert.equal(saved.future,'preserve');assert.equal(saved.quality,2)
  }
  assert.deepEqual(opticalPreferences(null,{}),{depthOfField:false,motionBlur:false})
})
test('actual declared default is bounded and cannot defeat reduced motion; either preference can be toggled independently',()=>{
  const controller=createCameraOptics(gameSpec.visuals.opticalProfile),prefs=opticalPreferences(null,gameSpec.visuals)
  const active=controller.update(.016,{...prefs,quality:1})
  assert.equal(active.aperture,.30);assert.equal(active.shutter,.18)
  assert.equal(active.maxBlur,2.5);assert.equal(active.maxMotion,5)
  assert.equal(controller.update(.016,{...prefs,depthOfField:false}).aperture,0)
  assert.equal(controller.update(.016,{...prefs,motionBlur:false}).shutter,0)
  const reduced=controller.update(.016,{...prefs,reducedMotion:true})
  assert.equal(reduced.aperture,0);assert.equal(reduced.shutter,0)
})
