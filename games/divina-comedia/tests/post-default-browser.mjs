import { launchNativeAudioBrowser, newNativeAudioPage } from '../../../tools/native-browser-audio.mjs'
// Real local browser proof, using the ordinary test HTML and its actual UI.
// CHROME_BIN=/path/to/chromium SNAP_DIR=/path node games/divina-comedia/tests/post-default-browser.mjs
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {fresh} from '../src/memoria.js'
const out=process.env.SNAP_DIR??'dist/post-default'
mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
  const page=await newNativeAudioPage(browser,{viewport:{width:860,height:520},offline:true})
  const issues=[];page.on('pageerror',e=>{issues.push(e.message);console.log('pageerror',e.message)});page.setDefaultTimeout(120000)
  const url=pathToFileURL('dist/test-index.html').href
  const load=async()=>{
    console.log('opening local test build')
    await page.goto(url,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.lab)
    console.log('menu loaded')
    await page.evaluate(()=>{lab.settings.quality=0;document.querySelector('#world').requestPointerLock=undefined})
  }
  const state=()=>page.evaluate(()=>({preferred:lab.settings.postprocessing,saved:JSON.parse(localStorage.getItem('comedia.settings')).postprocessing,
    actual:lab.view?.display.postprocessing??null,samples:lab.view?.display.post?.samples??0,
    glError:lab.view?.display.gl.getContext().getError()??0}))
  const options=async()=>{
    await page.getByRole('button',{name:'Opções',exact:true}).click()
    return page.getByRole('checkbox',{name:'Pós-processamento HDR (quando disponível)'})
  }
  async function start(){
    await page.getByRole('button',{name:'Modo livre',exact:true}).click()
    await page.evaluate(data=>{void lab.begin(data)},{...fresh('Prova HDR',true),seeds:{0:234890}})
    console.log('starting actual level')
    await page.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
    console.log('level ready',await state())
  }
  await load()
  let checkbox=await options()
  assert.ok(await checkbox.isChecked(),'fresh UI shows default on')
  await page.locator('button.btn.primary').filter({hasText:/^Voltar$/}).click()
  await start()
  await page.waitForFunction(()=>lab.view.display.post?.samples>=2)
  let initial=await state();assert.equal(initial.preferred,true);assert.equal(initial.actual,true);assert.equal(initial.saved,true);assert.equal(initial.glError,0)
  console.log('fresh default HDR',initial)
  await page.screenshot({path:join(out,'01-default-on.png')})
  await page.keyboard.press('b')
  let off=await state();assert.equal(off.actual,false);assert.equal(off.preferred,false);assert.equal(off.saved,false)
  await page.screenshot({path:join(out,'02-explicit-off.png')})
  await load()
  checkbox=await options();assert.equal(await checkbox.isChecked(),false,'explicit off persists across reload')
  await page.locator('button.btn.primary').filter({hasText:/^Voltar$/}).click()
  await start()
  off=await state();assert.equal(off.actual,false);assert.equal(off.preferred,false);assert.equal(off.saved,false);assert.equal(off.glError,0)
  console.log('explicit off after reload',off)
  await page.keyboard.press('b')
  await page.waitForFunction(()=>lab.view.display.post?.samples>=2)
  const on=await state();assert.equal(on.actual,true);assert.equal(on.saved,true);assert.equal(on.glError,0)
  await page.screenshot({path:join(out,'03-explicit-on.png')})
  await load()
  checkbox=await options();assert.ok(await checkbox.isChecked(),'explicit on persists across reload')
  await checkbox.uncheck();assert.equal((await state()).saved,false,'Options explicitly save off')
  await checkbox.check();assert.equal((await state()).saved,true,'Options explicitly save on')
  assert.deepEqual(issues,[])
  console.log('explicit on reload and Options both persist; real HDR/direct renderer PASS')
}finally{await browser.close()}
