// Native ordinary saved campaign. No direct tick/cast or actor/pose/terrain
// assignment; only trusted menu/keyboard/mouse and deterministic native rAF.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fresh,key} from '../games/divina-comedia/src/memoria.js'
import {regions} from '../games/divina-comedia/src/mundo.js'
const out=resolve(process.env.SNAP_DIR??'dist/cast-anytime-proof');mkdirSync(out,{recursive:true})
const input=resolve(process.env.NATIVE_HTML??'dist/test-index.html'),W=+(process.env.WIDTH??480),H=+(process.env.HEIGHT??300)
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const groups=[
 {label:'esferas-tap',chapter:6,spells:[['gust',8,false]]},
 {label:'esferas-hold',chapter:6,spells:[['gust',8,true]]},
 {label:'selva-environment',chapter:0,spells:[['gust',8,false]],saved:{ranks:{gust:1}}},
 {label:'summit-1',chapter:7,spells:[['fire',2,false],['ice',3,false],['pull',4,false],['heal',5,false]]},
 {label:'summit-2',chapter:7,spells:[['ward',6,false],['bolt',7,false],['drain',9,false]]}
]
async function run({label,chapter,spells,saved}){
 const p=await newNativeAudioPage(browser,{viewport:{width:W,height:H},offline:true,deviceScaleFactor:1});p.setDefaultTimeout(120000)
 const data={...fresh('Cast-anytime '+chapter,false),chapter,origin:'fire',seeds:Object.fromEntries(Array.from({length:8},(_,i)=>[i,234890])),difficulty:.57,...(saved?{gifts:saved}:{})},errors=[],network=[],receipts=[]
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.addInitScript(({data,k})=>{
  localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]))
  localStorage.setItem('comedia.settings',JSON.stringify({quality:0,vol:0,music:0,voices:false,third:false,postprocessing:true,depthOfField:false,motionBlur:false,sensitivity:1}))
  Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
  window.trusted=0;for(const kind of ['keydown','keyup','pointerdown','pointerup','pointermove'])document.addEventListener(kind,e=>{if(e.isTrusted)window.trusted++},true)
  const native=requestAnimationFrame.bind(window),cancel=cancelAnimationFrame.bind(window),pending=new Map(),nativeIds=new Map();let seq=0,clock=performance.now(),lastReal=-1,locked=false
  window.requestAnimationFrame=cb=>{const id=++seq;if(locked){pending.set(id,cb);return id}nativeIds.set(id,native(real=>{nativeIds.delete(id);if(locked){pending.set(id,cb);return}if(lastReal!==real){lastReal=real;clock+=1000/60}cb(clock);if(window.lab?.game?.mode==='play'&&!lab.film&&document.querySelector('#loading')?.hidden&&document.querySelector('#hud')&&!document.querySelector('#hud').hidden)locked=true}));return id}
  window.cancelAnimationFrame=id=>{pending.delete(id);const n=nativeIds.get(id);if(n!==undefined){cancel(n);nativeIds.delete(id)}}
  window.castReady=()=>locked&&pending.size>0
  window.castDebug=()=>({locked,pending:pending.size,nativeIds:nativeIds.size,seq,clock,lastReal})
  window.castStep=()=>{if(!locked||!pending.size)throw Error('Fixed native frame unavailable');const q=[...pending.values()];pending.clear();clock+=1000/60;for(const cb of q)cb(clock)}
 },{data,k:key(data.name,data.free)})
 try{
  await p.goto(pathToFileURL(input).href);await p.getByRole('button',{name:'Campanha',exact:true}).click()
  await p.getByRole('button',{name:'Continuar · '+regions[chapter].name,exact:true}).click()
  await p.waitForFunction(()=>document.querySelector('#loading')?.hidden&&lab.game,null,{polling:100})
  if(await p.evaluate(()=>!!lab.film)){try{await p.locator('#skip').click({timeout:5000})}catch(e){if(await p.evaluate(()=>!!lab.film))throw e}}
  await p.waitForFunction(()=>window.castReady(),null,{polling:100});await p.waitForTimeout(1000)
  const sample=()=>p.evaluate(()=>{
   const g=lab.game,o=g.p,id=o.equipped,s=g.book.current(id)
   return {chapter:g.i,free:g.data.free,mode:g.mode,tick:Math.round(g.time*60),pose:[o.x,o.z,o.yaw,o.pitch],alive:g.alive.length,health:o.hp,maxHP:o.max,mana:o.mana,spells:g.data.spells,kills:g.data.kills,equipped:id,rank:g.book.rank(id),cost:s?.cost,cooldown:g.book.remaining(id,g.time),cooldownBase:s?.cooldown,progress:g.book.progress(id),variant:o.castVariant,castAbility:o.castAbility,charge:o.charge,switchTime:o.switchTime,links:g.links.map(l=>({kind:l.kind,targetId:l.targetId})),vegetation:g.vegetationResponse?.stats.lastArea??null,gl:lab.view.gl.getContext().getError(),trusted:window.trusted}
  })
  const step=async(n=1,shot=null)=>{
   const png=await p.evaluate(({n,shot})=>{for(let i=0;i<n;i++)window.castStep();return shot?document.querySelector('#world').toDataURL('image/png'):null},{n,shot})
   if(png){const b=Buffer.from(png.split(',')[1],'base64');assert(b.length>2048);writeFileSync(join(out,label+'-'+shot+'.png'),b)}
   return sample()
  }
  await p.mouse.move(W/2,H/2)
  for(const [id,digit,heavy] of spells){
   await p.keyboard.press('Digit'+digit);let a=await step(18)
   assert.equal(a.equipped,id);assert.equal(a.rank,1);assert.equal(a.chapter,chapter);assert(!a.free&&a.mode==='play');assert.equal(a.alive,0);assert.equal(a.cooldown,0)
   const cost=heavy?Math.ceil(1.6*a.cost):a.cost;assert(a.mana>=cost)
   if(heavy){await p.mouse.down({button:'right'});try{const early=await step(45,'charge');assert.equal(early.spells,a.spells);for(let j=0;j<18&&early.spells===a.spells;j++){const s=await step();if(s.spells>a.spells)break}}finally{await p.mouse.up({button:'right'})}}
   else{await p.mouse.down();await p.mouse.up()}
   const b=await step(1,id+'-release');assert.equal(b.spells,a.spells+1);assert.equal(b.castAbility,id);assert.equal(b.variant,heavy?'hold':'tap')
   assert.equal(b.alive,0);assert.equal(b.kills,a.kills);assert.equal(b.links.length,0);assert.equal(b.health,a.health);assert.deepEqual(b.progress,a.progress)
   // Regen may occur during the legitimate charge and one rendering step.
   assert(b.mana<a.mana&&b.mana>=a.mana-cost-.1);assert(b.cooldown>0)
   assert.equal(b.gl,0);assert.deepEqual(errors,[]);assert.deepEqual(network,[])
   if(chapter===0){assert(b.vegetation?.status==='committed'&&b.vegetation.appliedJ>0);assert.equal(b.vegetation.energyJ,240)}
   else assert.equal(b.vegetation,null)
   receipts.push({id,heavy,before:a,after:b,cost})
   writeFileSync(join(out,label+'.json'),JSON.stringify({chapter,label,receipts,errors,network},null,2))
   console.log('NATIVE CAST',JSON.stringify({label,id,heavy,paid:b.spells,cost,remaining:b.cooldown,alive:b.alive,links:b.links.length,plants:b.vegetation?.selected?.length??0,appliedJ:b.vegetation?.appliedJ??0,gl:b.gl,trusted:b.trusted}))
  }
 }catch(e){const debug=await p.evaluate(()=>({raf:window.castDebug(),mode:window.lab?.game?.mode,film:!!window.lab?.film,tick:window.lab?.game?.time})).catch(()=>null);writeFileSync(join(out,label+'-failure.json'),JSON.stringify({debug,message:e.message,errors,network,receipts},null,2));throw e}
 finally{await p.close()}
 return {label,receipts}
}
try{const results=[];for(const group of groups.filter(g=>!process.env.CAST_GROUP||g.label===process.env.CAST_GROUP))results.push(await run(group));writeFileSync(join(out,'summary.json'),JSON.stringify(results,null,2))}
finally{await browser.close()}
