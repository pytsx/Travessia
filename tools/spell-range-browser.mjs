// Normal offline campaign; saved rank fixture only, trusted keyboard aim
// and paid tap/hold. Read-only observer of existing launch/terminal ports.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fresh,key} from '../games/divina-comedia/src/memoria.js'
import {regions} from '../games/divina-comedia/src/mundo.js'
const out=resolve(process.env.SNAP_DIR??'dist/spell-range-proof');mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
async function run(rank,heavy,expected){
 const label='rank'+rank+(heavy?'-hold':'-tap'),chapter=7,W=640,H=400
 const page=await newNativeAudioPage(browser,{viewport:{width:W,height:H},offline:true,deviceScaleFactor:1});page.setDefaultTimeout(120000)
 const data={...fresh('Alcance '+rank),chapter,origin:'fire',seeds:{7:234890},difficulty:.57,gifts:{ranks:{fire:rank}}}
 const errors=[],network=[]
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await page.addInitScript(({data,k})=>{
  localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]))
  localStorage.setItem('comedia.settings',JSON.stringify({quality:0,vol:0,music:0,voices:false,third:false,postprocessing:true,sensitivity:1}))
  Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
  window.trusted=0;for(const type of ['keydown','pointerdown','pointerup'])document.addEventListener(type,e=>{if(e.isTrusted)window.trusted++},true)
 },{data,k:key(data.name,false)})
 try{
  await page.goto(pathToFileURL(resolve('dist/test-index.html')).href)
  await page.getByRole('button',{name:'Campanha',exact:true}).click()
  await page.getByRole('button',{name:'Continuar · '+regions[chapter].name,exact:true}).click()
  await page.waitForFunction(()=>document.querySelector('#loading').hidden&&lab.game)
  if(await page.evaluate(()=>!!lab.film)){try{await page.locator('#skip').click({timeout:8000})}catch(e){if(await page.evaluate(()=>!!lab.film))throw e}}
  await page.waitForFunction(()=>lab.game.mode==='play'&&!lab.film&&!document.querySelector('#hud').hidden)
  await page.mouse.move(W/2,H/2)
  await page.keyboard.press('Digit2')
  await page.keyboard.down('ArrowUp')
  try{await page.waitForFunction(()=>lab.game.p.pitch>1)}finally{await page.keyboard.up('ArrowUp')}
  const before=await page.evaluate(()=>{
   const g=lab.game,oldShoot=g.shoot,oldEvent=g.onProjectileEvent,launches=[],terminals=[]
   g.shoot=function(...a){const result=oldShoot.apply(this,a);if(a[0]===g.p&&a[2]==='fire'){const s=g.shots.at(-1);launches.push({shot:s,point:{x:s.x,y:s.y,z:s.z},velocity:[s.vx,s.vy,s.vz],time:g.time,aimed:!!a[1]})}return result}
   g.onProjectileEvent=e=>{oldEvent?.(e);if(launches.some(l=>l.shot===e.projectile))terminals.push({type:e.type,reason:e.reason,point:e.point,target:e.target?.id??null,contactId:e.contactId,time:g.time,id:e.projectileId})}
   window.rangeProbe={launches,terminals,restore(){g.shoot=oldShoot;g.onProjectileEvent=oldEvent}}
   return {rank:g.book.rank('fire'),chapter:g.i,free:g.data.free,spells:g.data.spells,kills:g.data.kills,mana:g.p.mana,progress:g.book.progress('fire'),pitch:g.p.pitch}
  })
  assert.equal(before.rank,rank);assert(!before.free&&before.chapter===chapter&&before.pitch>1)
  await page.screenshot({path:join(out,label+'-aim.png')})
  if(heavy){await page.mouse.down({button:'right'});try{await page.waitForFunction(()=>rangeProbe.launches.length===1)}finally{await page.mouse.up({button:'right'})}}
  else await page.mouse.click(W/2,H/2)
  await page.waitForFunction(()=>rangeProbe.launches.length===1)
  await page.screenshot({path:join(out,label+'-release.png')})
  await page.waitForFunction(()=>rangeProbe.terminals.length===1)
  const after=await page.evaluate(()=>{const g=lab.game,q=rangeProbe,l=q.launches[0];return {launch:{point:l.point,velocity:l.velocity,time:l.time,aimed:l.aimed},terminals:q.terminals,spells:g.data.spells,kills:g.data.kills,progress:g.book.progress('fire'),variant:g.p.castVariant,shotAlive:g.shots.includes(l.shot),launchCount:q.launches.length,gl:lab.view.gl.getContext().getError(),trusted:window.trusted}})
  const terminal=after.terminals[0],distance=Math.hypot(terminal.point.x-after.launch.point.x,terminal.point.y-after.launch.point.y,terminal.point.z-after.launch.point.z)
  const receipt={label,before,after,distance,errors,network};writeFileSync(join(out,label+'.json'),JSON.stringify(receipt,null,2))
  assert.equal(after.spells,before.spells+1);assert.equal(after.launchCount,1);assert.equal(after.variant,heavy?'hold':'tap');assert(!after.launch.aimed)
  assert.equal(terminal.reason,'range');assert.equal(terminal.contactId,null);assert.equal(terminal.target,null);assert(!after.shotAlive)
  assert(Math.abs(distance-expected)<1e-6);assert.deepEqual(after.progress,before.progress);assert.equal(after.kills,before.kills);assert.equal(after.gl,0)
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);assert(after.trusted>0)
  await page.screenshot({path:join(out,label+'-dissipated.png')})
  console.log('NATIVE RANGE',JSON.stringify({label,distance,reason:terminal.reason,simTime:terminal.time-after.launch.time,paid:after.spells-before.spells,gl:after.gl}))
  await page.evaluate(()=>rangeProbe.restore())
 }finally{await page.close()}
}
try{for(const [rank,heavy,expected] of [[1,false,24],[3,true,38]].filter(a=>!process.env.RANGE_RANK||+process.env.RANGE_RANK===a[0]))await run(rank,heavy,expected)}finally{await browser.close()}
