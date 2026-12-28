// Actual ordinary production material-blended natural Selva crop, trusted desktop/mobile input.
// Read-only visible HUD and original scene screenshot, no debug lab.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
const file=resolve(process.env.SELVA_BLEND_PERSISTENCE_HTML||'dist/voxel-selva-blend-persistence-preview.html')
const out=resolve(process.env.SNAP_DIR||'/dev/shm/travessia-selva-blend-persistence-proof');mkdirSync(out,{recursive:true})
const modes=process.env.SELVA_BLEND_PERSISTENCE_CASES?.split(',')??['desktop','mobile','quota']
for(const mode of modes){
 const mobile=mode==='mobile',quota=mode==='quota',browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,ignoreDefaultArgs:['--disable-dev-shm-usage'],args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
 try{
  const page=await newNativeAudioPage(browser,{viewport:{width:mobile?844:1180,height:mobile?390:700},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,offline:true,acceptDownloads:true})
  page.setDefaultTimeout(120000);const errors=[],requests=[]
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
  await page.addInitScript(({mobile,quota})=>{
   if(!mobile)Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
   if(quota){const old=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key==='travessia.voxel-selva-blend-crop.v1')throw new DOMException('fixture quota','QuotaExceededError');return old.call(this,key,value)}}
   window.proofInputs=[]
   for(const type of ['keydown','keyup','pointerdown','pointerup','pointermove','pointercancel'])document.addEventListener(type,e=>{if(e.isTrusted)window.proofInputs.push({type,key:e.code??null,pointer:e.pointerType??null,x:e.clientX??null,y:e.clientY??null})},true)
  },{mobile,quota})
  await page.goto(pathToFileURL(file).href)
  const entry=page.getByRole('button',{name:/Prévia · Selva Escura — materiais integrados/})
  if(mobile)await entry.tap();else await entry.click()
  const snap=()=>page.locator('#selvaVoxelHud').evaluate(el=>({...el.dataset}))
  await page.waitForFunction(()=>{const d=document.getElementById('selvaVoxelHud')?.dataset;return d?.props==='3'&&d.grounded==='true'})
  const start=await snap();assert.equal(start.props,'3');assert.ok(Math.abs(+start.feet-3.45)<.05)
  await page.screenshot({path:join(out,mode+'-selva-blend-start.png')})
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
  await page.screenshot({path:join(out,mode+'-selva-blend-torches.png')})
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
  // Quota fixture only: keyboard coarse input is fixed-tick, so
  // wall-time pulses can overshoot under software rendering. Use the actual
  // pointer-lock fallback, no mouse button, with the visible HUD as feedback.
  // The same final aim guard and accepted edit evidence remain mandatory.
  if(quota){
   const point=await page.evaluate(()=>{
    const canvas=document.getElementById('world'),rect=canvas.getBoundingClientRect()
    const last=[...window.proofInputs].reverse().find(e=>e.pointer==='mouse'&&Number.isFinite(e.x)&&Number.isFinite(e.y))
    const safe=(x,y)=>x>=rect.left+125&&x<=rect.right-125&&y>=rect.top+125&&y<=rect.bottom-125&&document.elementFromPoint(x,y)===canvas
    if(last&&safe(last.x,last.y))return {x:last.x,y:last.y,move:false}
    for(const a of [.5,.4,.6])for(const b of [.5,.4,.6]){const x=rect.left+rect.width*a,y=rect.top+rect.height*b;if(safe(x,y))return {x,y,move:true}}
    throw Error('No trusted canvas aim area')
   })
   let {x,y}=point
   if(point.move){await page.mouse.move(x,y);await page.evaluate(async()=>{await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame)})}
   for(let i=0;i<3;i++){
    const before=await snap(),yaw=Number(before.yaw),pitch=Number(before.pitch),dYaw=Math.PI-yaw,dPitch=-.45-pitch
    if(Math.abs(dYaw)<.035&&Math.abs(dPitch)<.025)break
    const dx=Math.abs(dYaw)<.035?0:Math.max(-120,Math.min(120,Math.round(dYaw/.0023)))
    const dy=Math.abs(dPitch)<.025?0:Math.max(-120,Math.min(120,Math.round(-dPitch/.0023)))
    const target={x:x+dx,y:y+dy}
    assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)===document.getElementById('world'),target),true,'trusted pointer target must be actual world canvas')
    await page.mouse.move(target.x,target.y)
    await page.waitForFunction(({yaw,pitch,dx,dy})=>{
     const p=document.getElementById('selvaVoxelHud').dataset
     return (!dx||Math.sign(+p.yaw-yaw)===Math.sign(dx))&&(!dy||Math.sign(+p.pitch-pitch)===-Math.sign(dy))
    },{yaw,pitch,dx,dy})
    x=target.x;y=target.y
    console.log('Quota trusted mouse aim correction',i+1,JSON.stringify({before,dx,dy,after:await snap()}))
   }
  }
  const aim=await snap();assert.ok(Math.abs(+aim.yaw-Math.PI)<.13&&Math.abs(+aim.pitch+.45)<.10,JSON.stringify(aim))
  if(mobile){await page.getByRole('button',{name:'Ferramenta',exact:true}).tap();await page.getByRole('button',{name:'Escavar',exact:true}).tap()}
  else{await page.keyboard.press('KeyR');await page.mouse.down();await page.mouse.up()}
  await page.waitForFunction(()=>document.getElementById('selvaVoxelHud')?.dataset.revision==='1')
  const status=page.locator('#selvaVoxelSaveStatus')
  await page.waitForFunction(quota=>document.getElementById('selvaVoxelSaveStatus')?.textContent.includes(quota?'não salva':'salva neste navegador'),quota)
  assert.match(await status.innerText(),quota?/Edição 1 aplicada; não salva/:/Edição 1 aplicada e salva neste navegador/)
  const dug=await page.evaluate(()=>localStorage.getItem('travessia.voxel-selva-blend-crop.v1'));if(quota)assert.equal(dug,null);else assert.equal(JSON.parse(dug).revision,1)
  await page.screenshot({path:join(out,mode+'-persistence-dig.png')})
  if(!quota){
   if(mobile)await page.getByRole('button',{name:'Preencher',exact:true}).tap();else await page.keyboard.press('KeyE')
   await page.waitForFunction(()=>document.getElementById('selvaVoxelHud')?.dataset.revision==='2');await page.waitForFunction(()=>document.getElementById('selvaVoxelSaveStatus')?.textContent.includes('Edição 2 aplicada e salva neste navegador'))
  }
  const saved=await page.evaluate(()=>localStorage.getItem('travessia.voxel-selva-blend-crop.v1'));if(quota)assert.equal(saved,null);else assert.equal(JSON.parse(saved).revision,2)
  const receipt=await page.evaluate(()=>({production:!window.lab,touch:!!document.querySelector('.travessia-touch:not([hidden])'),inputs:window.proofInputs.length,campaignKeys:Object.keys(localStorage).filter(k=>k.startsWith('comedia.1.')),terrainKeys:Object.keys(localStorage).filter(k=>k.startsWith('travessia.voxel'))}))
  assert.equal(receipt.production,true);assert.equal(receipt.touch,mobile);assert.ok(receipt.inputs>=3);assert.deepEqual(receipt.campaignKeys,[]);assert.deepEqual(receipt.terrainKeys,quota?[]:['travessia.voxel-selva-blend-crop.v1'])
  if(mobile)await page.getByRole('button',{name:'Pausa',exact:true}).tap();else await page.keyboard.press('Escape')
  const exportButton=page.getByRole('button',{name:'Exportar terreno JSON'});await exportButton.waitFor()
  const downloadPromise=page.waitForEvent('download');if(mobile)await exportButton.tap();else await exportButton.click();const download=await downloadPromise
  assert.equal(download.suggestedFilename(),`selva-terreno-edicao-${quota?1:2}.json`)
  const exported=readFileSync(await download.path(),'utf8'),exportSnapshot=JSON.parse(exported);assert.equal(exportSnapshot.revision,quota?1:2);assert.ok(exportSnapshot.deltas.length>0)
  if(!quota)assert.equal(exported,saved)
  await page.waitForFunction(()=>document.getElementById('voxelSnapshotExportStatus')?.textContent.includes('Download solicitado'))
  await page.screenshot({path:join(out,mode+'-persistence-export.png')})
  assert.equal(await page.evaluate(()=>localStorage.getItem('travessia.voxel-selva-blend-crop.v1')),saved)
  await page.reload();const reopen=page.getByRole('button',{name:/Prévia · Selva Escura — materiais integrados/});if(mobile)await reopen.tap();else await reopen.click()
  await page.waitForFunction(q=>{const d=document.getElementById('selvaVoxelHud')?.dataset;return d?.revision===(q?'0':'2')&&d.props==='3'&&d.grounded==='true'},quota)
  if(!quota)assert.equal(await page.evaluate(()=>localStorage.getItem('travessia.voxel-selva-blend-crop.v1')),saved)
  const restored=await snap();assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  writeFileSync(join(out,mode+'-persistence-proof.json'),JSON.stringify({mode,start,aim,restored,dug,saved,exported,receipt,errors,requests},null,2))
  console.log('Native Selva persistence',JSON.stringify({mode,start,aim,restored,receipt,errors,requests,exportRevision:exportSnapshot.revision}))
 }finally{await browser.close()}
}
