import test from 'node:test'
import assert from 'node:assert/strict'
import { launchNativeAudioBrowser, newNativeAudioPage, installNativeSilentSink } from '../tools/native-browser-audio.mjs'
import { installNativeSilentSink as original } from '../games/divina-comedia/tests/native-audio-browser.mjs'

// This test verifies only fixture plumbing. The actual native WebAudio DSP,
// analyser, playback clock, source-ended and HTML audio identity remain
// asserted by the existing real Chrome browser proof.
test('native browser fixture preserves launch options and selects one silent physical output flag',async()=>{
 const options={executablePath:'chrome',args:['--use-gl=angle','--disable-audio-output'],headless:true}
 let observed
 const chromium={launch:async value=>{observed=value;return 'browser'}}
 assert.equal(await launchNativeAudioBrowser(chromium,options),'browser')
 assert.deepEqual(observed,options)
 const ordinary={args:['--use-gl=angle']}
 await launchNativeAudioBrowser(chromium,ordinary)
 assert.deepEqual(observed.args,['--use-gl=angle','--disable-audio-output'])
 assert.deepEqual(ordinary.args,['--use-gl=angle'])
 assert.equal(installNativeSilentSink,original)
})
test('every new game page installs the actual native constructor option before use, fails closed on fixture error',async()=>{
 const calls=[],page={addInitScript:async script=>{calls.push('init');assert.equal(typeof script,'function')},close:async()=>{calls.push('close')}}
 const options={offline:true}
 const browser={newPage:async value=>{assert.equal(value,options);calls.push('page');return page}}
 assert.equal(await newNativeAudioPage(browser,options),page)
 assert.deepEqual(calls,['page','init'])
 page.addInitScript=async()=>{throw Error('Cannot configure browser')}
 await assert.rejects(newNativeAudioPage(browser,options),/Cannot configure browser/)
 assert.deepEqual(calls,['page','init','page','close'])
})
