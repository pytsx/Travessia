// Ordinary production build, not dedicated menu. Explicit query is still
// experimental; actual no-query fallback is tested in a fresh context.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
const production=resolve(process.env.DIZIMO_PRODUCTION_HTML??'dist/index.html')
const research=resolve(process.env.DIZIMO_HTML??'dist/research-preview.html')
const out=resolve(process.env.DIZIMO_OUT??'dist/dizimo-ordinary-optin-proof')
await mkdir(out,{recursive:true})
const all=[]
for(const optIn of [true,false]){
 const label=optIn?'ordinary-optin':'ordinary-default'
 const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,timeout:180000,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
 let page,stage='open';const errors=[],network=[]
 try{
  page=await newNativeAudioPage(browser,{offline:true,viewport:{width:1000,height:620},deviceScaleFactor:1})
  page.setDefaultTimeout(90000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await page.addInitScript(()=>{window.ordinaryInputs=[]
   for(const type of ['pointerdown','mousedown','keydown','keyup'])document.addEventListener(type,e=>{if(e.isTrusted&&window.ordinaryInputs.length<128)window.ordinaryInputs.push({type,key:e.code??null,button:e.button??null,target:e.target?.id??null,at:e.timeStamp})},true)})
  const url=pathToFileURL(optIn?research:production);url.searchParams.set('dizimo-body','1')
  await page.goto(url.href,{waitUntil:'domcontentloaded'})
  assert.deepEqual(await page.locator('#menu button').allTextContents(),optIn?['Mundo aberto','Campanha','Modo livre','Selva voxel (experimental)','Selva voxel · 24 m (experimental)','Guardas Dízimos (Max · experimental)','Opções','Créditos']:['Mundo aberto','Campanha','Modo livre','Opções','Créditos'])
  assert.equal(await page.evaluate(()=>typeof window.lab),'undefined')
  stage='ordinary actual Mode Livre and Atlas'
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.locator('#name').fill('Prova Dízimo')
  await page.getByRole('button',{name:'Escolher destino',exact:true}).click()
  await page.getByRole('button',{name:/Aqueronte/}).click({noWaitAfter:true})
  await page.waitForFunction(()=>document.getElementById('loading').hidden&&!document.getElementById('hud').hidden&&document.getElementById('place').textContent.includes('Aqueronte'),{},{timeout:120000})
  const result={label}
  if(optIn){
   const sample=()=>page.locator('#dizimoPreviewHud').evaluate(e=>({...e.dataset,tick:+e.dataset.tick,mana:+e.dataset.mana,playerX:+e.dataset.playerX,playerZ:+e.dataset.playerZ,rows:JSON.parse(e.dataset.rows),stats:JSON.parse(e.dataset.stats)}))
   await page.waitForFunction(()=>{const e=document.getElementById('dizimoPreviewHud');return !e.hidden&&e.dataset.rows&&JSON.parse(e.dataset.rows).length===2})
   const start=await sample()
   assert.deepEqual(start.rows.map(r=>r.id),[0,2])
   // Actual ordinary entrance is farther than the dedicated authored
   // encounter. Travel using trusted input and read actual player coords.
   stage='ordinary trusted native traversal to near Dízimo'
   await page.keyboard.press('Digit2')
   await page.keyboard.down('ShiftLeft');await page.keyboard.down('KeyW')
   try{
    await page.waitForFunction(z=>{const d=document.getElementById('dizimoPreviewHud').dataset;return +d.playerZ<z-12},start.playerZ,{polling:25,timeout:60000})
   }finally{await page.keyboard.up('KeyW');await page.keyboard.up('ShiftLeft')}
   const near=await sample()
   assert.ok(start.playerZ-near.playerZ>10)
   await page.waitForFunction(()=>{const s=JSON.parse(document.getElementById('dizimoPreviewHud').dataset.stats);return s.worlds===1&&s.eligible>=1&&s.resident===s.eligible&&s.blocked.length===0},{},{timeout:20000})
   const engaged=await sample(),eligible=engaged.rows.filter(a=>a.hp>0&&Math.hypot(a.x-engaged.playerX,a.z-engaged.playerZ)<36)
   assert.equal(eligible.length,engaged.stats.eligible)
   assert(eligible.every(a=>a.body))
   result.start=start;result.near=engaged
   // Attempt ordinary trusted paid combat only when the existing visible
   // target and a native body are actually dry and eligible. The dedicated
   // same-session fixture already proved both real paid recoveries.
   stage='ordinary optional dry combat opportunity'
   const target=engaged.rows[0],yaw=Math.atan2(target.x-engaged.playerX,engaged.playerZ-target.z)
   const key=yaw<0?'ArrowLeft':'ArrowRight',turnTicks=Math.max(1,Math.round(Math.abs(yaw)*60/2.15))
   await page.keyboard.down(key)
   try{await page.waitForFunction(n=>+document.getElementById('dizimoPreviewHud').dataset.tick>=n,engaged.tick+turnTicks,{polling:25,timeout:30000})}
   finally{await page.keyboard.up(key)}
   const ready=await sample(),enemy=await page.locator('#enemy').isVisible()
   const r=ready.rows[0],distance=Math.hypot(r.x-ready.playerX,r.z-ready.playerZ)
   result.opportunity={enemy,guard:r,distance}
   if(enemy&&r.depth<=.08&&r.body?.owner==='kcc'&&distance<18&&r.hp===90){
    await page.mouse.down();await page.mouse.up()
    await page.waitForFunction(n=>+document.getElementById('dizimoPreviewHud').dataset.tick>=n,ready.tick+35,{polling:25,timeout:30000})
    result.actualShot=await sample()
   }else result.actualShot=null
   // Explicit opt-in cannot write the actual campaign save.
   assert.deepEqual(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('comedia.1.')||k==='comedia.names')),[])
  }else{
   assert.equal(await page.locator('#dizimoPreviewHud').isVisible(),false)
   stage='normal unchanged controls and save'
   await page.keyboard.down('KeyW')
   await page.waitForTimeout(650)
   await page.keyboard.up('KeyW')
   assert.equal(await page.locator('#dizimoPreviewHud').isVisible(),false)
   const keys=await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('comedia.1.')||k==='comedia.names'))
   assert(keys.some(k=>k.startsWith('comedia.1.livre.'))&&keys.includes('comedia.names'),'continued actual ordinary campaign persistence')
   result.campaignKeys=keys
  }
  await page.keyboard.press('Escape')
  await page.getByRole('button',{name:'Voltar ao menu',exact:true}).click({noWaitAfter:true})
  await page.getByRole('button',{name:'Modo livre',exact:true}).waitFor()
  assert.equal(await page.locator('#dizimoPreviewHud').isVisible(),false)
  result.inputs=await page.evaluate(()=>window.ordinaryInputs)
  assert(result.inputs.some(i=>i.type==='keydown'&&i.key==='KeyW'))
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  result.errors=errors;result.network=network;all.push(result)
  await writeFile(join(out,label+'-receipt.json'),JSON.stringify(result,null,2))
  await page.screenshot({path:join(out,label+'-home.jpg'),type:'jpeg',quality:84,timeout:30000})
  console.log('PASS normal menu',label,JSON.stringify({start:result.start?.stats,near:result.near?.stats,opportunity:result.opportunity,shot:result.actualShot?.stats,errors,network}))
 }catch(error){
  const state=await page?.evaluate(()=>({place:document.getElementById('place')?.textContent,status:{...document.getElementById('dizimoPreviewHud')?.dataset},loading:document.getElementById('loading')?.hidden})).catch(()=>null)
  console.error('ordinary proof failure',label,stage,state,errors,network,String(error))
  await writeFile(join(out,label+'-failure.json'),JSON.stringify({label,stage,state,errors,network,error:String(error)},null,2))
  throw error
 }finally{await browser.close()}
}
