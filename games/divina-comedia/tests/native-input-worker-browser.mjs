// Standalone causal proof. This uses the very same strict gameplay oracle
// as the full journey, with a test-only parent event-loop block on every D acquisition attempt.
// No production settings or CI timing thresholds are altered.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {installNativeSilentSink} from './native-audio-browser.mjs'
import {fresh} from '../src/memoria.js'
import {checkDoubleTapDash} from './double-tap-browser.mjs'

const browser=await chromium.launch({cdpPort:0,executablePath:process.env.CHROME_BIN||undefined,args:[
  '--remote-debugging-address=127.0.0.1','--use-gl=angle','--use-angle=swiftshader','--enable-webgl',
  '--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output',
]})
try{
  const page=await browser.newPage({viewport:{width:860,height:520},offline:true})
  await installNativeSilentSink(page);page.setDefaultTimeout(90000)
  const issues=[]
  page.on('pageerror',error=>issues.push(error.message))
  page.on('console',message=>{if(message.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(message.text()))issues.push(message.text())})
  page.on('request',request=>{if(/^https?:/.test(request.url()))issues.push(request.url())})
  await page.goto(pathToFileURL(resolve(process.env.NATIVE_INPUT_HTML??'dist/test-index.html')).href+'?fps=1')
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.evaluate(data=>{lab.settings.quality=0;document.querySelector('#world').requestPointerLock=undefined;void lab.begin(data)},{...fresh('Prova de entrada nativa',true),chapter:3,seeds:{3:234890}})
  await page.waitForFunction(()=>lab.game?.mode==='play'&&lab.game.entered>.45&&!lab.film&&document.querySelector('#loading').hidden)
  assert.equal(await page.evaluate(()=>lab.view.display.postprocessing),true)
  // Same temporary preference path already used by the full timing fixture.
  await page.keyboard.press('b')
  assert.equal(await page.evaluate(()=>!lab.view.display.postprocessing&&!lab.settings.postprocessing),true)
  await checkDoubleTapDash(page)
  let blocks=0,elapsed=0
  const blockedProof=await checkDoubleTapDash(page,{onFirstSend(letter){if(letter==='D'){
    const start=performance.now();Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,350);elapsed=performance.now()-start;blocks++
  }}})
  const d=blockedProof.find(r=>r.letter==='D'&&!r.late);assert.ok(d&&d.receipts.at(-1).outcome==='accepted');assert.equal(blocks,d.receipts.length);assert.ok(elapsed>=350,'positive control did not block the parent event loop')
  await page.keyboard.press('b')
  assert.equal(await page.evaluate(()=>lab.view.display.postprocessing&&lab.settings.postprocessing),true)
  assert.deepEqual(issues,[])
  console.log('Native input worker: original strict acceptance, deliberate late rejection and blocked-parent control PASS', {blocks,elapsed})
}finally{await browser.close()}
