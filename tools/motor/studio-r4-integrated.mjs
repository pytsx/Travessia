// Real loopback trainer + Studio UX + disposable Divina. All votes here are
// automated fixtures, not owner feedback or physical homologation.
import {installNativeSilentSink} from '../native-browser-audio.mjs'
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync,readFileSync,createWriteStream} from 'node:fs'
import {createHash} from 'node:crypto'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import {pathToFileURL} from 'node:url'
import {trainingFingerprint as fingerprint} from '@travessia/engine/training-domain'
const out=process.env.OUT??'dist/r4-browser'
mkdirSync(out,{recursive:true})
const trainer=spawn('python3',['-B','tools/motor/trainer.py','--studio',process.env.HTML??'dist/studio.html','--store',out+'/rounds','--port','0','--no-browser'],{stdio:['ignore','pipe','pipe']})
trainer.stderr.pipe(createWriteStream(out+'/trainer.log'))
const lines=createInterface({input:trainer.stdout})
let url
try{[url]=await Promise.race([once(lines,'line'),once(trainer,'exit').then(([code])=>{throw Error('Treinador encerrou '+code)})]);assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/)}catch(error){trainer.kill();throw error}
const b=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-audio-output']})
const supervise=!!process.env.REVIEW
const p=await b.newPage({viewport:{width:1500,height:930},acceptDownloads:true,...supervise?{deviceScaleFactor:.50}:{} })
async function prepareReviewPage(page){
 if(!supervise)return
 await installNativeSilentSink(page)
 await page.addInitScript(()=>Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true}))
}
await prepareReviewPage(p)
const errors=[],requests=[],outside=[],offlineRequests=[]
p.on('pageerror',err=>{console.error(err);errors.push(err.message)})
p.on('request',r=>{if(/^https?:/.test(r.url())){requests.push(new URL(r.url()).pathname);if(new URL(r.url()).origin!==url)outside.push(r.url())}})
p.setDefaultTimeout(150000)
const ui=k=>p.locator('[data-m="'+k+'"]')
const snap=async(k,page=p)=>{console.log(k);await page.screenshot({path:out+'/'+k+'.png',scale:'css'})}
const ready=()=>p.waitForFunction(()=>document.querySelector('#ws')?.dataset.document==='body'&&!!document.querySelector('[data-m=compare]')?.offsetParent&&!document.querySelector('[data-m=compare]').disabled&&document.querySelector('[data-m=info]').textContent.includes('passos a'))
async function openLab(){
 await p.waitForSelector('#ws:not([inert])')
 if(await p.locator('#ws-show-left').isVisible())await p.locator('#ws-show-left').click()
 await p.locator('#ws-project-files button',{hasText:'Treinamento neural'}).click()
 await ready()
}
async function download(key,file,json=true){
 const [d]=await Promise.all([p.waitForEvent('download'),ui(key).click()])
 await d.saveAs(out+'/'+file)
 const bytes=readFileSync(out+'/'+file)
 return json?JSON.parse(bytes):bytes
}
async function choose(policy){
 const id=fingerprint(policy).slice(0,5)
 const value=await ui('b').locator('option').filter({hasText:id}).first().getAttribute('value')
 assert.notEqual(value,null)
 await ui('b').selectOption(value);await ready()
 assert.deepEqual(await download('export','chosen.json'),policy)
}
const cdp=await p.context().newCDPSession(p)
let capturing=null,frames=[]
cdp.on('Page.screencastFrame',({data,sessionId,metadata})=>{
 cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{})
 if(!capturing||frames.length>=240)return
 const file=capturing+'/'+String(frames.length).padStart(5,'0')+'.jpg'
 writeFileSync(out+'/'+file,Buffer.from(data,'base64'));frames.push({file,t:metadata.timestamp})
})
async function filmStart(name){
 if(!process.env.FILM)return
 capturing=name;frames=[];mkdirSync(out+'/'+name,{recursive:true})
 try{await cdp.send('Page.startScreencast',{format:'jpeg',quality:82,maxWidth:1280,maxHeight:800,everyNthFrame:2})}
 catch(error){capturing=null;console.log('Screencast indisponível:',error.message)}
}
async function filmStop(){
 if(!capturing)return
 await cdp.send('Page.stopScreencast').catch(()=>{})
 writeFileSync(out+'/'+capturing+'/frames.json',JSON.stringify(frames))
 capturing=null;frames=[]
}
let stopped=false
try{
 await p.goto(url,{waitUntil:'load'})
 await openLab()
 await p.waitForFunction(()=>document.querySelector('[data-m=connection]').textContent.includes('Python local conectado'))
 const before=await download('export','before.json')
 assert.equal(before.contract.schema,'travessia.motor/4');assert.equal(before.weights.length,510)
 const first=await ui('info').innerText()
 await snap('01-r4-suggestion')
 if(supervise){
   await ui('focus').click()
   await p.waitForSelector('#ws[data-review]')
   await snap('01-supervision')
 }
 await filmStart('replay')
 await ui('tick').evaluate(el=>{el.value=0;el.dispatchEvent(new Event('input'))})
 await ui('play').click();await p.waitForTimeout(4000);await ui('play').click()
 await filmStop()
 // Qualify the full episode. A vote is not a weight mutation.
 await p.locator('[data-vote=reject]').click()
 await ui('reason').selectOption({label:'Interpenetração'})
 await ui('consent').check()
 if(supervise)await snap('01-vote')
 await ui('submit').click()
 await p.waitForFunction(()=>document.querySelector('[data-m=reviewLog]').children.length===1)
 await p.waitForFunction(()=>document.querySelector('[data-m=storage]').textContent.includes('Estudo salvo neste navegador'))
 if(supervise){
   await p.waitForFunction(()=>document.querySelector('[data-m=receipt]').textContent.includes('armazenada')&&!document.querySelector('[data-m=compare]').disabled)
   await snap('02-receipt')
   await ui('focus').click()
   await ready()
 }
 const nextInfo=supervise?await ui('info').innerText():null
 const reviewed=await download('save','reviewed.json')
 assert.equal(reviewed.reviews.length,1)
 assert.ok(reviewed.reviews[0].examples.length>0)
 assert.deepEqual(await download('export','after-label.json'),before)
 await snap('02-authorized-review')
 if(!supervise){
 await ui('suggest').click()
 await p.waitForFunction(previous=>document.querySelector('[data-m=info]').textContent!==previous&&!document.querySelector('[data-m=compare]').disabled&&document.querySelector('[data-m=info]').textContent.includes('passos a'),first)
 }
 const second=nextInfo??await ui('info').innerText()
 assert.notEqual(second,first)
 assert.match(second,/passos a/)
 await ui('curriculum').selectOption('feedback')
 await ui('train').click()
 if(supervise){
   await ui('pause').click()
   await p.waitForFunction(()=>document.querySelector('[data-m=train]').textContent==='Retomar'&&!document.querySelector('[data-m=train]').disabled)
   assert.ok((await download('save','paused.json')).running)
   await snap('02-paused')
   await ui('train').click()
 }
 await p.waitForFunction(()=>document.querySelector('[data-m=count]').textContent.startsWith('1 '))
 await ready()
 const study=await download('save','study.json')
 const round=study.rounds[0]
 assert.equal(round.version,2);assert.equal(round.options.length,3)
 assert.deepEqual(round.preference.ids,[study.reviews[0].id])
 assert.ok(round.preference.labels>0)
 assert.ok(round.parity.error<=1e-12&&round.comparisons.every(v=>v.error<=1e-12))
 assert.equal(round.results.flat().length,3)
 const selected=await download('export','selected.json')
 assert.deepEqual(selected,round.policy)
 assert.equal(requests.filter(x=>x==='/motor/start').length,1)
 assert.equal(requests.filter(x=>x==='/motor/finish').length,1)
 await snap('03-python-round')
 // An unchosen alternative remains inspectable; explicit reversal is real.
 const alternative=round.options.slice(1).find(q=>fingerprint(q)!==fingerprint(selected))??round.options[1]
 await choose(alternative)
 assert.equal(await ui('revert').isEnabled(),true)
 await ui('revert').click();await ready()
 assert.deepEqual(await download('export','reverted.json'),round.options[0])
 await choose(selected)
 await snap('04-versions-reverted')
 // Held-out validation remains outside the feedback and training partition.
 await ui('validate').click()
 await p.waitForFunction(()=>document.querySelector('[data-m=status]').textContent.includes('Validação concluída'))
 await ready()
 assert.equal(await ui('consent').isDisabled(),true)
 assert.equal(await ui('pin').isDisabled(),true)
 const after=await download('save','validated-study.json')
 assert.equal(after.validations.at(-1).rows.length,4)
 assert.ok(after.validations.at(-1).rows.every(r=>r.c.split==='validation'))
 await snap('05-validation')
 // Exact offline artifact generated by the official Studio.
 const html=(await download('gameDownload','Divina-teste-R4.html',false)).toString('utf8')
 const match=/<script type="application\/json" id="travessia-motor-session">([\s\S]*?)<\/script>/.exec(html)
 assert.ok(match);const session=JSON.parse(match[1])
 assert.deepEqual(session.policy,selected)
 assert.equal(session.fingerprint,fingerprint(selected))
 assert.equal(createHash('sha256').update(html.replace(match[0],'')).digest('hex'),createHash('sha256').update(readFileSync('dist/motor-training.html')).digest('hex'))
 // Actual Divina in the Studio. No network in the opaque game session.
 const chapterBefore=await p.locator('#chapter').inputValue()
 await ui('game').click()
 const game=p.frameLocator('#game-frame')
 const start=game.getByRole('button',{name:/Teste neural · Aqueronte/})
 if(supervise){
   await start.waitFor()
   await p.setViewportSize({width:960,height:600})
   await start.click({trial:true,timeout:150000})
   await snap('05b-compact')
   await p.setViewportSize({width:1500,height:930})
 }
 await start.click()
 console.log('Iniciando teste isolado do Aqueronte')
 await game.locator('#dizimoPreviewHud').waitFor({state:'visible',timeout:supervise?360000:150000})
 await game.locator('#dizimoPreviewState').filter({hasText:'Neural v'+selected.generation+' · '+session.fingerprint+' · R4'}).waitFor()
 await snap('06-divina-studio')
 await filmStart('game');await p.waitForTimeout(3000);await filmStop()
 await p.keyboard.press('Escape')
 await p.locator('#motor-return').click()
 await ui('focus').waitFor({state:'visible'})
 if(await p.locator('#ws[data-review]').count())await ui('focus').click()
 await ready()
 assert.equal(await p.locator('#ws-documents button',{hasText:'Divina · teste neural'}).count(),0)
 assert.equal(await p.locator('#chapter').inputValue(),chapterBefore)
 assert.deepEqual(await download('export','after-game.json'),selected)
 await snap('07-return')
 // Persistent supervision and exact versions after a real page reload.
 await p.reload({waitUntil:'load'});await openLab()
 assert.match(await ui('storage').innerText(),/reaberto|salvo neste navegador/)
 const reopened=await download('save','local-reopened.json')
 assert.equal(reopened.reviews[0].id,reviewed.reviews[0].id)
 assert.equal(reopened.rounds.length,1)
 assert.deepEqual(reopened.policies[reopened.selected],selected)
 await snap('08-reopened')
 // Trainer is physically stopped. The downloaded game still loads and runs
 // the selected neural policy using JS only, in a fresh offline context.
 const stoppedEvent=once(trainer,'exit');trainer.kill('SIGTERM');await stoppedEvent;stopped=true
 await ui('archive').click()
 await p.waitForFunction(()=>document.querySelector('[data-m=connection]').textContent.includes('indisponível'))
 assert.equal(await ui('train').isDisabled(),true)
 await snap('08b-trainer-stopped')
 const offline=await b.newPage({offline:true,viewport:{width:1400,height:900},...supervise?{deviceScaleFactor:.5}:{}})
 await prepareReviewPage(offline)
 offline.on('pageerror',error=>errors.push(error.message))
 offline.on('request',r=>{if(/^https?:/.test(r.url()))offlineRequests.push(r.url())})
 offline.setDefaultTimeout(150000)
 await offline.goto(pathToFileURL(out+'/Divina-teste-R4.html').href,{waitUntil:'load'})
 let firstImpactFrame=null
 await offline.exposeBinding('nativeDizimoShot',async(_source,observed)=>{
   if(firstImpactFrame)return
   firstImpactFrame=observed
   await offline.mouse.down();await offline.mouse.up()
 })
 await offline.evaluate(()=>{
   const n=document.querySelector('#dizimoPreviewHud'),frames=[];let armed=false
   const obs=new MutationObserver(()=>{
     if(n.hidden||!n.dataset.rows)return
     const raw=n.dataset,r={...raw,tick:+raw.tick,rows:JSON.parse(raw.rows),stats:JSON.parse(raw.stats)}
     if(frames.length<4096&&r.tick!==frames.at(-1)?.tick)frames.push(r)
     if(!armed&&document.getElementById('loading').hidden&&!document.getElementById('hud').hidden&&!document.getElementById('enemy').hidden&&document.querySelector('#enemy span')?.textContent.includes('guarda')&&r.owner==='kcc'&&r.tick>=16&&+r.guardHp===90&&r.stats.resident===r.stats.eligible&&r.stats.eligible>=1){armed=true;window.nativeDizimoShot(r)}
   });obs.observe(n,{attributes:true,attributeFilter:['data-tick','data-rows','data-stats']});window.dizimoRenderedProof={frames,dispose(){obs.disconnect()}}
 })
 await offline.getByRole('button',{name:/Ensaio seco · Dízimos/}).click({noWaitAfter:true})
 await offline.locator('#dizimoPreviewHud').waitFor({state:'visible'})
 await offline.locator('#dizimoPreviewState').filter({hasText:session.fingerprint+' · R4'}).waitFor()
 await snap('09-offline-r4',offline)
 // Aim is the authored dry encounter's real initial view. Click the actual
 // canvas with Brasa equipped, never inject a game command or force.
 await offline.waitForFunction(()=>window.dizimoRenderedProof.frames.some(f=>f.rows.some(r=>r.body?.impacts>0)),null,{timeout:supervise?360000:150000})
 assert.ok(firstImpactFrame&&firstImpactFrame.tick<=36,'trusted shot from first eligible frame')
 const actual=await offline.evaluate(()=>window.dizimoRenderedProof.frames.find(f=>f.rows.some(r=>r.body?.impacts>0)).rows)
 assert.ok(actual.some(r=>r.body?.policy===session.fingerprint&&r.body?.impacts>0))
 await snap('10-offline-impact',offline)
 const result={source:'automated-test-only',first,second,review:reviewed.reviews[0].id,samples:reviewed.reviews[0].examples.length,
   episodes:round.results.flat().length,change:round.change,selected:session.fingerprint,generation:selected.generation,
   parity:round.parity,tiers:round.tiers,validation:after.validations.at(-1).rows.map(v=>v.metrics.map(m=>m.pass)),
   localReopened:true,returnRestored:true,trainerStopped:true,offlineImpact:actual,firstImpactFrame,requests,outside,offlineRequests,errors}
 writeFileSync(out+'/receipt.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result))
 assert.deepEqual(outside,[]);assert.deepEqual(offlineRequests,[]);assert.deepEqual(errors,[])
 await offline.close()
}finally{
 await filmStop().catch(()=>{})
 await snap('last').catch(()=>{})
 await b.close()
 if(!stopped){const event=once(trainer,'exit');trainer.kill('SIGTERM');await event.catch(()=>{})}
 console.log('browser proof finished',errors)
}
