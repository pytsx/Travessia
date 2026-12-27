import { launchNativeAudioBrowser, newNativeAudioPage } from '../../../tools/native-browser-audio.mjs'
// Production artifact, normal campaign menu and physical keyboard inputs.
// Start from an existing completed Selva save (no connection checkpoint).
// No test query, no window.lab, no E, no direct actor manipulation.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const page=await newNativeAudioPage(browser,{viewport:{width:860,height:520},offline:true})
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500))})
page.setDefaultTimeout(180000)
const profile={name:'Prova Ponte Normal',free:false,chapter:0,origin:'ice',difficulty:.57,kills:1,assists:0,deaths:0,blades:0,spells:0,parries:0,stars:[],choices:{},done:false,seeds:{0:234890,1:234891},levels:{0:{taken:[0,1,2],dead:[3],heard:false}}}
try{
  await page.addInitScript(profile=>{
    localStorage.setItem('comedia.names',JSON.stringify([profile.name]))
    localStorage.setItem('comedia.1.campanha.'+profile.name.toLowerCase(),JSON.stringify(profile))
    localStorage.setItem('comedia.settings',JSON.stringify({quality:0,vol:0,music:0,voices:false}))
    // Embedded file playback does not require grabbing the test mouse.
    Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
  },profile)
  await page.goto(pathToFileURL('dist/index.html').href)
  assert.equal(new URL(page.url()).search,'')
  assert.equal(await page.evaluate(()=>typeof window.lab),'undefined')
  await page.getByRole('button',{name:'Campanha',exact:true}).click()
  await page.getByRole('button',{name:'Continuar · Selva Escura',exact:true}).click()
  await page.waitForFunction(()=>document.querySelector('#loading').hidden)
  if(await page.locator('#skip').isVisible())await page.locator('#skip').click()
  await page.waitForFunction(()=>!document.querySelector('#hud').hidden&&document.querySelector('#task').textContent.includes('Atravesse o arco'))
  const before=await page.evaluate(name=>JSON.parse(localStorage.getItem('comedia.1.campanha.'+name.toLowerCase())),profile.name)
  assert.equal(before.chapter,0);assert.ok(!before.connection)
  await page.keyboard.down('Shift');await page.keyboard.down('w')
  try{await page.waitForFunction(()=>document.querySelector('#task').textContent.includes('Atravesse a ponte'),{},{timeout:180000})}
  finally{await page.keyboard.up('w');await page.keyboard.up('Shift')}
  const after=await page.evaluate(name=>JSON.parse(localStorage.getItem('comedia.1.campanha.'+name.toLowerCase())),profile.name)
  assert.equal(after.chapter,0);assert.equal(after.connection.id,'selva-aqueronte');assert.deepEqual(after.connection.defeated,[])
  assert.ok(await page.locator('#loading').isHidden())
  assert.deepEqual(errors,[])
  console.log('Production campaign UI: walk-through persisted first native bridge checkpoint, no query or lab')
}finally{await browser.close()}
