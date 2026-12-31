// Native ordinary campaign, two simultaneous trusted CDP touch contacts.
// A held charge must retire on the actual "Próximo dom" touch edge.
// No direct Game mutation/cast/tick, only existing native input and rAF.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fresh,key} from '../games/divina-comedia/src/memoria.js'
import {regions} from '../games/divina-comedia/src/mundo.js'
const out=resolve(process.env.SNAP_DIR??'dist/charge-swap-proof');mkdirSync(out,{recursive:true})
const input=resolve(process.env.NATIVE_HTML??'dist/test-index.html'),W=+(process.env.WIDTH??844),H=+(process.env.HEIGHT??390)
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
async function run(){
 const label="touch-swap",chapter=7
 const p=await newNativeAudioPage(browser,{viewport:{width:W,height:H},offline:true,isMobile:true,hasTouch:true,deviceScaleFactor:1});p.setDefaultTimeout(120000)
 const data={...fresh('Gestos '+chapter,false),chapter,origin:'fire',seeds:Object.fromEntries(Array.from({length:8},(_,i)=>[i,234890])),difficulty:.57},errors=[],network=[],receipts=[]
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.addInitScript(({data,k})=>{
  localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]))
  localStorage.setItem('comedia.settings',JSON.stringify({quality:0,vol:0,music:0,voices:false,third:false,postprocessing:true,depthOfField:false,motionBlur:false,sensitivity:1}))
  window.trusted=0;window.touchEdges=[]
  for(const kind of ['keydown','keyup','pointerdown','pointerup','pointercancel'])document.addEventListener(kind,e=>{
   if(e.isTrusted)window.trusted++
   if(e.pointerType==='touch')window.touchEdges.push({type:kind,id:e.pointerId,trusted:e.isTrusted,target:e.target.closest?.('[data-pad]')?.dataset.pad??'',time:window.lab?.game?.time})
  },true)
  const native=requestAnimationFrame.bind(window),cancel=cancelAnimationFrame.bind(window),pending=new Map(),nativeIds=new Map();let seq=0,clock=performance.now(),lastReal=-1,locked=false
  window.requestAnimationFrame=cb=>{const id=++seq;if(locked){pending.set(id,cb);return id}nativeIds.set(id,native(real=>{nativeIds.delete(id);if(locked){pending.set(id,cb);return}if(lastReal!==real){lastReal=real;clock+=1000/60}cb(clock);if(window.lab?.game?.mode==='play'&&!lab.film&&document.querySelector('#loading')?.hidden&&document.querySelector('#hud')&&!document.querySelector('#hud').hidden)locked=true}));return id}
  window.cancelAnimationFrame=id=>{pending.delete(id);const n=nativeIds.get(id);if(n!==undefined){cancel(n);nativeIds.delete(id)}}
  window.castReady=()=>locked&&pending.size>0
  window.castDebug=()=>({locked,pending:pending.size,nativeIds:nativeIds.size,seq,clock,lastReal})
  window.castStep=()=>{if(!locked||!pending.size)throw Error('Fixed native frame unavailable');const q=[...pending.values()];pending.clear();clock+=1000/60;for(const cb of q)cb(clock)}
 },{data,k:key(data.name,data.free)})
 try{
  await p.goto(pathToFileURL(input).href);await p.getByRole('button',{name:'Campanha',exact:true}).tap()
  await p.getByRole('button',{name:'Continuar · '+regions[chapter].name,exact:true}).tap()
  await p.waitForFunction(()=>document.querySelector('#loading')?.hidden&&lab.game,null,{polling:100})
  if(await p.evaluate(()=>!!lab.film)){try{await p.locator('#skip').tap({timeout:5000})}catch(e){if(await p.evaluate(()=>!!lab.film))throw e}}
  await p.waitForFunction(()=>window.castReady(),null,{polling:100});await p.waitForTimeout(1000)
  const sample=()=>p.evaluate(()=>{
   const g=lab.game,o=g.p,id=o.equipped,s=g.book.current(id)
   return {chapter:g.i,free:g.data.free,mode:g.mode,tick:Math.round(g.time*60),pose:[o.x,o.z,o.yaw,o.pitch],alive:g.alive.length,health:o.hp,maxHP:o.max,mana:o.mana,spells:g.data.spells,kills:g.data.kills,equipped:id,rank:g.book.rank(id),cost:s?.cost,cooldown:g.book.remaining(id,g.time),cooldownBase:s?.cooldown,progress:g.book.progress(id),variant:o.castVariant,castAbility:o.castAbility,charge:o.charge,switchTime:o.switchTime,links:g.links.map(l=>({kind:l.kind,targetId:l.targetId})),vegetation:g.vegetationResponse?.stats.lastArea??null,gl:lab.view.gl.getContext().getError(),trusted:window.trusted,touchEdges:[...window.touchEdges]}
  })
  const step=async(n=1,shot=null)=>{
   const png=await p.evaluate(({n,shot})=>{for(let i=0;i<n;i++)window.castStep();return shot?document.querySelector('#world').toDataURL('image/png'):null},{n,shot})
   if(png){const b=Buffer.from(png.split(',')[1],'base64');assert(b.length>2048);writeFileSync(join(out,label+'-'+shot+'.png'),b)}
   return sample()
  }

  await p.locator('.travessia-touch').waitFor({state:'visible'})
  const cdp=await p.context().newCDPSession(p)
  const point=async(i,id)=>{
   const b=await p.locator('.travessia-touch button[data-pad="'+i+'"]').boundingBox()
   assert(b,'missing actual button '+i)
   return {id,x:b.x+b.width/2,y:b.y+b.height/2,radiusX:4,radiusY:4,force:1}
  }
  const chargePoint=await point(4,1),nextPoint=await point(15,2)
  const send=(type,points=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points})
  const chooseFire=async()=>{await p.keyboard.press('Digit2');const s=await step(18);assert.equal(s.equipped,'fire');assert.equal(s.charge,0);assert.equal(s.alive,0);assert(!s.free&&s.chapter===7&&s.mode==='play');assert.equal(s.rank,1);assert(s.mana>=Math.ceil(s.cost*1.6));return s}
  const chargeDown=async()=>{await send('touchStart',[chargePoint]);return step(20)}
  const swap=async()=>{
   // Add a second real touch contact without lifting the first. Confirm
   // the native pointer lifecycle, not an injected gamepad or runtime value.
   await send('touchStart',[chargePoint,nextPoint])
   const s=await step(1)
   assert.equal(s.equipped,'ice')
   const charge=s.touchEdges.findLast(e=>e.type==='pointerdown'&&e.target==='4')
   const next=s.touchEdges.findLast(e=>e.type==='pointerdown'&&e.target==='15')
   assert(charge?.trusted&&next?.trusted&&charge.id!==next.id)
   assert(!s.touchEdges.some(e=>e.id===charge.id&&['pointerup','pointercancel'].includes(e.type)&&e.time>=charge.time))
   return {s,charge}
  }
  const waitRetired=async(before,charge,shot)=>{
   // Longer than a whole native charge and the previous heavy Brasa wait.
   const s=await step(100,shot)
   assert.equal(s.equipped,'ice');assert.equal(s.spells,before.spells);assert.equal(s.charge,0);assert.equal(s.cooldown,0)
   assert(s.mana>=before.mana-1e-8,'only regeneration (no new paid cost)')
   assert.equal(s.kills,before.kills);assert.equal(s.health,before.health);assert.equal(s.links.length,0)
   assert.deepEqual(s.progress,before.progress)
   assert(!s.touchEdges.some(e=>e.id===charge.id&&['pointerup','pointercancel'].includes(e.type)&&e.time>=charge.time),'charge contact stayed down')
   assert.equal(s.gl,0);assert.deepEqual(errors,[]);assert.deepEqual(network,[])
   return s
  }
  // Case 1: abandon an in-progress charge by choosing the next gift.
  let fire=await chooseFire(),partial=await chargeDown()
  assert(partial.charge>.15&&partial.charge<.8);assert.equal(partial.spells,fire.spells);assert.equal(partial.mana,fire.mana)
  let {s:swapped,charge}=await swap()
  let cancelled=await waitRetired(swapped,charge,'partial-retired')
  assert.equal(cancelled.spells,fire.spells)
  receipts.push({case:'partial',fire,partial,swapped,cancelled})
  await send('touchEnd');await step(2)
  // Case 2: one paid heavy Brasa; leave its physical contact held and
  // choose Geada, which must not cast even after the old cooldown.
  fire=await chooseFire();partial=await chargeDown()
  assert(partial.charge>.15&&partial.charge<.8)
  let paid=partial;for(let i=0;i<40&&paid.spells===fire.spells;i++)paid=await step(1)
  assert.equal(paid.spells,fire.spells+1);assert.equal(paid.castAbility,'fire');assert.equal(paid.variant,'hold')
  assert(paid.mana<fire.mana&&paid.cooldown>0)
  ;({s:swapped,charge}=await swap())
  const spent=await waitRetired(swapped,charge,'spent-retired')
  assert.equal(spent.spells,paid.spells)
  receipts.push({case:'spent',fire,partial,paid,swapped,retired:spent})
  await send('touchEnd');await step(2)
  // Case 3: only a new real physical down edge can pay for Geada.
  const ready=await sample();assert.equal(ready.equipped,'ice');assert.equal(ready.cooldown,0)
  assert(ready.mana>=Math.ceil(ready.cost*1.6))
  await send('touchStart',[chargePoint])
  let charging=await step(20);assert(charging.charge>.15&&charging.charge<.8);assert.equal(charging.spells,ready.spells)
  let before=charging,accepted=charging
  for(let i=0;i<40&&accepted.spells===ready.spells;i++){before=accepted;accepted=await step(1)}
  assert.equal(accepted.spells,ready.spells+1);assert.equal(accepted.castAbility,'ice');assert.equal(accepted.variant,'hold')
  assert(accepted.cooldown>0&&accepted.mana<before.mana)
  // One true fixed-step payment and at most one fixed-step regeneration.
  const expected=Math.ceil(ready.cost*1.6);assert(Math.abs(before.mana-accepted.mana-(expected-6.7/60))<1e-6)
  const continued=await step(65,'new-press');assert.equal(continued.spells,accepted.spells);assert.equal(continued.charge,0)
  await send('touchEnd');await step(2)
  assert.equal(continued.kills,ready.kills);assert.equal(continued.health,ready.health);assert.deepEqual(continued.progress,ready.progress)
  assert.equal(continued.gl,0);assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  receipts.push({case:'new-press',ready,charging,before,accepted,continued,expected})
  writeFileSync(join(out,'receipt.json'),JSON.stringify({chapter,label,receipts,errors,network},null,2))
  console.log('NATIVE CHARGE SWAP',JSON.stringify({partial:cancelled.spells,paid:paid.spells,spent:spent.spells,newPress:accepted.spells,expectedCost:expected,chargedManaDelta:before.mana-accepted.mana,trusted:continued.trusted,gl:continued.gl}))
 }catch(e){const debug=await p.evaluate(()=>({raf:window.castDebug(),mode:window.lab?.game?.mode,film:!!window.lab?.film,tick:window.lab?.game?.time,touchEdges:window.touchEdges})).catch(()=>null);writeFileSync(join(out,label+'-failure.json'),JSON.stringify({debug,message:e.message,errors,network,receipts},null,2));throw e}
 finally{await p.close()}
}
try{await run()}finally{await browser.close()}
