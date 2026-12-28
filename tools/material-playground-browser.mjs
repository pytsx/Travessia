// Ordinary production HTML, trusted keyboard/touch inputs and actual DOM
// receipts. No test-only Game access or programmatically injected actions.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
const file=resolve(process.env.MATERIAL_PLAYGROUND_HTML||'dist/material-playground.html')
const out=resolve(process.env.SNAP_DIR||'dist/material-playground-proof');mkdirSync(out,{recursive:true})
const modes=process.env.MATERIAL_PLAYGROUND_CASES?.split(',')??['desktop','mobile']
for(const mode of modes){
 const mobile=mode==='mobile'
 const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
 try{
  const page=await newNativeAudioPage(browser,{viewport:{width:mobile?844:1180,height:mobile?390:700},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,offline:true})
  page.setDefaultTimeout(120000)
  const errors=[],network=[]
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop/i.test(m.text()))errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await page.addInitScript(({mobile})=>{
   if(!mobile)Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
   localStorage.setItem('comedia.settings',JSON.stringify({quality:0,vol:0,music:0,voices:false,motion:false}))
   window.playgroundInputs=[]
   for(const type of ['keydown','pointerdown','pointerup'])document.addEventListener(type,e=>{if(e.isTrusted)window.playgroundInputs.push({type,key:e.code??null,pointer:e.pointerType??null,target:e.target?.getAttribute?.('data-pad')??null})},true)
  },{mobile})
  await page.goto(pathToFileURL(file).href+'?materialPlayground=1'+(mobile?'&mobile=1':''))
  const menu=page.getByRole('button',{name:/Laboratório · atrito dos materiais/})
  await menu.click()
  const state=page.locator('#materialPlaygroundState'),rows=page.locator('#materialPlaygroundRows')
  await page.waitForFunction(()=>document.getElementById('materialPlaygroundState')?.textContent.includes('Pressione'))
  await page.screenshot({path:join(out,mode+'-ready.png')})
  const ready=await rows.textContent()
  assert.match(ready,/Areia\s+0\.00 m/);assert.match(ready,/Terra\s+0\.00 m/);assert.match(ready,/Pedra\s+0\.00 m/)
  if(mobile){
   const impulse=page.getByRole('button',{name:'Impulso',exact:true})
   await impulse.tap()
  }else{
   await page.keyboard.press('KeyE')
  }
  await page.waitForFunction(()=>document.getElementById('materialPlaygroundState')?.textContent.includes('Resultado'))
  const final=await rows.textContent()
  assert.match(final,/Areia\s+1\.61 m\s+·\s+μ 0\.48/);assert.match(final,/Terra\s+1\.35 m\s+·\s+μ 0\.68/);assert.match(final,/Pedra\s+1\.21 m\s+·\s+μ 0\.82/)
  await page.screenshot({path:join(out,mode+'-finished.png')})
  // Trusted repeated input must leave the already completed native trial's
  // fixed endpoint receipt unchanged. CPU fixture also proves accepted count.
  if(mobile){await page.getByRole('button',{name:'Impulso',exact:true}).tap();await page.getByRole('button',{name:'Impulso',exact:true}).tap()}
  else{await page.keyboard.press('KeyE');await page.keyboard.press('KeyE')}
  await page.waitForTimeout(700)
  assert.equal(await rows.textContent(),final)
  assert.match(await state.textContent(),/Resultado/)
  const receipt=await page.evaluate(()=>({production:!window.lab,inputs:window.playgroundInputs,touch:!!document.querySelector('.travessia-touch:not([hidden])'),campaignKeys:Object.keys(localStorage).filter(k=>k.startsWith('comedia.1.'))}))
  assert.equal(receipt.production,true);assert.equal(receipt.touch,mobile);assert.deepEqual(receipt.campaignKeys,[])
  assert.ok(receipt.inputs.some(i=>mobile?i.pointer==='touch'&&i.target==='7':i.key==='KeyE'))
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  writeFileSync(join(out,mode+'-proof.json'),JSON.stringify({mode,ready,final,receipt,errors,network},null,2))
  console.log('Actual material playground',JSON.stringify({mode,ready,final,receipt,errors,network}))
 }finally{await browser.close()}
}
