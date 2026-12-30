// Ordinary campaign native browser proof: actual M/Atlas, Tab and mobile
// Pausa/Atlas entries. Normal coherent front checkpoint, read-only Game
// diagnostics and real UI events; no weather or position writes in browser.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {Game} from '../src/jogo.js'
import {fresh,key} from '../src/memoria.js'
const out=resolve(process.env.SNAP_DIR??'dist/carta-clima-proof');mkdirSync(out,{recursive:true})
const data={...fresh('Atlas Climatempo'),origin:'fire',difficulty:.57,seeds:{0:1295,1:1296}}
const fixture=new Game(data);fixture.mode='play';fixture.time=190;fixture.climate.update(190,fixture.p.x,fixture.p.z,190);fixture.materialState?.step();fixture.save();fixture.disposeMotion();fixture.disposeForestVisit()
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
async function run(mobile){
 const label=mobile?'touch':'desktop',p=await newNativeAudioPage(browser,{viewport:{width:mobile?844:1000,height:mobile?390:650},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,offline:true})
 p.setDefaultTimeout(120000);const errors=[],network=[],layers=[]
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.addInitScript(({data,k,mobile})=>{
  localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]));localStorage.setItem('comedia.settings',JSON.stringify({quality:0,vol:0,music:0,voices:false,third:false,postprocessing:true}))
  if(!mobile)Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
  window.trusted=0;for(const type of ['keydown','pointerdown','change'])document.addEventListener(type,e=>{if(e.isTrusted)window.trusted++},true)
 },{data,k:key(data.name,false),mobile})
 const click=loc=>mobile?loc.tap():loc.click()
 const canvas=p.locator('.map-grid canvas')
 const snapshot=()=>p.evaluate(()=>{const g=lab.game,o=g.p;return {time:g.time,fieldTime:g.climate.fieldTime,revision:g.climate.field.revision,clock:g.climate.checkpoint(),soil:g.materialState?.moisture.checkpoint(),pose:[o.x,o.z,o.y,o.yaw],spells:g.data.spells,local:g.climate.sampleAt(o.x,o.z),gl:lab.view.gl.getContext().getError(),trusted:window.trusted}})
 const checksum=()=>canvas.evaluate(c=>{
  const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let x=2166136261
  for(const b of d)x=Math.imul(x^b,16777619)>>>0
  return x>>>0
 })
 const screenshot=name=>p.screenshot({path:join(out,label+'-'+name+'.png'),animations:'disabled'})
 try{
  await p.goto(pathToFileURL(resolve('dist/test-index.html')).href)
  await click(p.getByRole('button',{name:'Campanha',exact:true}));await click(p.getByRole('button',{name:'Continuar · Selva Escura',exact:true}))
  await p.waitForFunction(()=>document.querySelector('#loading').hidden)
  if(await p.evaluate(()=>!!lab.film)){try{await click(p.locator('#skip'))}catch(e){if(await p.evaluate(()=>!!lab.film))throw e}}
  await p.waitForFunction(()=>lab.game?.mode==='play'&&!lab.film&&!document.querySelector('#hud').hidden)
  if(mobile){await p.locator('.travessia-touch').waitFor({state:'visible'});await click(p.locator('.travessia-touch button[data-pad="9"]'));await click(p.getByRole('button',{name:'Atlas',exact:true}))}
  else await p.keyboard.press('KeyM')
  await click(p.getByRole('button',{name:'Climatempo · Mapas regionais',exact:true}))
  await canvas.waitFor({state:'visible'})
  const select=p.getByLabel('Camada do mapa'),names=await select.locator('option').evaluateAll(rows=>rows.map(r=>[r.value,r.textContent]))
  assert.deepEqual(names.map(r=>r[0]),['terrain','rain','wind','humidity','cloud','storm','fog','pressure','temperature','gust','moisture'])
  assert.equal(await select.inputValue(),'rain')
  const before=await snapshot()
  assert(before.local.rain>.25,'actual automatic rainy front')
  assert.equal(await canvas.getAttribute('aria-label'),'Mapa de chuva com sua posição, ponte, passagem e objetivo')
  const legend=p.locator('.map-layer-legend'),local=p.locator('.map-layer-local')
  assert.equal(await local.textContent(),'Na sua posição: '+Math.round(before.local.rain*100)+'%')
  for(const id of names.map(r=>r[0])){
   await select.selectOption(id)
   const hash=await checksum(),text=await legend.textContent(),state=await snapshot()
   assert.deepEqual(state.clock,before.clock);assert.deepEqual(state.soil,before.soil);assert.deepEqual(state.pose,before.pose)
   assert.equal(state.time,before.time);assert.equal(state.fieldTime,before.fieldTime);assert.equal(state.revision,before.revision);assert.equal(state.spells,before.spells)
   assert.equal(state.gl,0)
   if(id==='terrain')assert.equal(await legend.isVisible(),false)
   else{assert.equal(await legend.isVisible(),true);assert(text.includes('Grade original de 10 m'));if(id==='wind')assert(text.includes('não km/h'));if(id==='temperature')assert(text.includes('não graus Celsius'));if(id==='pressure')assert(text.includes('não hPa'))}
   layers.push({id,hash,text})
   if(['terrain','rain','wind','moisture'].includes(id))await screenshot(id)
  }
  assert(new Set(layers.map(l=>l.hash)).size>=9,'real layer presentation must visibly differ')
  await select.selectOption('terrain');assert.equal(await checksum(),layers[0].hash,'original map restored exactly at same paused instant')
  await click(p.getByRole('button',{name:'Retomar',exact:true}))
  await p.waitForFunction(t=>lab.game.time>t+.15,before.time)
  assert.equal(await p.locator('.map-grid').isVisible(),false)
  if(!mobile){
   await p.keyboard.press('Tab');await canvas.waitFor({state:'visible'});assert.equal(await p.getByLabel('Camada do mapa').inputValue(),'terrain')
   assert.equal(await canvas.getAttribute('aria-label'),'Mapa topográfico com sua posição, ponte, passagem e objetivo')
   await click(p.getByRole('button',{name:'Retomar',exact:true}))
  }
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  console.log('ATLAS NATIVE',JSON.stringify({label,layers:layers.map(l=>l.id),fieldTime:before.fieldTime,rain:before.local.rain,hashes:layers.map(l=>l.hash),errors,network}))
  writeFileSync(join(out,label+'.json'),JSON.stringify({label,names,layers,before,errors,network},null,2))
 }catch(e){writeFileSync(join(out,label+'-failure.json'),JSON.stringify({message:e.message,layers,errors,network},null,2));throw e}
 finally{await p.close()}
}
try{for(const mobile of process.env.ATLAS_MOBILE==='1'?[true]:process.env.ATLAS_MOBILE==='0'?[false]:[false,true])await run(mobile)}finally{await browser.close()}
