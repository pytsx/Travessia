// Real standalone normal preview, exact published Max response and shared
// host. Trusted desktop/touch actions only; no query, lab, teleport, time
// injection, artificial impact/recovery, HP or renderer override.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
const file=resolve(process.env.DIZIMO_HTML??'dist/dizimo-preview.html')
const out=resolve(process.env.DIZIMO_OUT??'dist/dizimo-max341-proof')
await mkdir(out,{recursive:true})
const modes=(process.env.DIZIMO_CASES??'head,base').split(',')
const labels={head:'Prévia · Dízimos (terreno irregular)',base:'Prévia · Dízimos (solo seco)'}
for(const scenario of modes){
 assert(labels[scenario])
 const errors=[],network=[],mobile=process.env.DIZIMO_MOBILE==='1'
 let page,stage='open'
 const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,timeout:180000,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
 const expect=(fn,arg,timeout=120000)=>page.waitForFunction(fn,arg,{polling:25,timeout})
 const receipt=()=>page.locator('#dizimoPreviewHud').evaluate(n=>({...n.dataset,tick:+n.dataset.tick,rows:JSON.parse(n.dataset.rows),stats:JSON.parse(n.dataset.stats)}))
 const photo=label=>page.screenshot({path:join(out,scenario+'-'+label+'.jpg'),type:'jpeg',quality:84,timeout:30000})
 const button=name=>page.getByRole('button',{name,exact:true})
 const enter=async()=>{
  const b=button(labels[scenario]);if(mobile)await b.tap();else await b.click({noWaitAfter:true})
  await expect(()=>!document.getElementById('hud').hidden&&document.getElementById('loading').hidden)
  await expect(()=>{const h=document.getElementById('dizimoPreviewHud').dataset;return h.owner==='kcc'&&+h.tick>=16&&+h.guardHp===90&&JSON.parse(h.stats).resident===JSON.parse(h.stats).eligible&&JSON.parse(h.stats).eligible>=1},null,60000)
 }
 try{
  page=await newNativeAudioPage(browser,{offline:true,viewport:mobile?{width:844,height:390}:{width:1000,height:620},hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1})
  page.setDefaultTimeout(90000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await page.addInitScript(()=>{
   window.dizimoInputProof=[]
   for(const type of ['pointerdown','pointerup','mousedown','mouseup','keydown','keyup'])document.addEventListener(type,e=>{
    if(e.isTrusted&&window.dizimoInputProof.length<128)window.dizimoInputProof.push({type,button:e.button??null,pointer:e.pointerType??null,key:e.code??null,pad:e.target?.closest?.('[data-pad]')?.dataset.pad??null,canvas:e.target?.id==='world',at:e.timeStamp})
   },true)
  })
  await page.goto(pathToFileURL(file).href,{waitUntil:'domcontentloaded'})
  assert.deepEqual(await page.locator('#menu button').allTextContents(),[labels.head,labels.base,'Opções','Créditos'])
  assert.equal(await page.evaluate(()=>!location.search&&typeof window.lab==='undefined'),true)
  stage='two actual original Dízimos'
  // Observe the first eligible real rendered KCC frame, before any costly
  // cross-process receipts. The test node issues a real browser mouse
  // event; the page callback only observes DOM, never writes game state.
  let first=null
  await page.exposeBinding('nativeDizimoShot',async(_source,observed)=>{
   if(first)return
   first=observed
   if(mobile)await button('Atacar').tap()
   else {await page.mouse.down();await page.mouse.up()}
  })
  await page.evaluate(()=>{
   const n=document.querySelector('#dizimoPreviewHud'),frames=[]
   let armed=false
   const obs=new MutationObserver(()=>{
    if(n.hidden||!n.dataset.rows)return
    const raw=n.dataset
    const r={...raw,at:performance.now(),tick:+raw.tick,mana:+raw.mana,rows:JSON.parse(raw.rows),stats:JSON.parse(raw.stats)}
    if(frames.length<4096&&r.tick!==frames.at(-1)?.tick)frames.push(r)
    if(!armed&&document.getElementById('loading').hidden&&!document.getElementById('hud').hidden&&
      !document.getElementById('enemy').hidden&&document.querySelector('#enemy span')?.textContent.includes('guarda')&&
      r.owner==='kcc'&&r.tick>=16&&+r.guardHp===90&&r.stats.resident===r.stats.eligible&&r.stats.eligible>=1){
      armed=true;window.nativeDizimoShot(r)
    }
   })
   obs.observe(n,{attributes:true,attributeFilter:['data-tick','data-rows','data-stats']})
   window.dizimoRenderedProof={frames,dispose(){obs.disconnect()}}
  })
  const entry=button(labels[scenario]);if(mobile)await entry.tap();else await entry.click({noWaitAfter:true})
  stage='actual paid Brasa from first eligible native frame'
  await expect(()=>window.dizimoRenderedProof.frames.some(r=>r.owner==='kcc'&&r.tick>=16),null,60000)
  await expect(()=>window.dizimoRenderedProof.frames.some(r=>r.mana<94),null,60000)
  assert(first,'actual eligible native observation scheduled trusted shot')
  console.log('Trusted launch observed tick',scenario,first.tick)
  assert(first.tick<=36,'shot must be scheduled before actual guard enters late attack window')
  assert.equal(await page.locator('.travessia-touch:not([hidden])').count(),mobile?1:0)
  assert.match(await page.locator('#handName').textContent(),/Brasa/)
  assert.deepEqual(first.rows.map(r=>r.id),[0,2]);assert.equal(first.stats.worlds,1)
  assert.equal(first.stats.resident,first.stats.eligible);assert.equal(first.stats.joints,0)
  const near=first.rows.filter(r=>Math.hypot(r.x-Number(first.playerX),r.z-Number(first.playerZ))<36)
  assert.equal(near.length,first.stats.eligible);assert(near.every(r=>r.body))
  assert(first.rows.every(r=>r.hp===90&&r.depth<=.08))
  if(scenario==='base')assert.equal(first.stats.resident,2)
  await expect(()=>{const h=document.getElementById('dizimoPreviewHud').dataset;return +h.guardHp===54&&h.owner==='rapier'&&+h.joints===14&&+h.impacts===1},null,60000)
  const fallen=await receipt();await photo('physical-fall')
  stage='actual physical recovery'
  // The engine owns contact response. No extra input or forced stand-up.
  await expect(()=>{const h=document.getElementById('dizimoPreviewHud').dataset;return +h.returns===1&&h.owner==='kcc'&&+h.joints===0},null,180000)
  const returned=await receipt();await photo('returned')
  await expect(()=>{const h=document.getElementById('dizimoPreviewHud').dataset;return +h.returns===1&&h.owner==='kcc'&&+h.moving>.1},null,60000)
  const moving=await receipt();await photo('native-locomotion')
  const frames=await page.evaluate(()=>window.dizimoRenderedProof.frames)
  await page.evaluate(()=>window.dizimoRenderedProof.dispose())
  assert.ok(frames.some(f=>f.mana<+first.mana-6),'actual paid mana change, regen remains live')
  assert.ok(frames.some(f=>f.rows[0]?.body?.owner==='rapier'&&f.rows[0].body.joints===14))
  assert.ok(frames.filter(f=>f.rows[0]?.body?.owner==='rapier').every(f=>f.rows[0].depth<=.08),'only dry physical trajectory')
  assert.ok(frames.every((f,i)=>f.stats.worlds===1&&(!i||f.stats.worldSteps-frames[i-1].stats.worldSteps<=f.tick-frames[i-1].tick)))
  assert.equal(moving.rows[0].hp,54);assert.equal(moving.rows[1].hp,90);assert.equal(moving.rows[0].body.impacts,1)
  console.log('Actual Max response contact witness',scenario,JSON.stringify({headRiseTicks:moving.rows[0].body.headRiseTicks,peakRecoveryPenetration:moving.rows[0].body.peakRecoveryPenetration}))
  stage='actual restart'
  if(mobile)await button('Pausa').tap();else await page.keyboard.press('Escape')
  const reset=button('Reiniciar encontro seco');if(mobile)await reset.tap();else await reset.click({noWaitAfter:true})
  await expect(()=>{const h=document.getElementById('dizimoPreviewHud').dataset;return document.getElementById('loading').hidden&&h.owner==='kcc'&&+h.guardHp===90&&+h.impacts===0&&JSON.parse(h.stats).resident===JSON.parse(h.stats).eligible&&JSON.parse(h.stats).eligible>=1},null,90000)
  const restarted=await receipt();assert.equal(restarted.stats.joints,0)
  const observed=await page.evaluate(()=>({production:typeof window.lab==='undefined',noQuery:!location.search,inputs:window.dizimoInputProof,campaignKeys:Object.keys(localStorage).filter(k=>k.startsWith('comedia.1.')||k==='comedia.names')}))
  assert(observed.production&&observed.noQuery);assert.deepEqual(observed.campaignKeys,[])
  assert.ok(observed.inputs.some(e=>mobile?e.pointer==='touch'&&e.pad==='7':e.type==='mousedown'&&e.canvas&&e.button===0))
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  await writeFile(join(out,scenario+'-receipt.json'),JSON.stringify({scenario,first,fallen,returned,moving,restarted,frames,observed,errors,network},null,2))
  console.log('PASS actual normal dedicated Dízimo dry',scenario,{first,fallen,returned,moving,restarted,errors,network})
 }catch(error){
  const actual=await receipt().catch(()=>null),frames=await page?.evaluate(()=>window.dizimoRenderedProof?.frames??[]).catch(()=>[])
  console.error('Native dedicated failure',scenario,stage,actual,errors,network,String(error))
  await writeFile(join(out,scenario+'-failure.json'),JSON.stringify({scenario,stage,actual,frames,errors,network,error:String(error)},null,2))
  await photo('failure').catch(()=>{})
  throw error
 }finally{await browser.close()}
}
