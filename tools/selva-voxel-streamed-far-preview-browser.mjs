// Actual ordinary production natural Selva crop, trusted desktop/mobile input.
// Read-only visible HUD and original scene screenshot, no debug lab.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
const stableProps=process.env.SELVA_STABLE_VISUAL_PROPS==='1'
const physical=process.env.SELVA_SDF_IMPACT==='1'
const ordinary=process.env.SELVA_STREAMED_FAR_ORDINARY==='1'
const file=resolve(process.env.SELVA_STREAMED_FAR_VOXEL_HTML||(ordinary?'dist/research-preview.html':'dist/voxel-selva-streamed-far-preview.html'))
const entryName=ordinary?'Selva voxel · 24 m (experimental)':'Prévia · Selva Escura — cobertura distante 24 m'
const out=resolve(process.env.SNAP_DIR||'/dev/shm/travessia-selva-streamed-far-voxel-proof');mkdirSync(out,{recursive:true})
const modes=process.env.SELVA_STREAMED_FAR_VOXEL_CASES?.split(',')??['desktop','mobile']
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
  const entry=page.getByRole('button',{name:entryName,exact:true})
  if(mobile)await entry.tap();else await entry.click()
  const snap=()=>page.locator('#selvaVoxelHud').evaluate(el=>({...el.dataset}))
  const full=()=>page.waitForFunction(()=>{const d=document.getElementById('selvaVoxelHud')?.dataset;return d?.farStatus==='ready'&&d.world==='72'&&Number(d.farCovered)+Number(d.resident)===72&&Number(d.resident)<=12&&Number(d.farTriangles)<=40000&&Number(d.farBytes)<=4194304&&Number(d.farVisible)>0&&d.farInFlight==='0'&&d.farDuplicate==='0'&&d.farStale==='0'})
  await page.evaluate(stableProps=>{const hud=document.getElementById('selvaVoxelHud');window.farGateFailures=[];const observer=new MutationObserver(()=>{const d=hud.dataset;if((stableProps&&d.farStatus==='ready'&&d.visualProps!=='10')||d.farDuplicate!=='0'||d.farStale!=='0'||Number(d.resident)>12||Number(d.farInFlight)>1||Number(d.farTriangles)>40000||Number(d.farBytes)>4194304)if(d.farStatus)window.farGateFailures.push({...d})});observer.observe(hud,{attributes:true})},stableProps)
  await page.waitForFunction(()=>{const d=document.getElementById('selvaVoxelHud')?.dataset;return Number(d?.props)>=2&&d.grounded==='true'&&d.world==='72'&&d.resident==='12'&&d.ready==='true'})
  await full()
  const start=await snap();if(stableProps)assert.equal(start.visualProps,'10');assert.ok(+start.props>=2);assert.equal(start.farSnapshots,'1');assert.equal(start.world,'72');assert.equal(start.resident,'12');assert.ok(Math.abs(+start.feet-3.45)<.05)
  await page.screenshot({path:join(out,mode+'-selva-streamed-far-start.png')})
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
  async function aimTrail(){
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
   await full()
   const aim=await snap();assert.ok(Math.abs(+aim.yaw-Math.PI)<.13&&Math.abs(+aim.pitch+.45)<.10,JSON.stringify(aim));assert.ok(Math.hypot(+aim.x,+aim.z)<.08)
   await page.waitForFunction(()=>{const d=document.getElementById('selvaVoxelHud')?.dataset;return d?.toolReady==='true'&&d.resident==='12'&&d.ready==='true'})
   return aim
  }
  const aim=await aimTrail()
  if(mode==='temporary'){
    const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('travessia.voxel-selva-streamed-far-crop.v1')))
    for(let i=0;i<3;i++)await page.keyboard.press('KeyR')
    await page.waitForFunction(()=>document.getElementById('handName').textContent.includes('temporário'))
    await page.screenshot({path:join(out,'lease-before.png')})
    await page.mouse.down();await page.mouse.up()
    await page.waitForFunction(()=>document.getElementById('selvaVoxelHud')?.dataset.revision==='1')
    const opened=await snap(),during=await read()
    assert.equal(during.version,2)
    const [layer]=during.timeline.leases
    assert.equal(layer.expires-layer.start,600)
    assert.ok(layer.cuts.length>0)
    await page.screenshot({path:join(out,'lease-open.png')})
    assert.deepEqual(await page.evaluate(()=>window.farGateFailures),[])
    await page.reload()
    await page.getByRole('button',{name:entryName,exact:true}).click()
    await page.waitForFunction(()=>document.getElementById('selvaVoxelHud')?.dataset.revision==='1')
    const resumed=await read()
    assert.deepEqual(resumed.timeline.leases,during.timeline.leases)
    assert.ok(resumed.timeline.tick>=during.timeline.tick&&resumed.timeline.tick<layer.expires)
    await aimTrail()
    await page.waitForFunction(()=>document.getElementById('selvaVoxelHud')?.dataset.revision==='2')
    await full()
    const restored=await snap(),after=await read()
    assert.equal(restored.farStatus,'ready')
    assert.equal(restored.farDuplicate,'0');assert.equal(restored.farStale,'0')
    assert.deepEqual(after.timeline.leases,[])
    assert.deepEqual(after.deltas,[])
    assert.equal(after.timeline.tick,layer.expires)
    assert.equal(await page.evaluate(()=>!!window.lab),false)
    assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
    await page.screenshot({path:join(out,'lease-restored.png')})
    const record={start,aim,opened,restored,layer,resumed:resumed.timeline.tick,expired:after.timeline.tick,errors,requests}
    writeFileSync(join(out,'lease-proof.json'),JSON.stringify(record,null,2))
    console.log('Selva temporary',JSON.stringify(record))
    continue
  }
  if(physical){
   if(mobile)await page.getByRole('button',{name:'Ferramenta',exact:true}).tap()
   else await page.keyboard.press('KeyR')
   await page.screenshot({path:join(out,mode+'-before-impact.png')})
  }
  if(mobile){await page.getByRole('button',{name:'Ferramenta',exact:true}).tap();await page.getByRole('button',{name:'Escavar',exact:true}).tap()}
  else{await page.keyboard.press('KeyR');await page.mouse.down();await page.mouse.up()}
  await page.waitForFunction(()=>document.getElementById('selvaVoxelHud')?.dataset.revision==='1')
  if(physical){
   assert.match(await page.locator('#handName').textContent(),/Impacto/)
   await page.screenshot({path:join(out,mode+'-impact.png')})
  }
  await full()
  const saved=await page.evaluate(()=>localStorage.getItem('travessia.voxel-selva-streamed-far-crop.v1'));assert.equal(JSON.parse(saved).revision,1)
  await page.screenshot({path:join(out,mode+'-selva-streamed-far-edit.png')})
  // Actual move from the crater to the north bank and back. No teleport.
  if(mobile){for(let i=0;i<12;i++){const p=await snap(),d=-.13-Number(p.pitch);if(Math.abs(d)<.035)break;await touchMove(0,Math.max(-45,Math.min(45,-d/.004)),4);await page.waitForTimeout(150)}}
  else{await page.keyboard.down('ArrowUp');try{await page.waitForFunction(()=>Number(document.getElementById('selvaVoxelHud')?.dataset.pitch)>-.2)}finally{await page.keyboard.up('ArrowUp')}}
  const afterDig=await snap();assert.ok(Number(afterDig.pitch)>-.3,JSON.stringify(afterDig))
  let release=await walk(false)
  try{await page.waitForFunction(()=>{const d=document.getElementById('selvaVoxelHud')?.dataset;return Number(d?.z)<-7.8&&d.grounded==='true'})}finally{await release()}
  await full()
  const far=await snap();if(stableProps)assert.equal(far.visualProps,'10');assert.ok(+far.retired>+afterDig.retired&&+far.loaded>+afterDig.loaded&&+far.resident<=12&&+far.props>=1,JSON.stringify(far))
  await page.screenshot({path:join(out,mode+'-selva-streamed-far-torches.png')})
  release=await walk(true)
  try{await page.waitForFunction(()=>{const d=document.getElementById('selvaVoxelHud')?.dataset;return Number(d?.z)>-.3&&d.grounded==='true'})}finally{await release()}
  await full()
  const back=await snap();if(stableProps)assert.equal(back.visualProps,'10');assert.ok(+back.retired>+far.retired&&+back.resident<=12&&back.revision==='1',JSON.stringify(back))
  assert.equal(await page.evaluate(()=>localStorage.getItem('travessia.voxel-selva-streamed-far-crop.v1')),saved)
  await page.screenshot({path:join(out,mode+'-selva-streamed-far-return.png')})
  assert.deepEqual(await page.evaluate(()=>window.farGateFailures),[])
  const receipt=await page.evaluate(()=>({production:!window.lab,touch:!!document.querySelector('.travessia-touch:not([hidden])'),inputs:window.proofInputs.length,campaignKeys:Object.keys(localStorage).filter(k=>k.startsWith('comedia.1.')),terrainKeys:Object.keys(localStorage).filter(k=>k.startsWith('travessia.voxel'))}))
  assert.equal(receipt.production,true);assert.equal(receipt.touch,mobile);assert.deepEqual(receipt.campaignKeys,[]);assert.deepEqual(receipt.terrainKeys,['travessia.voxel-selva-streamed-far-crop.v1'])
  await page.reload()
  const reopen=page.getByRole('button',{name:entryName,exact:true});if(mobile)await reopen.tap();else await reopen.click()
  await page.waitForFunction(()=>{const d=document.getElementById('selvaVoxelHud')?.dataset;return d?.revision==='1'&&Number(d.props)>=2&&d.grounded==='true'&&d.world==='72'&&d.resident==='12'&&d.ready==='true'})
  assert.equal(await page.evaluate(()=>localStorage.getItem('travessia.voxel-selva-streamed-far-crop.v1')),saved)
  await full()
  const restored=await snap();if(stableProps)assert.equal(restored.visualProps,'10');assert.equal(restored.farSnapshots,'1')
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  writeFileSync(join(out,mode+'-selva-streamed-far-proof.json'),JSON.stringify({mode,ordinary,start,aim,afterDig,far,back,restored,saved,receipt,errors,requests},null,2))
  console.log('Native Selva voxel preview',JSON.stringify({mode,start,aim,far,back,restored,receipt,errors,requests}))
 }finally{await browser.close()}
}
