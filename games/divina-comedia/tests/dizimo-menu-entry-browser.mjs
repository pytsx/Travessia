// New no-query ordinary menu visit acceptance. Actual UI and controls only.
// Prior exact paid two-guard native receipt remains separate; no body edit.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
const file=resolve(process.env.DIZIMO_HTML??'dist/research-preview.html')
const out=resolve(process.env.DIZIMO_OUT??'dist/dizimo-menu-proof')
await mkdir(out,{recursive:true})
for(const mode of (process.env.DIZIMO_MENU_MODES??'desktop,mobile').split(',')){
 const mobile=mode==='mobile',errors=[],network=[]
 let page,stage='open',cdp
 const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,timeout:180000,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
 const click=async name=>{const b=page.getByRole('button',{name,exact:true});if(mobile)await b.tap();else await b.click({noWaitAfter:true})}
 const wait=(fn,arg,timeout=120000)=>page.waitForFunction(fn,arg,{polling:40,timeout})
 const body=()=>page.locator('#dizimoPreviewHud').evaluate(e=>({...e.dataset,tick:+e.dataset.tick,playerX:+e.dataset.playerX,playerZ:+e.dataset.playerZ,rows:JSON.parse(e.dataset.rows),stats:JSON.parse(e.dataset.stats)}))
 const keys=()=>page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('comedia.1.')||k==='comedia.names'))
 const photo=n=>page.screenshot({path:join(out,mode+'-'+n+'.jpg'),type:'jpeg',quality:83,timeout:30000})
 async function waitPlay(){await wait(()=>document.getElementById('loading').hidden&&!document.getElementById('hud').hidden)}
 async function pause(){if(mobile)await click('Pausa');else await page.keyboard.press('Escape')}
 async function home(){await pause();await click('Voltar ao menu');await page.getByRole('button',{name:'Modo livre',exact:true}).waitFor()}
 async function moveUntil(fn,arg){
  if(!mobile){await page.keyboard.down('KeyW');try{await wait(fn,arg,40000)}finally{await page.keyboard.up('KeyW')};return}
  const b=await page.getByLabel('Mover',{exact:true}).boundingBox();assert(b)
  const x=b.x+b.width/2,y=b.y+b.height/2
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]})
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-42,id:1}]})
  try{await wait(fn,arg,40000)}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]})}
 }
 try{
  page=await newNativeAudioPage(browser,{offline:true,viewport:mobile?{width:844,height:390}:{width:1000,height:620},hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1})
  page.setDefaultTimeout(90000)
  if(mobile)cdp=await page.context().newCDPSession(page)
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await page.addInitScript(()=>{window.menuProofInputs=[];for(const type of ['pointerdown','pointermove','pointercancel','keydown','keyup'])document.addEventListener(type,e=>{if(e.isTrusted&&window.menuProofInputs.length<256)window.menuProofInputs.push({type,key:e.code??null,pointer:e.pointerType??null,pad:e.target?.closest?.('[data-pad]')?.dataset.pad??null,at:e.timeStamp})},true)})
  await page.goto(pathToFileURL(file).href,{waitUntil:'domcontentloaded'})
  const menu=['Mundo aberto','Campanha','Modo livre','Selva voxel (experimental)','Selva voxel · 24 m (experimental)','Guardas Dízimos (Max · experimental)','Opções','Créditos']
  assert.deepEqual(await page.locator('#menu button').allTextContents(),menu)
  assert(await page.evaluate(()=>!location.search&&typeof window.lab==='undefined'))
  stage='actual ordinary experimental Aqueronte entry'
  await click('Guardas Dízimos (Max · experimental)')
  await page.getByRole('button',{name:'Aqueronte · exploração livre',exact:true}).waitFor()
  assert(await page.getByRole('button',{name:'Prévia · Dízimos (terreno irregular)',exact:true}).isVisible())
  assert(await page.getByRole('button',{name:'Prévia · Dízimos (solo seco)',exact:true}).isVisible())
  await click('Aqueronte · exploração livre');await waitPlay()
  await wait(()=>{const n=document.getElementById('dizimoPreviewHud');if(n.hidden||!n.dataset.stats)return false
   const s=JSON.parse(n.dataset.stats);return s.eligible>=1&&s.resident===s.eligible&&s.worlds===1})
  const initial=await body();assert.deepEqual(initial.rows.map(a=>a.id),[0,2]);assert(initial.playerZ>42)
  assert.equal(await page.locator('#selvaVoxelHud').isVisible(),false)
  assert.equal(await page.locator('.travessia-touch:not([hidden])').count(),mobile?1:0)
  if(mobile){const labels=await page.locator('.travessia-touch button').allTextContents();assert(labels.includes('Atacar')&&!labels.includes('Escavar'))}
  await moveUntil(z=>+document.getElementById('dizimoPreviewHud').dataset.playerZ<z-3,initial.playerZ)
  const moved=await body();assert(initial.playerZ-moved.playerZ>2.5)
  assert.deepEqual(await keys(),[])
  await photo('actual-aqueronte')
  stage='experimental restart then home'
  await pause();await click('Reiniciar visita experimental');await waitPlay()
  await wait(()=>{const h=document.getElementById('dizimoPreviewHud');if(h.hidden||!h.dataset.rows)return false
   const r=JSON.parse(h.dataset.rows);return +h.dataset.playerZ>42&&r.length===2&&r.every(a=>a.hp===90)&&JSON.parse(h.dataset.stats).joints===0})
  const restarted=await body();assert.deepEqual(await keys(),[])
  await home();assert.equal(await page.locator('#dizimoPreviewHud').isVisible(),false)
  stage='existing #343 ordinary voxel visit remains distinct'
  await click('Selva voxel (experimental)');await waitPlay()
  await page.locator('#selvaVoxelHud:not([hidden])').waitFor()
  assert.equal(await page.locator('#dizimoPreviewHud').isVisible(),false)
  assert.equal(await page.locator('.travessia-touch:not([hidden])').count(),mobile?1:0)
  if(mobile){const labels=await page.locator('.travessia-touch button').allTextContents();assert(labels.includes('Escavar')&&!labels.includes('Atacar'))}
  const voxel=await page.locator('#selvaVoxelHud').evaluate(n=>({...n.dataset}))
  assert.deepEqual(await keys(),[]);await home()
  stage='new explicit 24m far visit after 12m; same ordinary menu and independent state'
  await click('Selva voxel · 24 m (experimental)');await waitPlay()
  await wait(()=>{const d=document.getElementById('selvaVoxelHud').dataset;return d.farStatus==='ready'&&d.world==='72'&&Number(d.farCovered)+Number(d.resident)===72&&d.farDuplicate==='0'&&d.farStale==='0'&&d.grounded==='true'})
  const farVoxel=await page.locator('#selvaVoxelHud').evaluate(n=>({...n.dataset}))
  assert.equal(await page.locator('#dizimoPreviewHud').isVisible(),false)
  assert.equal(farVoxel.revision,'0');assert.ok(Number(farVoxel.resident)<=12)
  assert.deepEqual(await keys(),[]);await home()
  assert.equal(await page.locator('#selvaVoxelHud').isVisible(),false)
  stage='ordinary no-query free mode unchanged after all visits'
  assert.deepEqual(await page.locator('#menu button').allTextContents(),menu)
  await click('Modo livre')
  await page.locator('#name').fill('Prova visita')
  await click('Escolher destino');const aq=page.getByRole('button',{name:/Aqueronte/})
  if(mobile)await aq.tap();else await aq.click({noWaitAfter:true})
  await waitPlay();assert.equal(await page.locator('#dizimoPreviewHud').isVisible(),false)
  assert.equal(await page.locator('#selvaVoxelHud').isVisible(),false)
  assert.equal(await page.locator('.travessia-touch:not([hidden])').count(),0)
  const campaignKeys=await keys();assert(campaignKeys.includes('comedia.names')&&campaignKeys.some(k=>k.startsWith('comedia.1.livre.')))
  // Legacy desktop control remains available; emulate no auto-touch claim
  // on ordinary no-query mode, intentionally not changing product default.
  if(!mobile){await page.keyboard.down('KeyW');await page.waitForTimeout(550);await page.keyboard.up('KeyW')}
  const inputs=await page.evaluate(()=>window.menuProofInputs)
  assert(inputs.some(e=>mobile?e.pointer==='touch':e.key==='KeyW'))
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  await writeFile(join(out,mode+'-receipt.json'),JSON.stringify({mode,initial,moved,restarted,voxel,farVoxel,campaignKeys,inputs,errors,network},null,2))
  console.log('PASS actual no-query Dízimo menu → restart → Selva voxel → ordinary fallback',mode,{resident:moved.stats.resident,campaignKeys,errors,network})
 }catch(error){
  const actual=await page?.evaluate(()=>({place:document.getElementById('place')?.textContent,body:{...document.getElementById('dizimoPreviewHud')?.dataset},voxel:{...document.getElementById('selvaVoxelHud')?.dataset}})).catch(()=>null)
  console.error('Dízimo menu failure',stage,actual,errors,network,String(error))
  await writeFile(join(out,mode+'-failure.json'),JSON.stringify({stage,actual,errors,network,error:String(error)},null,2))
  throw error
 }finally{await browser.close()}
}
