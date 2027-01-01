// Dedicated A/B of the World canvas against the previous production shell.
// Same blank document, environment and map brush; no custom authoring APIs.
// Usage: node studio/workspace/world-canvas-browser.mjs A.html B.html [output]
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {blank} from '../world.js'
const [oldHtml,newHtml,output='dist/world-canvas']=process.argv.slice(2)
const skipExport=process.argv.includes('--skip-export') // explicit resource-limited local proof only
const arm=process.argv.find(x=>x.startsWith('--arm='))?.slice(6)
if(arm&&!['A','B'].includes(arm))throw Error('Arm inválido.')
if(!oldHtml||!newHtml)throw Error('Forneça os dois Studio HTMLs oficiais.')
await mkdir(output,{recursive:true})
async function compare(result){
  for(const key of ['baseline','afterAtmosphere','afterBrush'])assert.deepEqual(result.A[key],result.B[key])
  await writeFile(output+'/receipt.json',JSON.stringify(result,null,2))
  console.log('A/B documentos idênticos; ações por tarefa',result.A.actions,result.B.actions)
}
if(process.argv.includes('--compare-only')){
  const result={A:JSON.parse(await readFile(output+'/receipt-A.json','utf8')),B:JSON.parse(await readFile(output+'/receipt-B.json','utf8'))}
  if(!skipExport)assert.equal(result.B.export,'passed')
  await compare(result)
  process.exit(0)
}
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:180000,
 args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const result={}
const fixture={...blank(),relief:'flat',amplitude:0}
async function journey(html,visual){
 const context=await browser.newContext({viewport:{width:1440,height:900},offline:true,acceptDownloads:true})
 const page=await context.newPage();page.setDefaultTimeout(120000)
 const errors=[],external=[],actions=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url())})
 const load=async doc=>{
  await page.setInputFiles('#lab-file',{name:'world.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))})
  await page.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.'||document.querySelector('#lab-status').hasAttribute('data-error'))
  assert.equal(await page.locator('#lab-status').getAttribute('data-error'),null)
 }
 async function download(id){
  const [item]=await Promise.all([page.waitForEvent('download'),page.click('#'+id)])
  return item
 }
 const save=async()=>JSON.parse(await readFile(await(await download('lab-save')).path(),'utf8'))
 const click=async selector=>{await page.click(selector);actions.push(['click',selector])}
 const select=async(selector,value)=>{await page.selectOption(selector,value);actions.push(['select',selector,value])}
 const settled=()=>page.waitForFunction(()=>!document.querySelector('#ws-world-canvas')?.hasAttribute('aria-busy')&&
  !document.querySelector('#eco-panel')?.hasAttribute('aria-busy'))
 await page.goto(pathToFileURL(resolve(html)).href)
 await page.waitForSelector('#ws:not([inert])')
 await load(fixture)
 const baseline=await save()
 const started=Date.now()
 if(visual){
  await click('#ws-world-visual');await click('[data-mode=outdoor]');await settled()
  await click('[data-weather=rain]');await settled()
  // Native range receives a real pointer gesture. The browser determines
  // the value; no script writes the authoring document.
  const box=await page.locator('#wc-hour').boundingBox()
  const x=box.x+7+(box.width-14)*(18/23.9)
  await page.mouse.click(x,box.y+box.height/2);actions.push(['slider','target 18h'])
  await settled()
  assert.equal(await page.locator('#lab-env-hour').inputValue(),'18')
  await page.screenshot({path:output+'/B-mundo.png'})
 }else{
  await click('#ws-context button:has-text("Clima")')
  await select('#lab-env-mode','outdoor')
  await select('#lab-env-weather','rain')
  await page.fill('#lab-env-hour','18');await page.press('#lab-env-hour','Tab');actions.push(['numeric','hora 18'])
  await page.screenshot({path:output+'/A-mundo.png'})
 }
 const afterAtmosphere=await save()
 assert.equal(afterAtmosphere.environment.mode,'outdoor')
 assert.equal(afterAtmosphere.environment.weather,'rain')
 assert.equal(afterAtmosphere.environment.hour,18)
 const atmosphereMs=Date.now()-started
 if(visual)await click('[data-brush=meadow]')
 else {await click('#ws-ecology');await click('#eco-meadow')}
 await page.waitForSelector('#eco-map')
 const box=await page.locator('#eco-map').boundingBox()
 for(const [i,[x,z]] of [[-14,12],[0,9],[12,4]].entries()){
  await page.mouse.move(box.x+(.5+x/64)*box.width,box.y+(.5+z/64)*box.height,{steps:i?6:1})
  if(!i)await page.mouse.down()
 }
 await page.mouse.up();actions.push(['stroke','Campo']);await settled()
 await page.waitForFunction(()=>document.querySelector('#eco-message').textContent.length>0)
 const afterBrush=await save()
 assert.equal(afterBrush.ecology.strokes.length,1)
 await page.screenshot({path:output+'/'+(visual?'B':'A')+'-campo.png'})
 const totalMs=Date.now()-started
 if(visual){
  // Reversibility of the same shared history and JSON reopening.
  await page.click('#lab-undo');assert.deepEqual(await save(),afterAtmosphere)
  await page.click('#lab-redo');assert.deepEqual(await save(),afterBrush)
  await page.click('#eco-close')
  await load(afterBrush);assert.deepEqual(await save(),afterBrush)
  await page.click('#lab-play');await page.waitForSelector('#ws[data-play]')
  await page.keyboard.press('Escape');await page.waitForSelector('#ws:not([data-play])')
  assert.deepEqual(await save(),afterBrush)
  if(!skipExport){
   const game=await download('lab-publish')
   const published=output+'/B-jogo.html';await game.saveAs(published)
   assert.ok((await readFile(published)).length>1000)
   await page.close()
   const gamePage=await context.newPage();gamePage.setDefaultTimeout(120000)
   gamePage.on('pageerror',e=>errors.push(e.message))
   gamePage.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url())})
   await gamePage.goto(pathToFileURL(resolve(published)).href)
   await gamePage.waitForFunction(()=>document.getElementById('lab-player-motion')?.dataset.carried!==undefined)
   assert.equal(await gamePage.locator('#ws').count(),0)
   assert.equal(await gamePage.locator('#ws-world-canvas').count(),0)
   assert.deepEqual(await gamePage.locator('#travessia-world').evaluate(e=>JSON.parse(e.textContent)),afterBrush)
   await gamePage.screenshot({path:output+'/B-exportado.png'})
   await gamePage.close()
  }
 }
 assert.deepEqual(errors,[])
 assert.deepEqual(external,[])
 await context.close()
 return {baseline,afterAtmosphere,afterBrush,actions,atmosphereMs,totalMs,errors,external,export:visual?(skipExport?'not attempted (explicit resource limitation)':'passed'):'not requested'}
}
try{
 if(arm){
  result[arm]=await journey(arm==='A'?oldHtml:newHtml,arm==='B')
  await writeFile(output+'/receipt-'+arm+'.json',JSON.stringify(result[arm],null,2))
 }else{
  result.A=await journey(oldHtml,false)
  result.B=await journey(newHtml,true)
 await compare(result)
 }
}finally{await browser.close()}
