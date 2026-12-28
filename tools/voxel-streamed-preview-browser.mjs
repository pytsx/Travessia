// Ordinary production HTML. Trusted desktop or touch controls only;
// read-only visible HUD data comes from the actual Game/native residency.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
const file=resolve(process.env.VOXEL_STREAM_HTML||'dist/voxel-streamed-preview.html')
const out=resolve(process.env.SNAP_DIR||'/dev/shm/travessia-voxel-stream-proof');mkdirSync(out,{recursive:true})
const modes=process.env.VOXEL_STREAM_CASES?.split(',')??['desktop','mobile']
for(const mode of modes){
 const mobile=mode==='mobile',browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,ignoreDefaultArgs:['--disable-dev-shm-usage'],args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
 try{
  const page=await newNativeAudioPage(browser,{viewport:{width:mobile?844:1180,height:mobile?390:700},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,offline:true})
  page.setDefaultTimeout(120000);const errors=[],requests=[]
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop/i.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
  await page.addInitScript(({mobile})=>{
   if(!mobile)Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
   window.proofInputs=[]
   for(const type of ['keydown','keyup','pointerdown','pointerup','pointermove','pointercancel'])document.addEventListener(type,e=>{if(e.isTrusted)window.proofInputs.push({type,key:e.code??null,pointer:e.pointerType??null})},true)
  },{mobile})
  await page.goto(pathToFileURL(file).href)
  const entry=page.getByRole('button',{name:/Prévia · terreno volumétrico extenso/})
  const cursor=await entry.boundingBox();assert(cursor)
  if(mobile)await entry.tap();else await entry.click()
  const snap=()=>page.locator('#voxelStreamHud').evaluate(el=>({...el.dataset}))
  await page.waitForFunction(()=>{const s=document.getElementById('voxelStreamHud')?.dataset;return s?.grounded==='true'&&Number(s?.ready)>=2})
  const start=await snap();assert.equal(start.world,'48');assert.ok(+start.resident<=12);assert.ok(+start.x< -22)
  await page.screenshot({path:join(out,mode+'-start.png')})
  const cdp=mobile?await page.context().newCDPSession(page):null
  // Same real authored starting aim and host action used by CPU proof.
  // Wait for all admitted nearby chunks; a tool ray must be resident.
  await page.waitForFunction(()=>Number(document.getElementById('voxelStreamHud')?.dataset.ready)===12)
  if(mobile){
   await page.getByRole('button',{name:'Ferramenta',exact:true}).tap()
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:560,y:165,id:3}]})
   await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:560,y:200,id:3}]})
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
   await page.getByRole('button',{name:'Escavar',exact:true}).tap()
  }else{
   await page.keyboard.press('KeyR')
   await page.mouse.move(cursor.x+cursor.width/2,cursor.y+cursor.height/2+61,{steps:4})
   await page.mouse.down();await page.mouse.up()
  }
  await page.waitForFunction(()=>document.getElementById('voxelStreamHud')?.dataset.revision==='1')
  const saved=await page.evaluate(()=>localStorage.getItem('travessia.voxel-streamed-preview.v1'))
  assert.equal(JSON.parse(saved).revision,1)
  await page.screenshot({path:join(out,mode+'-edit.png')})
  // Real lateral movement keeps the route away from the excavated floor.
  if(mobile){
   const stick=await page.locator('.travessia-touch-stick').boundingBox(),center={x:stick.x+stick.width/2,y:stick.y+stick.height/2,id:4}
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[center]})
   await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...center,x:center.x+stick.width*.36}]})
  }else await page.keyboard.down('KeyD')
  try{await page.waitForFunction(()=>Number(document.getElementById('voxelStreamHud')?.dataset.z)>-5.2)}finally{if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});else await page.keyboard.up('KeyD')}
  await page.waitForFunction(()=>document.getElementById('voxelStreamHud')?.dataset.grounded==='true')
  const jumpStart=await snap()
  // Observe the real DOM render batch before trusted jump input, rather
  // than missing a short airborne interval between slow browser RPCs.
  await page.evaluate(()=>{
   const el=document.getElementById('voxelStreamHud');window.jumpReceipts=[]
   const observer=new MutationObserver(()=>{window.jumpReceipts.push({grounded:el.dataset.grounded,feet:Number(el.dataset.feet)})})
   observer.observe(el,{attributes:true,attributeFilter:['data-grounded','data-feet']})
  })
  if(mobile)await page.getByRole('button',{name:'Pular',exact:true}).tap()
  else await page.keyboard.press('Space')
  await page.waitForFunction(()=>{const a=window.jumpReceipts;const air=a.findIndex(r=>r.grounded==='false');return air>=0&&a.slice(air+1).some(r=>r.grounded==='true')})
  const jump=await page.evaluate(()=>window.jumpReceipts);assert.ok(Math.max(...jump.map(r=>r.feet))-Number(jumpStart.feet)>.5)
  async function move(forward){
   if(!mobile){await page.keyboard.down('ShiftLeft');await page.keyboard.down(forward?'KeyW':'KeyS');return async()=>{await page.keyboard.up(forward?'KeyW':'KeyS');await page.keyboard.up('ShiftLeft')}}
   const stick=await page.locator('.travessia-touch-stick').boundingBox(),run=await page.locator('.travessia-touch button[data-pad="10"]').boundingBox()
   assert.ok(stick&&run)
   const center={x:stick.x+stick.width/2,y:stick.y+stick.height/2,id:1},runTouch={x:run.x+run.width/2,y:run.y+run.height/2,id:2}
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[center,runTouch]})
   await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...center,y:center.y+(forward?-1:1)*stick.height*.36},runTouch]})
   return ()=>cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  }
  let release=await move(true)
  try{await page.waitForFunction(()=>Number(document.getElementById('voxelStreamHud')?.dataset.x)>22)}finally{await release()}
  const far=await snap();assert.ok(+far.loaded>12&&+far.retired>0&&+far.resident<=12)
  await page.screenshot({path:join(out,mode+'-far.png')})
  release=await move(false)
  try{await page.waitForFunction(()=>Number(document.getElementById('voxelStreamHud')?.dataset.x)<-21)}finally{await release()}
  const back=await snap();assert.ok(+back.retired>+far.retired&&+back.resident<=12)
  await page.screenshot({path:join(out,mode+'-return.png')})
  assert.equal(await page.evaluate(()=>localStorage.getItem('travessia.voxel-streamed-preview.v1')),saved)
  const receipt=await page.evaluate(()=>({production:!window.lab,touch:!!document.querySelector('.travessia-touch:not([hidden])'),inputs:window.proofInputs.length,campaignKeys:Object.keys(localStorage).filter(k=>k.startsWith('comedia.1.'))}))
  assert.equal(receipt.production,true);assert.equal(receipt.touch,mobile);assert.deepEqual(receipt.campaignKeys,[])
  await page.reload();const reopenedEntry=page.getByRole('button',{name:/Prévia · terreno volumétrico extenso/})
  if(mobile)await reopenedEntry.tap();else await reopenedEntry.click()
  await page.waitForFunction(()=>document.getElementById('voxelStreamHud')?.dataset.revision==='1'&&document.getElementById('voxelStreamHud')?.dataset.grounded==='true')
  assert.equal(await page.evaluate(()=>localStorage.getItem('travessia.voxel-streamed-preview.v1')),saved)
  const reopened=await snap()
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  writeFileSync(join(out,mode+'-proof.json'),JSON.stringify({mode,start,far,back,jump,reopened,saved,receipt,errors,requests},null,2))
  console.log('Actual streamed voxel preview',JSON.stringify({mode,start,far,back,receipt,errors,requests}))
 }finally{await browser.close()}
}
