import test from 'node:test'
import assert from 'node:assert/strict'
import {gameSpec} from '../game.js'
import {opticalPreferences,applyOpticalPreferences,opticalFocusVersion} from '../src/settings.js'
import {preferenceRecord,validatedPreferences} from '@travessia/engine'
import {createCameraOptics} from '@travessia/engine/graphics'
test('new authored default is fixed 24m; subsequent explicit off/dynamic preferences survive independently',()=>{
  for(const saved of [undefined,null,{}, {quality:0},{depthOfField:'false',motionBlur:null},{depthOfField:true},{depthOfField:true,opticalFocusVersion:1}])
    assert.deepEqual(opticalPreferences(saved,gameSpec.visuals),{depthOfField:true,focusMode:'fixed',motionBlur:true})
  for(const depthOfField of [false,true])for(const motionBlur of [false,true])for(const focusMode of ['fixed','dynamic']){
    const saved=JSON.parse(JSON.stringify(preferenceRecord({quality:2,future:'preserve'},{depthOfField,focusMode,motionBlur,opticalFocusVersion})))
    assert.deepEqual(opticalPreferences(saved,gameSpec.visuals),{depthOfField,focusMode,motionBlur})
    assert.equal(saved.future,'preserve');assert.equal(saved.quality,2)
  }
  assert.deepEqual(opticalPreferences(null,{}),{depthOfField:false,focusMode:'dynamic',motionBlur:false})
})
test('actual declared default is bounded and cannot defeat reduced motion; either preference can be toggled independently',()=>{
  const controller=createCameraOptics(gameSpec.visuals.opticalProfile),prefs=opticalPreferences(null,gameSpec.visuals)
  const active=controller.update(.016,{...prefs,quality:1})
  assert.equal(active.aperture,.30);assert.equal(active.farFocus,24);assert.equal(active.farStrength,1.2);assert.equal(active.shutter,.18)
  assert.equal(controller.update(.016,{...prefs,depthOfField:true}).aperture,.30)
  assert.equal(active.maxBlur,2.5);assert.equal(active.maxMotion,5)
  assert.equal(controller.update(.016,{...prefs,depthOfField:false}).aperture,0)
  assert.equal(controller.update(.016,{...prefs,depthOfField:false}).farFocus,null)
  assert.equal(controller.update(.016,{...prefs,focusMode:'dynamic'}).farFocus,null)
  assert.equal(controller.update(.016,{...prefs,motionBlur:false}).shutter,0)
  const reduced=controller.update(.016,{...prefs,reducedMotion:true})
  assert.equal(reduced.aperture,0);assert.equal(reduced.shutter,0)
})

test('legacy settings cannot overwrite authored fixed default migration via validatedPreferences; other options unchanged',()=>{
  const saved={depthOfField:true,motionBlur:false,postprocessing:false,quality:2,volume:.4,unknown:'retain'}
  const defaults={depthOfField:false,motionBlur:true,postprocessing:true,quality:1,volume:1}
  const settings=validatedPreferences(defaults,saved)
  assert.equal(settings.depthOfField,true,'reproduce legacy override before migration')
  applyOpticalPreferences(settings,saved,gameSpec.visuals)
  assert.deepEqual(settings,{depthOfField:true,focusMode:'fixed',motionBlur:false,postprocessing:false,quality:2,volume:.4,opticalFocusVersion})
  settings.depthOfField=true // subsequent explicit checkbox opt-in
  const next=JSON.parse(JSON.stringify(preferenceRecord(saved,settings)))
  assert.equal(next.unknown,'retain')
  assert.deepEqual(opticalPreferences(next,gameSpec.visuals),{depthOfField:true,focusMode:'fixed',motionBlur:false})
})
