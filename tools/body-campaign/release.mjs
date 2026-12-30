// Smoke test of the normal, self-contained release, without a test bundle.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../native-browser-audio.mjs'

const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
try{
  const page=await newNativeAudioPage(browser,{offline:true,viewport:{width:1280,height:800}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  page.setDefaultTimeout(90000)
  await page.goto(pathToFileURL(process.argv[2]??'dist/index.html').href)
  for(const expected of [false,true,false]){
    const settings=page.getByRole('button',{name:'Opções',exact:true})
    await settings.waitFor()
    assert.deepEqual(await page.locator('#menu button').allTextContents(),['Campanha','Modo livre','Opções','Créditos'])
    assert.deepEqual(await page.evaluate(()=>[typeof window.lab,typeof window.bodyLog,typeof window.readPatrol]),
      ['undefined','undefined','undefined'])
    await settings.click()
    const option=page.locator('label').filter({hasText:'Corpo físico dos Dízimos'}).locator('input')
    assert.equal(await option.isChecked(),expected)
    if(expected)await option.uncheck()
    else await option.check()
    await page.reload()
  }
  assert.deepEqual(errors,[])
  console.log('Offline production menu, isolated diagnostics and persisted opt-in PASS')
}finally{await browser.close()}
