// Actual offline non-test research HTML, Selva 24 m menu. Trusted keyboard
// and mouse only; no lab object, target injection, edited terrain or game
// state writes. Read-only accessible HUD and real serialized save.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
import {gameSpec} from '../games/divina-comedia/game.js'
const file=resolve(process.env.HOMOLOGATION_HTML??'dist/research-preview.html'),out=resolve(process.env.SNAP_DIR??'dist/commit8-voxel-proof')
mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,
  ignoreDefaultArgs:['--disable-dev-shm-usage'],args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
try{
 const page=await newNativeAudioPage(browser,{viewport:{width:1180,height:700},deviceScaleFactor:1,offline:true,acceptDownloads:true,...(process.env.SELVA_MAGIC_VIDEO==='1'?{recordVideo:{dir:join(out,'video'),size:{width:944,height:560}}}:{})})
 page.setDefaultTimeout(180000)
 const errors=[],requests=[],receipts=[],phases=[],started=performance.now(),n=Number(process.env.HOMOLOGATION_FRAMES??0)
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())})
 page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
 await page.addInitScript(()=>{
   Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
   window.proofInputs=[]
   const meter=window.homologationObserver={samples:[],enabled:false,prior:null}
   const frame=t=>{if(meter.enabled){if(meter.prior!==null&&meter.samples.length<2048)meter.samples.push(t-meter.prior);meter.prior=t}else meter.prior=null;requestAnimationFrame(frame)};requestAnimationFrame(frame)
   for(const type of ['keydown','keyup','pointerdown','pointerup','pointermove'])document.addEventListener(type,e=>{if(e.isTrusted)window.proofInputs.push({type,key:e.code??null,pointer:e.pointerType??null})},true)
 })
 await page.goto(pathToFileURL(file).href);assert.equal(new URL(page.url()).search,'')
 const menu=()=>page.getByRole('button',{name:'Selva voxel · 24 m (experimental)',exact:true}).click()
 const hud=()=>page.locator('#selvaVoxelHud').evaluate(el=>({...el.dataset}))
 const saved=()=>page.evaluate(()=>localStorage.getItem('travessia.voxel-selva-streamed-far-crop.v1'))
 const full=()=>page.waitForFunction(()=>{const d=document.getElementById('selvaVoxelHud')?.dataset;return d?.grounded==='true'&&d.ready==='true'&&d.farStatus==='ready'&&d.world==='72'&&Number(d.farCovered)+Number(d.resident)===72&&Number(d.resident)<=12&&Number(d.farTriangles)<=40000&&Number(d.farBytes)<=4194304&&d.farInFlight==='0'&&d.farDuplicate==='0'&&d.farStale==='0'})
 const shot=async(name)=>{await full();if(process.env.HOMOLOGATION_PHOTOS==='1')await page.screenshot({path:join(out,name+'.png')})}
 const startTiming=()=>page.evaluate(()=>{const p=homologationObserver;p.samples.length=0;p.prior=null;p.enabled=true})
 const stopTiming=async name=>{const raw=await page.evaluate(()=>{const p=homologationObserver;p.enabled=false;return [...p.samples]});const a=[...raw].sort((a,b)=>a-b),q=p=>a[Math.ceil(p*a.length)-1]??null;const r={name,n:a.length,p50:q(.5),p95:q(.95),p99:q(.99),max:q(1),raw};phases.push(r);console.log('Voxel phase',name,r.n,r.p50,r.p95,r.p99)}
 const waitFrames=()=>page.waitForFunction(n=>homologationObserver.samples.length>=n,n)
 async function f9(name){const download=page.waitForEvent('download');await page.keyboard.press('F9');const d=await download;const path=join(out,name+'.json');await d.saveAs(path);return JSON.parse(readFileSync(path,'utf8'))}
 await menu()
 try{await full()}catch(error){
   const state=await hud().catch(()=>null)
   writeFileSync(join(out,'initial-readiness-failure.json'),JSON.stringify({state,errors,requests},null,2))
   console.error('Initial voxel readiness failure',JSON.stringify({state,errors,requests}))
   await page.screenshot({path:join(out,'initial-readiness-failure.png')}).catch(()=>{})
   throw error
 }
 const start=await hud();console.log('Native voxel initial ready',JSON.stringify(start))
 assert.ok(Math.hypot(+start.x,+start.z)<.1);assert.equal(start.revision,'0');assert.equal(start.resident,'12')
 assert.equal(await saved(),null);assert.equal(await page.evaluate(()=>!!window.lab),false)
 if(n>0){await startTiming();await waitFrames();await stopTiming('voxel-stationary-before-edits')}
 // Old four tools remain in order. No edit occurred.
 for(const name of ['Ferramenta forte','Impacto ·','Impacto temporário','Brasa']){
   await page.keyboard.press('KeyR')
   await page.waitForFunction(n=>document.getElementById('handName')?.textContent.includes(n),name)
 }
 await page.keyboard.press('KeyR')
 await page.waitForFunction(()=>document.getElementById('handName')?.textContent.includes('Ferramenta leve'))
 await page.keyboard.press('Digit2')
 await page.waitForFunction(()=>document.getElementById('selvaVoxelHud')?.dataset.magicMode==='fire')
 let mouse={x:590,y:350}
 await page.mouse.move(mouse.x,mouse.y)
 // Actual keyboard turn for large differences plus small relative mouse
 // movement corrected against read-only HUD. Never assign yaw/pitch.
 async function axis(field,target,negative,positive){
   const value=()=>hud().then(d=>Number(d[field]))
   let current=await value()
   if(Math.abs(current-target)>.07){
     const direction=target>current?1:-1,key=direction>0?positive:negative
     await page.keyboard.down(key)
     try{await page.waitForFunction(({field,target,direction})=>direction*(Number(document.getElementById('selvaVoxelHud')?.dataset[field])-target)>=-.035,{field,target,direction})}
     finally{await page.keyboard.up(key)}
     await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
   }
   for(let i=0;i<24;i++){
     current=await value()
     const delta=target-current
     if(Math.abs(delta)<.0045)return
     // 0.0023 rad per trusted pixel at default sensitivity, the original
     // input adapter. Small moves avoid the host's cursor-warp filter.
     const n=Math.sign(delta)*Math.max(1,Math.min(45,Math.round(Math.abs(delta)/.0023)))
     if(field==='yaw')mouse.x+=n;else mouse.y-=n
     if(mouse.x<280||mouse.x>900||mouse.y<180||mouse.y>520){
       mouse={x:590,y:350};await page.mouse.move(mouse.x,mouse.y)
     }else await page.mouse.move(mouse.x,mouse.y)
     // Software renderer can take >500ms per callback. Never enqueue
     // more relative input using stale displayed aim.
     await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
   }
   current=await value();assert.ok(Math.abs(current-target)<.009,JSON.stringify({field,current,target}))
 }
 async function aim(x,z,y=3.45){
   const p=await hud(),dx=x-Number(p.x),dz=z-Number(p.z)
   let yaw=Math.atan2(dx,-dz)
   // yaw is deliberately unwrapped by the real input adapter.
   while(yaw-Number(p.yaw)>Math.PI)yaw-=Math.PI*2
   while(yaw-Number(p.yaw)<-Math.PI)yaw+=Math.PI*2
   const pitch=Math.atan2(y-(Number(p.feet)+gameSpec.character.eye-.1),Math.hypot(dx,dz))
   await axis('yaw',yaw,'ArrowLeft','ArrowRight')
   await axis('pitch',pitch,'ArrowDown','ArrowUp')
   await full()
   await page.waitForFunction(()=>document.getElementById('selvaVoxelHud')?.dataset.ready==='true')
   const actual=await hud()
   assert.ok(Math.abs(+actual.yaw-yaw)<.009&&Math.abs(+actual.pitch-pitch)<.009,JSON.stringify({yaw,pitch,actual}))
   return actual
 }
 async function fire(name,heavy=false,{expect,material,reason}={}){
   // The cooldown icon and mana are the genuine runtime HUD, not a timeout
   // guessing how many simulation ticks a software-rendered frame consumed.
   await page.waitForFunction(heavy=>{
     const d=document.getElementById('selvaVoxelHud')?.dataset
     return document.querySelector('#spells .ability[title="Brasa"] strong')?.hidden===true&&Number(d?.magicMana)>=(heavy?20:12)&&Number(d?.magicCharge)===0
   },heavy)
   const before=await hud(),prior=JSON.parse(before.magicReceipt??'null')?.serial??0,cost=Number(before.magicCasts)
   await shot(name+'-before')
   const videoStartS=(performance.now()-started)/1000
   await startTiming()
   if(heavy){
     await page.mouse.down({button:'right'})
     try{
       await page.waitForFunction(n=>Number(document.getElementById('selvaVoxelHud')?.dataset.magicCasts)===n+1,cost)
       // The real loadout latches one completed cast per hold.
       await page.waitForFunction(n=>JSON.parse(document.getElementById('selvaVoxelHud')?.dataset.magicReceipt??'null')?.serial>n,prior)
     }finally{await page.mouse.up({button:'right'})}
   }else{await page.mouse.down();await page.mouse.up()}
   await page.waitForFunction(n=>JSON.parse(document.getElementById('selvaVoxelHud')?.dataset.magicReceipt??'null')?.serial>n,prior)
   const after=await hud(),r=JSON.parse(after.magicReceipt)
   assert.equal(Number(after.magicCasts),cost+1);assert.equal(r.status,expect,JSON.stringify(r))
   if(material)assert.equal(r.ledger?.material,material)
   if(reason)assert.equal(r.reason,reason)
   if(r.stimulus){
     assert.equal(r.stimulus.energyJ,heavy?6000:500)
     assert.equal(r.stimulus.radiusM,heavy?.35:.20)
     assert.deepEqual(r.stimulus.positionM,Object.values(r.contactPoint))
     assert.ok(Math.hypot(r.contactPoint.x-r.point.x,r.contactPoint.y-r.point.y,r.contactPoint.z-r.point.z)>.04)
   }else assert.notEqual(r.reason,null)
   if(r.status==='committed')assert.equal(Number(after.revision),Number(before.revision)+1)
   else assert.equal(after.revision,before.revision)
   await stopTiming(name);await shot(name+'-after')
   receipts.push({name,before,after,receipt:r,videoStartS,videoEndS:(performance.now()-started)/1000})
   console.log('Native paid terrain cast',name,JSON.stringify(r));writeFileSync(join(out,'partial-casts.json'),JSON.stringify({receipts,phases},null,2))
   // Return to the normal fully recovered mana/cooldown state before the
   // next trusted aim; do not compare different residual recoil histories.
   await page.waitForFunction(()=>Number(document.getElementById('selvaVoxelHud')?.dataset.magicMana)>=99.9)
   return r
 }
 await aim(-2.1,1)
 const loam=await fire('01-brasa-terra',false,{expect:'committed',material:'dry-loam'})
 assert.ok(loam.ledger.removedM3>0)
 await aim(0,2)
 const weak=await fire('02-brasa-pedra',false,{expect:'denied',reason:'insufficient-work-or-material'})
 assert.equal(weak.stimulus.energyJ,loam.stimulus.energyJ)
 await aim(0,2)
 const strong=await fire('03-meteoro-pedra',true,{expect:'committed',material:'fractured-scree'})
 assert.ok(strong.ledger.removedM3>.02&&Math.hypot(strong.contactPoint.x-weak.contactPoint.x,strong.contactPoint.z-weak.contactPoint.z)<.06)
 const stable=await saved();assert.equal(JSON.parse(stable).revision,2)
 assert.deepEqual(JSON.parse(stable).timeline.seen,[loam.ledger.owner,strong.ledger.owner].sort())
 // Actual current tree cylinder, not a synthetic fixture. It inhibits
 // terrain edit even while a native collider is behind it.
 await aim(4.7134246956557035,-1.4303069487214088,4.5746239)
 const prop=await fire('04-brasa-arvore',false,{expect:'denied',reason:'wall'})
 assert.equal(prop.stimulus,undefined);assert.equal(await saved(),stable)
 await axis('pitch',.9,'ArrowDown','ArrowUp')
 const sky=await fire('05-brasa-ceu',false,{expect:'denied',reason:'unresident'})
 assert.equal(sky.stimulus,undefined);assert.equal(await saved(),stable)
 // Travel north and return with the edited terrain discarded/reacquired.
 const north=Math.round(Number((await hud()).yaw)/(Math.PI*2))*Math.PI*2;await axis('yaw',north,'ArrowLeft','ArrowRight');await axis('pitch',-.13,'ArrowDown','ArrowUp')
 await startTiming();await page.keyboard.down('KeyW')
 try{await page.waitForFunction(()=>Number(document.getElementById('selvaVoxelHud')?.dataset.z)<-7.8)}
 finally{await page.keyboard.up('KeyW')}
 await full();await stopTiming('voxel-outbound-residency');const away=await hud()
 assert.ok(+away.retired>+start.retired);assert.equal(await saved(),stable)
 await startTiming();await page.keyboard.down('KeyS')
 try{await page.waitForFunction(()=>Number(document.getElementById('selvaVoxelHud')?.dataset.z)>-.3)}
 finally{await page.keyboard.up('KeyS')}
 await full();await stopTiming('voxel-return-residency');const back=await hud();assert.equal(back.revision,'2')
 assert.ok(+back.retired>+away.retired);assert.equal(await saved(),stable)
 await shot('06-retorno')
 const keys=await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('comedia.1.')))
 assert.deepEqual(keys,[])
 if(n>0){await startTiming();await waitFrames();await stopTiming('voxel-stationary-after-edits')};const diagnostic=await f9('default-f9');const inputCount=await page.evaluate(()=>window.proofInputs.length);writeFileSync(join(out,'pre-reload.json'),JSON.stringify({start,receipts,away,back,phases,diagnostic,stored:JSON.parse(stable)},null,2))
 await page.reload();await menu();await full()
 const reopen=await hud();assert.equal(reopen.revision,'2');assert.equal(await saved(),stable)
 assert.equal(await page.evaluate(()=>!!window.lab),false)
 await shot('07-reaberto')
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
 const report={production:true,software:'ANGLE SwiftShader wall rAF; not hardware FPS',viewport:[1180,700],start,receipts,away,back,reopen,stored:JSON.parse(stable),trustedInputs:inputCount,keys,errors,requests,phases,diagnostic:{frames:diagnostic.frames,p50:diagnostic.p50FrameMs,p95:diagnostic.p95FrameMs,p99:diagnostic.p99FrameMs,heapBytes:diagnostic.heapBytes,last:diagnostic.last,resources:diagnostic.resources}}
 writeFileSync(join(out,'proof.json'),JSON.stringify(report,null,2))
 if(page.video()){const video=page.video();await page.close();console.log('Native recording',await video.path())}
 console.log('Native Selva magic terrain end-to-end PASS',JSON.stringify({receipts:receipts.map(x=>x.receipt),inputCount,away:away.z,back:back.z,reopen:reopen.revision}))
}finally{await browser.close()}
