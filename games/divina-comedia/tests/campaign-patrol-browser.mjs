// Ordinary campaign Continue, no feature query or synthetic gameplay input.
// Lab is read-only observation in the test HTML; production separately
// traverses the same route from the genuine campaign slot.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {fresh,key} from '../src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
const out=resolve(process.env.SNAP_DIR||'dist/campaign-patrol-proof')
mkdirSync(out,{recursive:true})
const production=process.argv.includes('--production')
const data={...fresh('Patrulha real'),chapter:1,origin:'fire',difficulty:.57,seeds:{0:7811,1:7812}}
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const p=await newNativeAudioPage(browser,{viewport:{width:900,height:568},offline:true});p.setDefaultTimeout(120000)
const errors=[],network=[],frames=[]
p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
const report={production,frames,errors,network}
async function read(label){
 const frame=await p.evaluate(()=>{const g=lab.game,a=g.mobs.find(a=>a.id===100);return {time:g.time,chapter:g.i,free:g.data.free,player:{x:g.p.x,z:g.p.z,hp:g.p.hp},guard:a?{id:a.id,kind:a.kind,x:a.x,z:a.z,hp:a.hp,mode:a.senses.mode,awake:a.awake,moving:a.moving}:null,chapterStage:g.mission.stage,dead:g.level.dead.slice()}})
 frames.push({label,...frame});console.log(label,JSON.stringify(frame));await p.screenshot({path:join(out,label+'.png')});return frame
}
try{
 await p.addInitScript(({data,k})=>{
  if(!localStorage.getItem(k)){localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]));localStorage.setItem('comedia.settings',JSON.stringify({quality:0}))}
  document.addEventListener('DOMContentLoaded',()=>{document.querySelector('#world').requestPointerLock=undefined})
 },{data,k:key(data.name,false)})
 await p.goto(pathToFileURL(resolve(production?'dist/index.html':'dist/test-index.html')).href)
 assert.equal(new URL(p.url()).search,'')
 assert.equal(await p.evaluate(()=>typeof window.lab),production?'undefined':'object')
 await p.getByRole('button',{name:'Campanha',exact:true}).click()
 await p.getByRole('button',{name:'Continuar · Aqueronte',exact:true}).click()
 await p.waitForFunction(()=>document.querySelector('#loading').hidden)
 await p.keyboard.press('Space')
 await p.waitForFunction(()=>!document.querySelector('#hud').hidden)
 if(!production){
  await p.waitForFunction(()=>lab.game?.mode==='play'&&lab.game.mobs.some(a=>a.id===100))
  const a=await read('01-story-guard-spawn')
  assert.equal(a.guard.kind,'guarda');assert.equal(a.guard.mode,'idle');assert.equal(a.free,false)
  await p.waitForFunction(start=>{const a=lab.game.mobs.find(a=>a.id===100);return a&&Math.hypot(a.x-start.x,a.z-start.z)>1.4},a.guard)
  const b=await read('02-patrol-walking')
  assert.equal(b.guard.mode,'idle');assert.ok(b.guard.moving>.5)
  // The only mutation is a trusted W press on the ordinary player.
  await p.keyboard.down('KeyW')
  try{await p.waitForFunction(()=>lab.game.mobs.find(a=>a.id===100)?.senses.mode==='track')}
  finally{await p.keyboard.up('KeyW')}
  const c=await read('03-real-alert')
  assert.equal(c.guard.mode,'track');assert.equal(c.guard.awake,true)
  await p.keyboard.down('ShiftLeft');await p.keyboard.down('KeyD')
  try{await p.waitForFunction(()=>lab.game.p.x>=24||lab.game.mobs.find(a=>a.id===100)?.senses.mode==='idle')}
  finally{await p.keyboard.up('KeyD');await p.keyboard.up('ShiftLeft')}
  await p.waitForFunction(()=>{const a=lab.game.mobs.find(a=>a.id===100);return a&&a.senses.mode==='idle'&&!a.awake&&a.hp>0&&a.moving>.5})
  const d=await read('04-resumed-patrol')
  assert.equal(d.guard.id,c.guard.id);assert.equal(d.guard.mode,'idle');assert.equal(d.chapterStage,'collect')
  assert.ok(d.player.x-c.player.x>10&&d.guard.hp>0&&d.dead.length===0)
 }else{
  // Production has no test globals or actor state. The actual ordinary
  // campaign and visible controls are exercised independently.
  await p.waitForTimeout(11000);await p.screenshot({path:join(out,'05-production-patrol.png')})
  await p.keyboard.down('KeyW');try{await p.waitForTimeout(900)}finally{await p.keyboard.up('KeyW')}
  await p.screenshot({path:join(out,'06-production-approach.png')})
  await p.keyboard.down('ShiftLeft');await p.keyboard.down('KeyD');try{await p.waitForTimeout(6800)}finally{await p.keyboard.up('KeyD');await p.keyboard.up('ShiftLeft')}
  await p.keyboard.press('Tab')
  await p.locator('canvas[aria-label^="Mapa topográfico"]').waitFor({state:'visible'})
  const saved=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key(data.name,false))
  assert.equal(saved.chapter,1);assert.equal(saved.free,false);assert.equal(saved.levels[1].dead.length,0)
  report.saved={chapter:saved.chapter,free:saved.free,levels:saved.levels}
  await p.screenshot({path:join(out,'07-production-map.png')})
  await p.getByRole('button',{name:'Retomar',exact:true}).click()
  await p.screenshot({path:join(out,'08-production-resume.png')})
 }
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 report.passed=true
}finally{writeFileSync(join(out,production?'production.json':'native.json'),JSON.stringify(report,null,2));await browser.close()}
