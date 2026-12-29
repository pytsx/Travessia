// Real production HTML options and persisted preference round-trip, no lab API.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync} from 'node:fs'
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
    const dof=page.getByRole('combobox',{name:'Profundidade de campo (HDR)'})
    assert.deepEqual(await dof.locator('option').evaluateAll(items=>items.map(o=>[o.value,o.text])),[['fixed','Fixo'],['off','Desligado']])
    assert.equal(await page.getByRole('combobox',{name:'Modo de profundidade de campo'}).count(),0)
    return [dof,page.getByRole('checkbox',{name:'Desfoque de movimento da câmera (HDR)'}),page.getByRole('slider',{name:'Distância nítida'}),page.getByRole('combobox',{name:'Intensidade do desfoque'})]
  }
  let [dof,motion,distance,intensity]=await options()
  assert.equal(await dof.inputValue(),'fixed');assert.ok(await motion.isChecked());assert.equal(await distance.inputValue(),'18');assert.equal(await intensity.inputValue(),'1');assert.deepEqual(await intensity.locator('option').allTextContents(),['Fraco','Médio','Forte'])
  // Both older dynamic and explicit off choices migrate to the two-mode menu.
  for(const version of [null,1,2,3])for(const enabled of [false,true]){
    await page.evaluate(([version,enabled])=>localStorage.setItem('comedia.settings',JSON.stringify({depthOfField:enabled,focusMode:'dynamic',opticalFocusVersion:version,motionBlur:false,postprocessing:true,quality:0})),[version,enabled])
    ;[dof,motion]=await options()
    assert.equal(await dof.inputValue(),enabled?'fixed':'off');assert.equal(await motion.isChecked(),false)
    assert.deepEqual(await page.evaluate(()=>{const p=JSON.parse(localStorage.getItem('comedia.settings'));return [p.depthOfField,p.motionBlur,p.opticalFocusVersion,p.focusMode]}),[enabled,false,4,'fixed'])
  }
  ;[dof,motion,distance,intensity]=await options()
  await dof.selectOption('fixed');await distance.fill('24');await intensity.selectOption('2')
  assert.equal(await distance.inputValue(),'24');assert.equal(await intensity.inputValue(),'2')
  await dof.selectOption('off');await motion.uncheck()
  assert.equal(await distance.isVisible(),false);assert.equal(await intensity.isVisible(),false)
  ;[dof,motion,distance,intensity]=await options()
  assert.equal(await dof.inputValue(),'off');assert.equal(await motion.isChecked(),false)
  await motion.check();await dof.selectOption('fixed')
  assert.equal(await distance.isVisible(),true);assert.equal(await intensity.isVisible(),true)
  assert.equal(await distance.inputValue(),'24');assert.equal(await intensity.inputValue(),'2')
  assert.deepEqual(await page.evaluate(()=>{const p=JSON.parse(localStorage.getItem('comedia.settings'));return [p.depthOfField,p.motionBlur,p.opticalFocusVersion,p.focusMode,p.focusDistance,p.focusIntensity]}),[true,true,4,'fixed',24,2])
  const captures=process.env.FOCUS_UI_SNAP_DIR
  if(captures){mkdirSync(captures,{recursive:true});await page.screenshot({path:captures+'/desktop.png'})}
  // Narrow touch layout through the same production menu, not a simulation
  // of the optics controller. The range and intensity remain available.
  const phone=await newNativeAudioPage(browser,{viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2,offline:true})
  phone.on('pageerror',e=>errors.push(e.message))
  await phone.goto(url);await phone.getByRole('button',{name:'Opções',exact:true}).tap()
  const phoneMode=phone.getByRole('combobox',{name:'Profundidade de campo (HDR)'})
  const phoneDistance=phone.getByRole('slider',{name:'Distância nítida'})
  const phoneIntensity=phone.getByRole('combobox',{name:'Intensidade do desfoque'})
  await phoneDistance.fill('14');await phoneIntensity.selectOption('2')
  assert.equal(await phoneDistance.inputValue(),'14');assert.equal(await phoneIntensity.inputValue(),'2')
  if(captures)await phone.screenshot({path:captures+'/mobile.png'})
  await phoneMode.selectOption('off');assert.equal(await phoneDistance.isVisible(),false)
  await phoneMode.selectOption('fixed');assert.equal(await phoneDistance.inputValue(),'14')
  await phone.close()
  assert.deepEqual(errors,[])
  console.log('Production HTML desktop and emulated touch fixed/off, controls, migration and reload PASS')
}finally{await browser.close()}
