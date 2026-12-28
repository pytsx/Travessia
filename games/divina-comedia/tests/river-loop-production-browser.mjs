// Normal production entry. Only a preexisting seed/progression slot and
// pointer-lock-free accessibility fixture are supplied; all movement is
// trusted keyboard input, and position is measured from the actual Tab map.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
const out=process.env.RIVER_PROOF_DIR??'dist/river-loop-production';mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const profile={name:'Prova Rio Normal',free:true,chapter:0,difficulty:.57,kills:4,assists:1,deaths:0,blades:1,spells:3,parries:0,stars:[0],choices:{},done:false,seeds:{0:234890},levels:{0:{taken:[0,1,2],dead:Array.from({length:100},(_,i)=>i),heard:true}}}
const slot='comedia.1.livre.'+profile.name.toLowerCase()
const receipts=[]
try{
 for(const mode of ['default','legacy']){
  const page=await newNativeAudioPage(browser,{viewport:{width:860,height:520},offline:true});page.setDefaultTimeout(180000)
  const errors=[],network=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text().slice(0,300))});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await page.addInitScript(({profile,slot})=>{
   localStorage.setItem('comedia.names',JSON.stringify([profile.name]));localStorage.setItem(slot,JSON.stringify(profile));localStorage.setItem('comedia.settings',JSON.stringify({quality:0,vol:0,music:0,voices:false,third:false}))
   Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
   // Independent read-only observer: use wall frame timestamps and the same
   // documented maximum frame delta to schedule keyboard holds, never advance
   // game clock or touch its private objects.
   window.proofClock=0;let previous=null
   function clock(now){if(previous!==null)window.proofClock+=Math.max(.00001,Math.min((now-previous)/1000,.12));previous=now;requestAnimationFrame(clock)}
   requestAnimationFrame(clock)
  },{profile,slot})
  const url=new URL(pathToFileURL('dist/index.html'));if(mode==='legacy')url.search='riverLoop=0'
  await page.goto(url.href);assert.equal(await page.evaluate(()=>typeof window.lab),'undefined');assert.equal(new URL(page.url()).search,mode==='legacy'?'?riverLoop=0':'')
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.getByRole('button',{name:'Abrir atlas de '+profile.name,exact:true}).click()
  await page.getByRole('button',{name:/Selva Escura/}).first().click()
  await page.waitForFunction(()=>document.querySelector('#loading').hidden&&!document.querySelector('#hud').hidden)
  if(await page.locator('#skip').isVisible())await page.locator('#skip').click()
  const mapCanvas=page.locator('canvas[aria-label^="Mapa topográfico"]')
  const sample=async(stage)=>{
   await page.keyboard.press('Tab');await mapCanvas.waitFor({state:'visible'})
   const marker=await mapCanvas.evaluate(c=>{
    const p=c.getContext('2d').getImageData(0,0,c.width,c.height).data
    let n=0,x=0,z=0
    for(let j=0;j<c.height;j++)for(let i=0;i<c.width;i++){const k=(j*c.width+i)*4;if(p[k]===255&&p[k+1]===255&&p[k+2]===255){n++;x+=i;z+=j}}
    return {n,x:(x/n-280)/5,z:(z/n-280)/5}
   })
   assert.ok(marker.n>30&&marker.n<400,JSON.stringify(marker))
   if(stage)await page.screenshot({path:out+'/'+mode+'-'+stage+'.png'})
   const saved=await page.evaluate(slot=>JSON.parse(localStorage.getItem(slot)),slot)
   await page.getByRole('button',{name:'Retomar',exact:true}).click()
   // Avoid the input-release grace after resuming a menu.
   await page.waitForTimeout(400)
   console.log(mode,stage,marker);return {...marker,saved}
  }
  const hold=async(keys,seconds)=>{
   const start=await page.evaluate(()=>proofClock)
   for(const key of keys)await page.keyboard.down(key)
   try{await page.waitForFunction(target=>proofClock>=target,start+seconds,{timeout:150000})}
   finally{for(const key of [...keys].reverse())await page.keyboard.up(key)}
  }
  const before=await sample('00-start');assert.ok(Math.abs(before.x)<1&&before.z>40)
  await hold(['Shift','d'],10);let at=await sample('01-east-shore')
  // Drift and wall scheduling can shift the marker slightly. Finish the
  // known dry shore approach before moving diagonally into the wet gate.
  for(let n=0;at.x<50&&n<3;n++){await hold(['d'],1);at=await sample()}
  assert.ok(at.x>47&&at.x<56&&at.z>25,JSON.stringify(at))
  await hold(['Shift','d','w'],5);at=await sample('02-first-passage')
  // If this first hold stopped before mouth, continue in short increments.
  for(let n=0;at.x>0&&at.z>17&&n<4;n++){await hold(['d','w'],.7);at=await sample()}
  if(mode==='legacy'){
   assert.ok(at.x>50&&at.x<56,JSON.stringify(at))
  }else{
   assert.ok(at.x< -45&&at.x> -55.62,JSON.stringify(at))
   // Need inland re-arm and remain within channel before reverse.
   if(at.x< -54){await hold(['d'],.7);at=await sample()}
   await hold(['a'],3);at=await sample('03-reverse-passage')
   for(let n=0;at.x<0&&n<3;n++){await hold(['a'],.5);at=await sample()}
   assert.ok(at.x>45&&at.x<56,JSON.stringify(at))
  }
  for(const key of ['chapter','kills','assists','deaths','stars','choices','done','seeds'])assert.deepEqual(at.saved[key],before.saved[key],key)
  assert.deepEqual(at.saved.levels[0].dead,before.saved.levels[0].dead);assert.deepEqual(at.saved.levels[0].taken,before.saved.levels[0].taken)
  assert.ok(!at.saved.connection);assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  receipts.push({mode,before,after:at});await page.close()
 }
 writeFileSync(out+'/production-receipts.json',JSON.stringify(receipts,null,2))
 console.log('Production no-query Selva two-way passage, legacy opt-out and saved progression PASS')
}finally{await browser.close()}
