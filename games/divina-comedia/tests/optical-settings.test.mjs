import test from 'node:test'
import assert from 'node:assert/strict'
import {gameSpec} from '../game.js'
import {opticalPreferences,applyOpticalPreferences,opticalFocusVersion,focusConfiguration,campaignOpticalProfile,focusIntensities} from '../src/settings.js'
import {preferenceRecord,validatedPreferences} from '@travessia/engine'
import {createCameraOptics} from '@travessia/engine/graphics'
test('new campaign default is fixed 18m; older dynamic preferences migrate to fixed; explicit off survives',()=>{
  for(const saved of [undefined,null,{}, {quality:0},{depthOfField:'false',motionBlur:null},{depthOfField:true},{depthOfField:true,opticalFocusVersion:1}])
    assert.deepEqual(opticalPreferences(saved,gameSpec.visuals),{depthOfField:true,focusMode:'fixed',focusDistance:18,focusIntensity:1,motionBlur:true})
  for(const depthOfField of [false,true])for(const motionBlur of [false,true])for(const focusMode of ['fixed','dynamic','invalid',undefined])for(const version of [undefined,1,2,3,opticalFocusVersion]){
    const saved=JSON.parse(JSON.stringify(preferenceRecord({quality:2,future:'preserve'},{depthOfField,focusMode,motionBlur,opticalFocusVersion:version})))
    assert.deepEqual(opticalPreferences(saved,gameSpec.visuals),{depthOfField,focusMode:'fixed',focusDistance:18,focusIntensity:1,motionBlur})
    assert.equal(saved.future,'preserve');assert.equal(saved.quality,2)
  }
  assert.deepEqual(opticalPreferences(null,{}),{depthOfField:false,focusMode:'fixed',focusDistance:18,focusIntensity:1,motionBlur:false})
})
test('actual declared default is bounded and cannot defeat reduced motion; either preference can be toggled independently',()=>{
  const prefs=opticalPreferences(null,gameSpec.visuals),controller=createCameraOptics(campaignOpticalProfile(gameSpec.visuals,prefs))
  const active=controller.update(.016,{...prefs,quality:1})
  assert.equal(active.aperture,.30);assert.equal(active.farFocus,18);assert.equal(active.farStrength,1.65);assert.equal(active.shutter,.18)
  assert.equal(controller.update(.016,{...prefs,depthOfField:true}).aperture,.30)
  assert.equal(active.maxBlur,2.5);assert.equal(active.maxMotion,5)
  assert.equal(controller.update(.016,{...prefs,depthOfField:false}).aperture,0)
  assert.equal(controller.update(.016,{...prefs,depthOfField:false}).farFocus,null)
  assert.equal(controller.update(.016,{...prefs,focusMode:'dynamic'}).farFocus,null)
  assert.equal(controller.update(.016,{...prefs,motionBlur:false}).shutter,0)
  const reduced=controller.update(.016,{...prefs,reducedMotion:true})
  assert.equal(reduced.aperture,0);assert.equal(reduced.shutter,0)
})

test('migration after validatedPreferences preserves explicit enable/disable and other options',()=>{
  const saved={depthOfField:true,motionBlur:false,postprocessing:false,quality:2,volume:.4,unknown:'retain'}
  const defaults={depthOfField:false,motionBlur:true,postprocessing:true,quality:1,volume:1}
  const settings=validatedPreferences(defaults,saved)
  assert.equal(settings.depthOfField,true,'reproduce legacy override before migration')
  applyOpticalPreferences(settings,saved,gameSpec.visuals)
  assert.deepEqual(settings,{depthOfField:true,focusMode:'fixed',focusDistance:18,focusIntensity:1,motionBlur:false,postprocessing:false,quality:2,volume:.4,opticalFocusVersion})
  settings.depthOfField=false // subsequent explicit off
  const next=JSON.parse(JSON.stringify(preferenceRecord(saved,settings)))
  assert.equal(next.unknown,'retain')
  assert.deepEqual(opticalPreferences(next,gameSpec.visuals),{depthOfField:false,focusMode:'fixed',focusDistance:18,focusIntensity:1,motionBlur:false})
})

test('distance and intensity persist independent of mode, invalid values fail to default, quality caps preserved',()=>{
  for(const invalid of [undefined,null,'18',NaN,Infinity,-1,41,18.5]){
    assert.deepEqual(focusConfiguration({focusDistance:invalid,focusIntensity:invalid}),{focusDistance:18,focusIntensity:1})
  }
  for(const distance of [8,18,24,40])for(const intensity of [0,1,2])for(const enabled of [false,true]){
    const saved={depthOfField:enabled,focusMode:'dynamic',focusDistance:distance,focusIntensity:intensity,opticalFocusVersion}
    const prefs=opticalPreferences(saved,gameSpec.visuals),p=campaignOpticalProfile(gameSpec.visuals,prefs)
    assert.equal(prefs.focusMode,'fixed');assert.equal(p.farFocus,distance)
    assert.equal(p.maxBlur,focusIntensities[intensity].maxBlur)
    assert.equal(p.farStrength,focusIntensities[intensity].farStrength)
    const controller=createCameraOptics(p)
    for(const quality of [0,1,2]){
      const active=controller.update(.016,{...prefs,quality})
      assert.equal(active.farFocus,enabled?distance:null)
      assert.equal(active.maxBlur,Math.min([3,5,8][quality],p.maxBlur))
    }
  }
  const baseline=campaignOpticalProfile(gameSpec.visuals,{focusDistance:24,focusIntensity:0})
  assert.equal(baseline.farFocus,24);assert.equal(baseline.farStrength,1.2);assert.equal(baseline.maxBlur,2.5)
  const controller=createCameraOptics(baseline),strong=campaignOpticalProfile(gameSpec.visuals,{focusDistance:18,focusIntensity:2})
  controller.setProfile(strong)
  const active=controller.update(1,{quality:1})
  assert.equal(active.farFocus,18);assert.equal(active.maxBlur,5);assert.equal(active.farStrength,2)
})
