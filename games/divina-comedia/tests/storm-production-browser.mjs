// Production HTML (no __TEST__, query, lab or internal Game access).
// Seed fixture is only ordinary saved data, loaded through the public atlas.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {fresh,key} from '../src/memoria.js'
const out=resolve(process.env.SNAP_DIR??'dist/storm-production-proof')
mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
  const page=await newNativeAudioPage(browser,{viewport:{width:900,height:568},offline:true})
  page.setDefaultTimeout(120000)
  const errors=[],requests=[]
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
  const data={...fresh('Tempestade prova',true),chapter:2,seeds:{2:234892}}
  const storageKey=key(data.name,data.free)
  await page.addInitScript(({data,storageKey})=>{
    if(!localStorage.getItem(storageKey)){
      localStorage.setItem(storageKey,JSON.stringify(data))
      localStorage.setItem('comedia.names',JSON.stringify([data.name]))
    }
    document.addEventListener('DOMContentLoaded',()=>{document.querySelector('#world').requestPointerLock=undefined})
  },{data,storageKey})
  const url=pathToFileURL(resolve('dist/index.html')).href
  await page.goto(url);assert.equal(await page.evaluate(()=>typeof window.lab),'undefined')
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.getByRole('button',{name:'Abrir atlas de '+data.name,exact:true}).click()
  await page.locator('.card').filter({hasText:'O vendaval'}).click()
  await page.waitForFunction(()=>!document.querySelector('#hud').hidden&&document.querySelector('#loading').hidden)
  await page.keyboard.press('KeyG');await page.keyboard.press('KeyG')
  await page.waitForFunction(()=>document.body.innerText.includes('Tempestade'))
  // A real production visit does not export its internal state. Read the
  // ordinary save produced by the public Pause action, and prove that the
  // physically active regional scheduler is checkpointed without a test URL.
  let checkpoint
  for(let k=0;k<6;k++){
    await page.waitForTimeout(7000)
    await page.keyboard.press('KeyP')
    await page.getByRole('button',{name:'Continuar',exact:true}).waitFor()
    checkpoint=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).levels[2].stormHazard,storageKey)
    assert(checkpoint&&checkpoint.session==='vendaval-234892')
    if(checkpoint.tick>=446&&checkpoint.serial>=1&&checkpoint.pending===null)break
    await page.getByRole('button',{name:'Continuar',exact:true}).click()
  }
  assert(checkpoint.tick>=446&&checkpoint.serial>=1&&checkpoint.pending===null)
  await page.screenshot({path:join(out,'normal-pause.png')})
  await page.getByRole('button',{name:'Continuar',exact:true}).click()
  await page.locator('#world').screenshot({path:join(out,'normal-storm.png')})
  assert.equal(page.url(),url);assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  writeFileSync(join(out,'report.json'),JSON.stringify({url,checkpoint,label:'Normal offline production HTML; no test hooks or query'},null,2))
  console.log('PASS original production menu/atlas/Tempestade: physical scheduler checkpoint',checkpoint.tick,checkpoint.serial)
}finally{await browser.close()}
