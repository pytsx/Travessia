// Real production HTML options and persisted preference round-trip, no lab API.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
  const page=await newNativeAudioPage(browser,{viewport:{width:760,height:460},offline:true})
  page.setDefaultTimeout(60000)
  const errors=[];page.on('pageerror',e=>errors.push(e.message))
  const url=pathToFileURL(process.env.OPTICS_RELEASE_HTML??'dist/index.html').href
  const options=async()=>{
    await page.goto(url);await page.getByRole('button',{name:'Opções',exact:true}).click()
    assert.equal(await page.evaluate(()=>typeof window.lab),'undefined','Not production HTML')
    return [page.getByRole('checkbox',{name:'Profundidade de campo dinâmica (HDR)'}),
      page.getByRole('checkbox',{name:'Desfoque de movimento da câmera (HDR)'})]
  }
  let [dof,motion]=await options()
  assert.equal(await dof.isChecked(),false);assert.ok(await motion.isChecked())
  // Historical versions persisted their old automatic on value. This raw
  // saved record must migrate to off even though it contains true.
  await page.evaluate(()=>localStorage.setItem('comedia.settings',JSON.stringify({depthOfField:true,motionBlur:true,postprocessing:true,quality:0})))

  ;[dof,motion]=await options()
  assert.equal(await dof.isChecked(),false);assert.equal(await motion.isChecked(),true)
  await dof.check();await motion.uncheck()
  ;[dof,motion]=await options()
  assert.equal(await dof.isChecked(),true);assert.equal(await motion.isChecked(),false)
  await motion.check()
  assert.deepEqual(await page.evaluate(()=>{const p=JSON.parse(localStorage.getItem('comedia.settings'));return [p.depthOfField,p.motionBlur,p.opticalFocusVersion]}),[true,true,2])
  assert.deepEqual(errors,[])
  console.log('Production HTML default and independent options reload PASS')
}finally{await browser.close()}
