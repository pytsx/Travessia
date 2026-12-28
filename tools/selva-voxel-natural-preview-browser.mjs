// Actual ordinary production natural Selva crop, trusted desktop/mobile input.
// Read-only visible HUD and original scene screenshot, no debug lab.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
const ordinary=process.env.SELVA_NATURAL_ORDINARY_MENU==='1'
const file=resolve(process.env.SELVA_NATURAL_VOXEL_HTML||(ordinary?'dist/index.html':'dist/voxel-selva-natural-preview.html'))
const menuEntry=ordinary?/Selva voxel \(experimental\)/:/Prévia · Selva Escura — escavação natural/
const out=resolve(process.env.SNAP_DIR||'/dev/shm/travessia-selva-natural-voxel-proof');mkdirSync(out,{recursive:true})
const modes=process.env.SELVA_NATURAL_VOXEL_CASES?.split(',')??['desktop','mobile']
for(const mode of modes){
 const mobile=mode==='mobile',browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,ignoreDefaultArgs:['--disable-dev-shm-usage'],args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
 try{
  const page=await newNativeAudioPage(browser,{viewport:{width:mobile?844:1180,height:mobile?390:700},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,offline:true})
  page.setDefaultTimeout(120000);const errors=[],requests=[]
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
  await page.addInitScript(({mobile})=>{
   if(!mobile)Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
   window.proofInputs=[]
   for(const type of ['keydown','keyup','pointerdown','pointerup','pointermove','pointercancel'])document.addEventListener(type,e=>{if(e.isTrusted)window.proofInputs.push({type,key:e.code??null,pointer:e.pointerType??null})},true)
  },{mobile})
  await page.goto(pathToFileURL(file).href)
  if(ordinary){
   assert.equal(await page.getByRole('button',{name:/^Campanha$/}).count(),1)
   assert.equal(await page.getByRole('button',{name:/^Modo livre$/}).count(),1)
   await page.screenshot({path:join(out,mode+'-ordinary-menu.png')})
  }
  const entry=page.getByRole('button',{name:menuEntry})
  if(mobile)await entry.tap();else await entry.click()
  const snap=()=>page.locator('#selvaVoxelHud').evaluate(el=>({...el.dataset}))
  await page.waitForFunction(()=>{const d=document.getElementById('selvaVoxelHud')?.dataset;return d?.props==='3'&&d.grounded==='true'})
  const start=await snap();assert.equal(start.props,'3');assert.ok(Math.abs(+start.feet-3.45)<.05)
  await page.screenshot({path:join(out,mode+'-selva-natural-start.png')})
  const cdp=mobile?await page.context().newCDPSession(page):null
  async function touchMove(dx,dy,id=1){
   const start={x:550,y:165,id}
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[start]})
   await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...start,x:start.x+dx,y:start.y+dy}]})
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  }
  async function walk(forward){
   if(!mobile){const key=forward?'KeyW':'KeyS';await page.keyboard.down(key);return ()=>page.keyboard.up(key)}
   const stick=await page.locator('.travessia-touch-stick').boundingBox(),center={x:stick.x+stick.width/2,y:stick.y+stick.height/2,id:2}
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[center]})
   await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...center,y:center.y+(forward?-1:1)*stick.height*.36}]})
   return ()=>cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  }
  let release=await walk(true)
  try{await page.waitForFunction(()=>Number(document.getElementById('selvaVoxelHud')?.dataset.z)<-1.4)}finally{await release()}
  await page.screenshot({path:join(out,mode+'-selva-natural-torches.png')})
  release=await walk(false)
  try{await page.waitForFunction(()=>Number(document.getElementById('selvaVoxelHud')?.dataset.z)>-.15)}finally{await release()}
  // Aim along the actual bare trail south of the original source spawn.
  // Closed-loop trusted input, not an injected camera/body pose.
  if(mobile){
   for(let i=0;i<12;i++){
    const p=await snap(),dyaw=Math.PI-Number(p.yaw),dpitch=-.45-Number(p.pitch)
    if(Math.abs(dyaw)<.035&&Math.abs(dpitch)<.025)break
    await touchMove(Math.max(-140,Math.min(140,dyaw/.004)),Math.max(-45,Math.min(45,-dpitch/.004)),3)
    await page.waitForTimeout(150)
   }
  }else{
   // Keyboard look is an existing normal input adapter. Correct only using
   // trusted short directional button presses and actual HUD pose.
   await page.keyboard.down('ArrowRight')
   try{await page.waitForFunction(()=>Number(document.getElementById('selvaVoxelHud')?.dataset.yaw)>3.05)}finally{await page.keyboard.up('ArrowRight')}
   for(let i=0;i<20;i++){
    const p=await snap(),d=Math.PI-Number(p.yaw);if(Math.abs(d)<.045)break
    const key=d>0?'ArrowRight':'ArrowLeft';await page.keyboard.down(key);await page.waitForTimeout(Math.max(17,Math.min(60,Math.abs(d)*350)));await page.keyboard.up(key)
   }
   await page.keyboard.down('ArrowDown')
   try{await page.waitForFunction(()=>Number(document.getElementById('selvaVoxelHud')?.dataset.pitch)<-.425)}finally{await page.keyboard.up('ArrowDown')}
  }
  const aim=await snap();assert.ok(Math.abs(+aim.yaw-Math.PI)<.13&&Math.abs(+aim.pitch+.45)<.10,JSON.stringify(aim))
  if(mobile){await page.getByRole('button',{name:'Ferramenta',exact:true}).tap();await page.getByRole('button',{name:'Escavar',exact:true}).tap()}
  else{await page.keyboard.press('KeyR');await page.mouse.down();await page.mouse.up()}
  await page.waitForFunction(()=>document.getElementById('selvaVoxelHud')?.dataset.revision==='1')
  const saved=await page.evaluate(()=>localStorage.getItem('travessia.voxel-selva-sphere-crop.v1'));assert.equal(JSON.parse(saved).revision,1)
  await page.screenshot({path:join(out,mode+'-selva-natural-edit.png')})
  if(mobile){await touchMove(0,50,4)}else{await page.keyboard.down('ArrowDown');try{await page.waitForFunction(()=>Number(document.getElementById('selvaVoxelHud')?.dataset.pitch)<-.65)}finally{await page.keyboard.up('ArrowDown')}}
  await page.screenshot({path:join(out,mode+'-selva-natural-detail.png')})
  const receipt=await page.evaluate(()=>({production:!window.lab,touch:!!document.querySelector('.travessia-touch:not([hidden])'),inputs:window.proofInputs.length,campaignKeys:Object.keys(localStorage).filter(k=>k.startsWith('comedia.1.')),terrainKeys:Object.keys(localStorage).filter(k=>k.startsWith('travessia.voxel'))}))
  assert.equal(receipt.production,true);assert.equal(receipt.touch,mobile);assert.deepEqual(receipt.campaignKeys,[]);assert.deepEqual(receipt.terrainKeys,['travessia.voxel-selva-sphere-crop.v1'])
  if(ordinary){
   if(mobile)await page.getByRole('button',{name:'Pausa',exact:true}).tap();else await page.keyboard.press('Escape')
   await page.getByRole('button',{name:'Voltar ao menu'}).click()
   await page.locator('#home').waitFor({state:'visible'})
   assert.equal(await page.locator('.travessia-touch').count(),0,'normal no-query touch mode restored')
   assert.deepEqual(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('comedia.1.'))),[])
  }else await page.reload()
  const reopen=page.getByRole('button',{name:menuEntry});if(mobile)await reopen.tap();else await reopen.click()
  await page.waitForFunction(()=>{const d=document.getElementById('selvaVoxelHud')?.dataset;return d?.revision==='1'&&d.props==='3'&&d.grounded==='true'})
  assert.equal(await page.evaluate(()=>localStorage.getItem('travessia.voxel-selva-sphere-crop.v1')),saved)
  const restored=await snap()
  if(ordinary){
   if(mobile)await page.getByRole('button',{name:'Pausa',exact:true}).tap();else await page.keyboard.press('Escape')
   await page.getByRole('button',{name:'Voltar ao menu'}).click()
   await page.locator('#home').waitFor({state:'visible'})
   await page.getByRole('button',{name:/^Modo livre$/}).click()
   await page.locator('#name').fill('Verificação normal')
   await page.getByRole('button',{name:'Escolher destino'}).click()
   await page.locator('.card').filter({hasText:'Selva Escura'}).click()
   await page.locator('#hud').waitFor({state:'visible'})
   assert.equal(await page.locator('#selvaVoxelHud').isVisible(),false)
   assert.equal(await page.locator('#voxelStreamHud').isVisible(),false)
   assert.equal(await page.locator('.travessia-touch').count(),0)
   assert.equal(await page.evaluate(()=>localStorage.getItem('travessia.voxel-selva-sphere-crop.v1')),saved)
   assert.ok(await page.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith('comedia.1.livre.'))))
   await page.screenshot({path:join(out,mode+'-ordinary-return.png')})
  }
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  writeFileSync(join(out,mode+'-selva-natural-proof.json'),JSON.stringify({mode,start,aim,restored,saved,receipt,errors,requests},null,2))
  console.log('Native Selva voxel preview',JSON.stringify({mode,start,aim,restored,receipt,errors,requests}))
 }finally{await browser.close()}
}
