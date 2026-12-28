// Normal no-query integrated HTML, trusted input only. Native physics receipt
// comes from the existing visible HUD and actual independent terrain snapshot.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
const file=resolve(process.env.VOXEL_SUITE_HTML||'dist/voxel-suite.html')
const out=resolve(process.env.VOXEL_PROOF||'dist/voxel-suite-proof')
mkdirSync(out,{recursive:true})
const modes=process.env.VOXEL_SUITE_CASES?.split(',')??['desktop','mobile']
for(const mode of modes){
 const mobile=mode==='mobile'
 const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,ignoreDefaultArgs:['--disable-dev-shm-usage'],args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
 let page
 const errors=[],network=[],progress=[]
 try{
  page=await newNativeAudioPage(browser,{viewport:{width:mobile?844:1180,height:mobile?390:700},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,offline:true})
  page.setDefaultTimeout(60000)
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  // Actual pointer-lock fallback used by the prior desktop native proof.
  // No simulation, input or rendering globals are replaced.
  await page.addInitScript(({mobile})=>{
   if(!mobile)Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
   window.suiteInputs=[]
   for(const type of ['keydown','keyup','pointerdown','pointerup','pointercancel'])document.addEventListener(type,e=>{if(e.isTrusted)window.suiteInputs.push({type,key:e.code??null,pointer:e.pointerType??null,target:e.target?.getAttribute?.('data-pad')??null})},true)
  },{mobile})
  await page.goto(pathToFileURL(file).href)
  assert.deepEqual(await page.locator('#menu button').allTextContents(),['Prévia · superfície de areia','Prévia · caverna de pedra','Laboratório · atrito dos materiais','Prévia · terreno volumétrico extenso','Opções','Créditos'])
  const cdp=mobile?await page.context().newCDPSession(page):null
  const touch=(type,points=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points})
  const save=()=>page.evaluate(()=>localStorage.getItem('travessia.voxel-material-preview.v1'))
  const photo=name=>page.screenshot({path:join(out,mode+'-'+name+'.jpg'),quality:85})
  let cursor
  async function entry(name,expect){
   const button=page.getByRole('button',{name,exact:true})
   const b=await button.boundingBox();assert(b)
   cursor={x:b.x+b.width/2,y:b.y+b.height/2}
   if(mobile)await button.tap();else await button.click({noWaitAfter:true})
   await page.waitForFunction(expect=>!document.getElementById('hud').hidden&&
     document.getElementById('handName').textContent.includes(expect),expect,{timeout:60000})
   assert.equal(await page.evaluate(()=>typeof window.lab),'undefined')
  }
  async function checkProfile(playground,streamed=false){
   assert.equal(await page.locator('.travessia-touch').count(),mobile?1:0)
   if(mobile){
    const actual=await page.locator('.travessia-touch button').allTextContents()
    assert.deepEqual(actual,playground?['Impulso','Pular','Esquivar','Correr','Pausa']:['Escavar','Pular','Preencher','Esquivar','Correr','Ferramenta','Pausa'])
    assert.equal(await page.locator('.travessia-touch:not([hidden])').count(),1)
   }
   assert.equal(await page.locator('#materialPlaygroundHud').isVisible(),playground)
   assert.equal(await page.locator('#voxelStreamHud').isVisible(),streamed)
  }
  async function action(name){
   if(mobile)await page.getByRole('button',{name,exact:true}).tap()
   else if(name==='Escavar'||name==='Impulso'){await page.mouse.down();await page.mouse.up()}
   else if(name==='Ferramenta')await page.keyboard.press('KeyR')
   else if(name==='Preencher')await page.keyboard.press('KeyE')
   else if(name==='Pausa')await page.keyboard.press('Escape')
  }
  async function home(){
   await action('Pausa')
   const back=page.getByRole('button',{name:'Voltar ao menu',exact:true})
   if(mobile)await back.tap();else await back.click({noWaitAfter:true})
   await page.getByRole('button',{name:'Prévia · superfície de areia',exact:true}).waitFor()
  }
  const toast=pattern=>page.waitForFunction(pattern=>!document.getElementById('toast').hidden&&
    new RegExp(pattern).test(document.getElementById('toast').textContent),pattern,{timeout:30000})
  // Surface uses authored start aim, both normal physical mouse/touch edges.
  await entry('Prévia · superfície de areia','Ferramenta leve');await checkProfile(false)
  await photo('surface-before')
  await action('Escavar');await toast('Escavado.*Areia')
  const sand=JSON.parse(await save());assert.equal(sand.revision,1)
  await photo('surface-sand')
  await action('Preencher');await toast('Material resistente.*Terra')
  assert.equal(JSON.parse(await save()).revision,1)
  await action('Ferramenta');await action('Preencher');await toast('Preenchido.*Terra')
  const original=await save();assert.equal(JSON.parse(original).revision,2)
  progress.push({surface:JSON.parse(original).revision});await home()
  // Existing native rigid comparison; no voxel save writes here.
  await entry('Laboratório · atrito dos materiais','Atrito');await checkProfile(true)
  const state=page.locator('#materialPlaygroundState'),rows=page.locator('#materialPlaygroundRows')
  await page.waitForFunction(()=>document.getElementById('materialPlaygroundState')?.textContent.includes('Pressione'),{},{timeout:60000})
  assert.match(await rows.textContent(),/Areia\s+0\.00 m/)
  await photo('friction-ready')
  if(mobile)await action('Impulso');else await page.keyboard.press('KeyE')
  await page.waitForFunction(()=>document.getElementById('materialPlaygroundState')?.textContent.includes('Resultado'),{},{timeout:60000})
  const final=await rows.textContent()
  assert.match(final,/Areia\s+1\.61 m\s+·\s+μ 0\.48/);assert.match(final,/Terra\s+1\.35 m\s+·\s+μ 0\.68/);assert.match(final,/Pedra\s+1\.21 m\s+·\s+μ 0\.82/)
  assert.equal(await save(),original);await photo('friction-result');progress.push({friction:final})
  if(mobile){
   // Cancel a genuine held touch in old profile before re-entering another;
   // the existing host release barrier owns the cancellation.
   const b=await page.getByRole('button',{name:'Impulso',exact:true}).boundingBox()
   await touch('touchStart',[{x:b.x+b.width/2,y:b.y+b.height/2,id:1}])
   await touch('touchCancel',[])
  }else{
   await page.keyboard.down('KeyE') // retained physical release latch across mode change
  }
  await home()
  await entry('Prévia · caverna de pedra','Ferramenta leve');await checkProfile(false)
  assert.equal(await save(),original)
  if(!mobile){
   await page.keyboard.down('KeyE') // trusted repeat before release must not fill
   await page.keyboard.up('KeyE')
   assert.equal(await save(),original)
  }
  await photo('cave-before')
  // The authored entry yaw=pi/2 and pitch=0. Real look adapter gains are
  // .004/touch CSS px and .0023/mouse unit, default preference sensitivity=1.
  if(mobile){
   await touch('touchStart',[{x:560,y:165,id:2}]);await touch('touchMove',[{x:654.8,y:190,id:2}]);await touch('touchEnd')
  }else{
   await page.mouse.move(cursor.x+165,cursor.y+43,{steps:4})
  }
  await action('Escavar');await toast('Material resistente.*Pedra')
  assert.equal(await save(),original)
  await photo('cave-denied')
  await action('Ferramenta');await action('Escavar');await toast('Escavado.*Pedra')
  const edited=await save();assert.equal(JSON.parse(edited).revision,3)
  await photo('cave-strong');progress.push({cave:JSON.parse(edited).revision})
  // Actual movement in cave with the existing normal control paths.
  if(mobile){
   const b=await page.getByLabel('Mover',{exact:true}).boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2
   await touch('touchStart',[{x,y,id:1}]);await touch('touchMove',[{x,y:y-28,id:1}]);await page.waitForTimeout(700);await touch('touchEnd')
  }else{await page.keyboard.down('KeyW');await page.waitForTimeout(700);await page.keyboard.up('KeyW')}
  await home();await entry('Laboratório · atrito dos materiais','Atrito');await checkProfile(true)
  await page.waitForFunction(()=>document.getElementById('materialPlaygroundState')?.textContent.includes('Pressione'),{},{timeout:60000})
  assert.match(await rows.textContent(),/Areia\s+0\.00 m/);assert.equal(await save(),edited)
  await photo('friction-restart');progress.push({restart:await rows.textContent()})
  // Fourth real menu entry: preserve existing hardness snapshot and switch
  // back from the protected comparison to the existing editing touch profile.
  await home();await entry('Prévia · terreno volumétrico extenso','Ferramenta leve');await checkProfile(false,true)
  await page.waitForFunction(()=>{const d=document.getElementById('voxelStreamHud')?.dataset;return d?.grounded==='true'&&Number(d?.ready)>=2})
  const streamed=await page.locator('#voxelStreamHud').evaluate(el=>({...el.dataset}))
  assert.equal(streamed.world,'48');assert.ok(Number(streamed.resident)<=12);assert.equal(streamed.revision,'0')
  assert.equal(await save(),edited)
  await photo('streamed-start');progress.push({streamed})
  await home();assert.equal(await page.locator('#voxelStreamHud').isVisible(),false);assert.equal(await page.locator('#materialPlaygroundHud').isVisible(),false)
  await entry('Prévia · superfície de areia','Ferramenta leve');await checkProfile(false)
  assert.equal(await save(),edited)
  const receipt=await page.evaluate(()=>({production:!window.lab,noQuery:!location.search,inputs:window.suiteInputs,campaignKeys:Object.keys(localStorage).filter(k=>k.startsWith('comedia.1.')),terrainKeys:Object.keys(localStorage).filter(k=>k.startsWith('travessia.voxel'))}))
  assert(receipt.production&&receipt.noQuery);assert.deepEqual(receipt.campaignKeys,[])
  assert.deepEqual(receipt.terrainKeys,['travessia.voxel-material-preview.v1'])
  assert.ok(receipt.inputs.some(i=>mobile?i.pointer==='touch'&&i.target==='7':i.key==='KeyE'))
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  writeFileSync(join(out,mode+'-receipt.json'),JSON.stringify({mode,progress,receipt,errors,network},null,2))
  console.log('PASS normal voxel suite',JSON.stringify({mode,progress,errors,network}))
 }catch(error){
  console.error('FAIL native suite',mode,progress,errors,network,String(error))
  writeFileSync(join(out,mode+'-failure.json'),JSON.stringify({mode,progress,errors,network,error:String(error)},null,2))
  throw error
 }finally{await browser.close()}
}
