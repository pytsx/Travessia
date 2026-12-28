import test from 'node:test'
import assert from 'node:assert/strict'
import {createCameraOptics} from '../engine/src/camera-optics.js'
import {blank,validate} from '../studio/world.js'
import {history} from '../studio/history.js'
import {defaultPlayProfile,validatePlayProfile,resolvePlayOptics,createStudioOpticsProfile} from '../studio/play-profile.js'
import {createPlayProfileAuthor} from '../studio/play-profile-panel.js'

const authored=focus=>{const profile=structuredClone(defaultPlayProfile);profile.feedback.focusDistance=focus;return profile}
function display(hdr=true){
  const optics=createCameraOptics(),opticalPrefs={depthOfField:false,motionBlur:false,reducedMotion:false,paused:false}
  let resets=0,writes=0
  return {optics,opticalPrefs,postprocessing:hdr,post:{reset:()=>resets++},
    setOpticalPreferences(prefs){writes++;Object.assign(opticalPrefs,prefs)},
    sample(quality=1){return optics.update(0,{...opticalPrefs,quality})},
    get resets(){return resets},get writes(){return writes}}
}
test('optional v1 manual focus admits only engine distance range or neutral zero; old schema exact',()=>{
  const legacy=structuredClone(defaultPlayProfile),bytes=JSON.stringify(legacy)
  assert.equal(JSON.stringify(validatePlayProfile(legacy)),bytes)
  for(const n of [0,.2,4,200])assert.equal(validatePlayProfile(authored(n)).feedback.focusDistance,n)
  for(const n of [-1,.01,.1999,200.0001,Infinity,NaN,null,undefined,'4',false])assert.throws(()=>validatePlayProfile(authored(n)),/Perfil/)
  const profile=authored(4),before=JSON.stringify(profile)
  assert.deepEqual(resolvePlayOptics(profile,{hdrActive:true}),{focus:4,enabled:true,reason:'active'})
  assert.equal(resolvePlayOptics(profile,{hdrActive:false}).reason,'hdr')
  assert.equal(resolvePlayOptics(profile,{hdrActive:true,reducedMotion:true}).reason,'motion')
  assert.equal(resolvePlayOptics(legacy,{hdrActive:true}).reason,'off')
  assert.equal(JSON.stringify(profile),before)
})
test('actual engine optics: legacy/unsupported/reduced motion performs no effect or HDR mutation; manual focus reaches same compositor parameters',()=>{
  const legacy=display(),nativeNeutral=legacy.sample()
  assert.equal(createStudioOpticsProfile(legacy),null)
  assert.equal(createStudioOpticsProfile(legacy,authored(0)),null)
  assert.equal(legacy.writes,0);assert.equal(legacy.resets,0)
  const unavailable=display(false)
  assert.equal(createStudioOpticsProfile(unavailable,authored(4)),null)
  assert.equal(unavailable.postprocessing,false);assert.equal(unavailable.writes,0)
  const noMotion=authored(4);noMotion.feedback.motion=false
  const disabled=display(),noEffect=createStudioOpticsProfile(disabled,noMotion)
  noEffect.update({});noEffect.dispose();assert.equal(disabled.writes,0)
  const hdr=display(),before={...hdr.opticalPrefs},owner=createStudioOpticsProfile(hdr,authored(4))
  owner.update({reducedMotion:true});assert.equal(hdr.writes,0);assert.equal(hdr.resets,0)
  assert.deepEqual(hdr.sample(),nativeNeutral)
  owner.update({reducedMotion:false})
  const sample=hdr.sample()
  assert.equal(sample.enabled,true);assert.equal(sample.focus,4);assert.equal(sample.aperture,.7);assert.equal(sample.shutter,0)
  assert.deepEqual([0,1,2].map(q=>hdr.sample(q).maxBlur),[3,4,4])
  owner.update({reducedMotion:false});assert.equal(hdr.writes,1);assert.equal(hdr.resets,1)
  owner.update({reducedMotion:true})
  const neutral=hdr.sample()
  assert.equal(neutral.enabled,false);assert.equal(neutral.aperture,0);assert.equal(neutral.shutter,0)
  assert.deepEqual(hdr.opticalPrefs,before)
  owner.update({reducedMotion:false});assert.equal(hdr.sample().focus,4)
  owner.dispose();owner.dispose();owner.update({})
  const after=hdr.sample()
  assert.equal(after.enabled,false);assert.equal(after.aperture,0);assert.equal(after.shutter,0);assert.equal(after.focus,null)
  assert.deepEqual(hdr.opticalPrefs,before);assert.equal(hdr.resets,4);assert.equal(hdr.writes,4);assert.equal(hdr.postprocessing,true)
})
test('actual world validation/history and publishing JSON retain only authored focus, no new default or hardware fields',()=>{
  const legacy=blank(),bytes=JSON.stringify(legacy)
  const h=history(legacy,{load:validate,validate})
  let edits=0,playing=false
  const author=createPlayProfileAuthor({document:()=>h.document,edit:fn=>{edits++;h.edit(fn)},canEdit:()=>!playing})
  assert.equal(author.update('feedback','focusDistance',0),false);assert.equal(edits,0)
  assert.equal(JSON.stringify(h.document),bytes)
  assert.equal(author.update('feedback','focusDistance',4),true)
  const saved=h.document
  for(const bad of [.1,NaN,Infinity,201,null])assert.throws(()=>author.update('feedback','focusDistance',bad))
  assert.equal(edits,1)
  h.undo();assert.equal(JSON.stringify(h.document),bytes)
  h.redo();assert.deepEqual(h.document,saved)
  playing=true;assert.throws(()=>author.update('feedback','focusDistance',6));assert.equal(edits,1)
  // Same actual world validator and JSON envelope used by serializeWorld(),
  // loadWorld() and the published application's embedded document.
  const serialized=JSON.stringify({...validate(h.document),models:{}}).replaceAll('<','\\u003c')
  const {models,...reopened}=JSON.parse(serialized)
  assert.deepEqual(models,{});assert.deepEqual(validate(reopened),saved)
  const native=display(),view=createStudioOpticsProfile(native,reopened.playProfile)
  view.update({reducedMotion:false});assert.equal(native.sample().focus,4)
  view.dispose();assert.deepEqual(reopened,saved);assert.equal(JSON.stringify(h.document),JSON.stringify(saved))
  playing=false;assert.equal(author.reset(),true);assert.equal(JSON.stringify(h.document),bytes)
})
