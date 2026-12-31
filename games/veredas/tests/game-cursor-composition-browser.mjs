// Actual composition test Veredas; the existing read-only pickup/native probes
// verify contact timing. No test hook writes or forged selections.
// Optional recordVideo captures the same real DOM pointer and game actions.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
import {pressControl,walkPosition} from './input.mjs'
const out=resolve(process.env.CURSOR_PROOF_DIR??'dist/veredas-cursor-pickup-composition-proof')
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output'],timeout:180000})
const p=await browser.newPage({viewport:{width:1280,height:720},offline:true,hasTouch:true,...(process.env.CURSOR_RECORD==='1'?{recordVideo:{dir:out,size:{width:1280,height:720}}}:{})})
p.setDefaultTimeout(120000)
const errors=[],requests=[],receipt={};let stage='setup'
p.on('pageerror',e=>errors.push(e.message));p.on('crash',()=>errors.push('page crash'));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
const state=()=>{const n=document.querySelector('.travessia-game-cursor');if(!n)return null
 const r=n.getBoundingClientRect(),s=getComputedStyle(n),svg=n.querySelector('svg'),spot=parseFloat(s.getPropertyValue('--tc-spot'))
 return {hidden:n.hidden,state:n.dataset.state,pressed:n.dataset.pressed,reduced:n.dataset.reduced,x:r.left+spot,y:r.top+spot,
  hotspot:spot,pointerEvents:s.pointerEvents,aria:n.getAttribute('aria-hidden'),count:document.querySelectorAll('.travessia-game-cursor').length,
  origin:getComputedStyle(svg).transformOrigin,svgTransform:getComputedStyle(svg).transform,
  animations:n.querySelector('.tc-pulse').getAnimations().length,burstAnimations:n.querySelector('.tc-burst').getAnimations().length,particles:n.querySelectorAll('.tc-burst i').length,feedback:n.dataset.feedback,active:document.body.hasAttribute('data-travessia-cursor-active')}}
const read=()=>p.evaluate(state)
const shot=name=>p.screenshot({path:join(out,name+'.png')})
async function hover(selector,expected){
 const box=await p.locator(selector).boundingBox();assert.ok(box);const x=box.x+box.width/2,y=box.y+box.height/2
 await p.mouse.move(x,y)
 await p.waitForFunction(s=>{const n=document.querySelector('.travessia-game-cursor');return n&&!n.hidden&&(!s||n.dataset.state===s)},expected??null,{polling:100})
 const row=await read();assert.ok(Math.abs(row.x-x)<.6&&Math.abs(row.y-y)<.6);assert.equal(row.pointerEvents,'none');assert.equal(row.aria,'true');assert.equal(row.count,1)
 return {row,x,y}
}
async function recordRelease(){
 await p.evaluate(()=>{
  window.__cursorReleaseReceipt=null
  document.addEventListener('pointerup',e=>{
   const n=document.querySelector('.travessia-game-cursor')
   const ring=n.querySelector('.tc-pulse'),burst=n.querySelector('.tc-burst'),r=ring.getAnimations(),b=burst.getAnimations()
   window.__cursorReleaseReceipt={trusted:e.isTrusted,button:e.button,type:e.pointerType,pressed:n.dataset.pressed,feedback:n.dataset.feedback,animations:r.length,burstAnimations:b.length,particles:burst.children.length,color:burst.style.color,duration:b[0]?.effect.getTiming().duration??null,frames:b[0]?.effect.getKeyframes()??[]}
  },{capture:true,once:true,passive:true})
 })
}
async function recordOutcome(type){
 await p.evaluate(event=>{
  window.__cursorOutcome=null
  document.addEventListener(event,e=>{
   const n=document.querySelector('.travessia-game-cursor'),ring=n.querySelector('.tc-pulse'),burst=n.querySelector('.tc-burst'),r=ring.getAnimations(),b=burst.getAnimations()
   const s=veredas.state();window.__cursorOutcome={trusted:e.isTrusted,event:e.type,feedback:n.dataset.feedback,animations:r.length,burstAnimations:b.length,color:burst.style.color,duration:b[0]?.effect.getTiming().duration??null,frames:b[0]?.effect.getKeyframes()??[],game:{tick:s.tick,bag:s.bag,removed:s.removed,matter:s.matter,pickup:veredas.pickupRecord(),active:veredas.pickupActive()}}
  },{once:true,passive:true})
 },type)
}
const gameState=()=>p.evaluate(()=>veredas.state())
const pickupRecord=()=>p.evaluate(()=>veredas.pickupRecord())
async function observeFeedback(){
 await p.evaluate(()=>{
  window.__cursorFeedbackObserver?.disconnect();window.__cursorFeedbackLog=[]
  const n=document.querySelector('.travessia-game-cursor')
  window.__cursorFeedbackObserver=new MutationObserver(rows=>{for(const r of rows)window.__cursorFeedbackLog.push({from:r.oldValue,to:n.dataset.feedback,tick:veredas.state().tick})})
  window.__cursorFeedbackObserver.observe(n,{attributes:true,attributeFilter:['data-feedback'],attributeOldValue:true})
 })
}
async function finishFeedback(){
 return p.evaluate(()=>{window.__cursorFeedbackObserver.disconnect();return window.__cursorFeedbackLog})
}
async function pickupClick(id){
 const before=await gameState();assert.ok(!before.removed.includes(id))
 await observeFeedback();await recordRelease();await recordOutcome('click')
 await pressControl(p,'#pins [data-id="'+id+'"]',60000)
 const release=await p.evaluate(()=>window.__cursorReleaseReceipt),dispatch=await p.evaluate(()=>window.__cursorOutcome)
 assert.ok(release.trusted&&dispatch.trusted)
 assert.equal(release.feedback,'admissible');assert.equal(dispatch.feedback,'admissible','starting a movement is not a completed collection')
 assert.equal(dispatch.game.active,true)
 assert.equal(dispatch.game.pickup.id,id);assert.equal(dispatch.game.pickup.contact,null);assert.equal(dispatch.game.pickup.committed,false)
 assert.deepEqual(dispatch.game.bag,before.bag);assert.deepEqual(dispatch.game.removed,before.removed);assert.deepEqual(dispatch.game.matter,before.matter)
 return {before,release,dispatch}
}
async function completePickup(id,material){
 const proof=await pickupClick(id)
 await p.waitForFunction(id=>{const r=veredas.pickupRecord();return r?.id===id&&r.finishTick!=null},id,{polling:100})
 const record=await pickupRecord(),after=await gameState(),saved=await savedWorld(),feedback=await finishFeedback()
 assert.equal(record.finishReason,'complete');assert.ok(record.committed&&record.contact?.event.contactPoint);assert.equal(record.contact.event.id,id)
 assert.equal(record.finishTick-record.contact.tick,24);assert(record.finishTick-record.startTick<=60)
 assert.ok(record.contact.tick>=record.startTick+Math.ceil(60*.12)&&record.contact.tick<=record.startTick+Math.ceil(60*.8))
 assert.deepEqual(after.removed,[...proof.before.removed,id].sort())
 assert.deepEqual(after.bag,{...proof.before.bag,[material]:(proof.before.bag[material]??0)+3})
 assert.deepEqual(after.matter,proof.before.matter)
 assert.deepEqual(saved.bag,after.bag);assert.deepEqual(saved.removed,after.removed)
 assert.ok(feedback.every(r=>r.to!=='accepted'&&r.to!=='denied'),'async contact cannot emit a delayed pointer result')
 return {...proof,record,after:{bag:after.bag,removed:after.removed},feedback}
}
const savedWorld=()=>p.evaluate(()=>{const k=Object.keys(localStorage).find(k=>k.startsWith('travessia:veredas:'));return k?JSON.parse(localStorage.getItem(k)):null})
async function pressInventory(label,expectPulse){
 const {row,x,y}=await hover('#inventory','action');receipt[label+'-hover']=row
 await p.mouse.down();await p.waitForFunction(()=>document.querySelector('.travessia-game-cursor').dataset.pressed==='true',{},{polling:100})
 const pressed=await read();receipt[label+'-pressed']=pressed
 assert.ok(Math.abs(pressed.x-x)<.6&&Math.abs(pressed.y-y)<.6,'press cannot move hotspot')
 assert.equal(pressed.origin,row.origin)
 await shot(label+'-pressed')
 await recordRelease();await recordOutcome('click');await p.mouse.up()
 const released=await p.evaluate(()=>window.__cursorReleaseReceipt)
 receipt[label+'-released']=released
 assert.equal(released.trusted,true);assert.equal(released.type,'mouse');assert.equal(released.button,0);assert.equal(released.pressed,'false');assert.equal(released.animations,expectPulse?1:0);assert.equal(released.burstAnimations,expectPulse?1:0);assert.equal(released.particles,4);if(expectPulse){assert.equal(released.feedback,'admissible');const after=await p.evaluate(()=>window.__cursorOutcome);assert.equal(after.feedback,'admissible','menu is not a transaction result')}
}
try{
 stage='boot';await p.goto(pathToFileURL(resolve(process.env.VEREDAS_HTML??'dist/test-veredas.html')).href)
 await p.waitForSelector('#loading',{state:'hidden'})
 assert.equal(await p.locator('.travessia-game-cursor').count(),1)
 await p.waitForFunction(()=>typeof window.veredas?.pickupRecord==='function'&&veredas.state().player.grounded)
 stage='rest';const rest=await hover('.brand','default');receipt.rest=rest.row;await shot('01-rest')
 await recordRelease();await p.mouse.down();await p.mouse.up();receipt.neutral=await p.evaluate(()=>window.__cursorReleaseReceipt)
 assert.equal(receipt.neutral.feedback,'neutral');assert.equal(receipt.neutral.animations,1);assert.equal(receipt.neutral.burstAnimations,0)
 stage='world';await p.mouse.move(640,350);await p.waitForFunction(()=>{const n=document.querySelector('.travessia-game-cursor');return n&&!n.hidden&&document.elementFromPoint(640,350)?.id==='world'})
 receipt.world=await read();await shot('02-world')
 stage='hover';receipt.action=(await hover('#inventory','action')).row;await shot('03-hover-action')
 assert.ok(await p.locator('#place').isDisabled());receipt.invalid=(await hover('#place','invalid')).row;await shot('04-hover-invalid')
 stage='click';await pressInventory('05-click',true);await p.waitForSelector('#pack:visible');await shot('06-inventory-open')
 await p.keyboard.press('Escape');await p.waitForSelector('#pack',{state:'hidden'});await p.waitForSelector('#packBackdrop',{state:'hidden'})
 stage='native-editable';await p.click('#mapBtn');await p.waitForSelector('#map:visible')
 const input=await p.locator('#newSeed').boundingBox();await p.mouse.move(input.x+input.width/2,input.y+input.height/2)
 await p.waitForFunction(()=>document.querySelector('.travessia-game-cursor').hidden)
 receipt.editable={cursor:await p.locator('#newSeed').evaluate(n=>getComputedStyle(n).cursor),overlay:await read()}
 assert.equal(receipt.editable.cursor,'text');assert.equal(receipt.editable.overlay.active,false)
 await p.click('#mapBtn');await p.waitForSelector('#map',{state:'hidden'})
 stage='earned-pickup-first';receipt.pickupTwig=await completePickup('0:0:0','twig');await shot('06b-resource-contact-complete')
 stage='earned-pickup-second';receipt.pickupStone=await completePickup('0:0:1','stone')
 // A synchronous craft is a real transaction with resources earned above.
 stage='accepted-craft';await p.click('#inventory');await p.waitForSelector('#pack:visible')
 const beforeCraft=await gameState();assert.deepEqual(beforeCraft.bag,{twig:3,stone:3})
 await p.locator('#craft-axe').scrollIntoViewIfNeeded()
 await recordRelease();await recordOutcome('click');await pressControl(p,'#craft-axe',60000)
 receipt.craftAffordance=await p.evaluate(()=>window.__cursorReleaseReceipt);receipt.craftResult=await p.evaluate(()=>window.__cursorOutcome)
 assert.equal(receipt.craftAffordance.feedback,'admissible')
 assert.equal(receipt.craftResult.feedback,'accepted');assert.equal(receipt.craftResult.animations,1);assert.equal(receipt.craftResult.burstAnimations,1)
 assert.notEqual(receipt.craftResult.color,receipt['05-click-released'].color)
 const afterCraft=await gameState(),craftedSave=await savedWorld()
 assert.deepEqual(afterCraft.bag,{twig:2,stone:2,axe:1})
 assert.deepEqual(afterCraft.removed,beforeCraft.removed);assert.deepEqual(afterCraft.matter,beforeCraft.matter)
 assert.deepEqual(craftedSave.bag,afterCraft.bag)
 receipt.craft={before:beforeCraft.bag,after:afterCraft.bag};await shot('06c-accepted-craft')
 await p.keyboard.press('Escape');await p.waitForSelector('#pack',{state:'hidden'})
 await p.click('#hand')
 stage='cancel-pickup';await walkPosition(p,3,3)
 const cancel=await pickupClick('0:0:5')
 await p.keyboard.down('KeyW')
 try{await p.waitForFunction(()=>!veredas.pickupActive())}finally{await p.keyboard.up('KeyW')}
 const cancelled=await pickupRecord(),afterCancel=await gameState(),cancelFeedback=await finishFeedback()
 assert.equal(cancelled.id,'0:0:5');assert.equal(cancelled.finishReason,'cancelled');assert.equal(cancelled.committed,false);assert.equal(cancelled.contact,null)
 assert.deepEqual(afterCancel.bag,cancel.before.bag);assert.deepEqual(afterCancel.removed,cancel.before.removed);assert.deepEqual(afterCancel.matter,cancel.before.matter)
 assert.ok(cancelFeedback.every(r=>r.to!=='accepted'),'cancelled pickup cannot report success')
 receipt.cancel={...cancel,record:cancelled,after:{bag:afterCancel.bag,removed:afterCancel.removed},feedback:cancelFeedback}
 await shot('06d-cancelled-no-transfer')
 stage='orbit';await p.mouse.move(640,350)
 await p.evaluate(()=>document.addEventListener('pointerdown',e=>{window.__cursorOrbitPointer=e.pointerId},{capture:true,once:true,passive:true}))
 await p.mouse.down({button:'right'});await p.mouse.move(670,350);await p.waitForFunction(()=>document.querySelector('.travessia-game-cursor').dataset.state==='drag')
 receipt.drag=await read();assert.equal(receipt.drag.pressed,'true')
 assert.equal(await p.evaluate(()=>document.querySelector('#world').hasPointerCapture(window.__cursorOrbitPointer)),true)
 await shot('07-real-orbit-drag');await p.mouse.up({button:'right'})
 await p.waitForFunction(()=>document.querySelector('.travessia-game-cursor').dataset.pressed==='false'&&document.querySelector('.travessia-game-cursor').dataset.state!=='drag')
 stage='construction';await p.click('#architect');await p.waitForSelector('#workshop:visible')
 // The catalogue now opens on Casa. Pick a single floor module and the
 // actual top view to find an otherwise valid site with no earned boards.
 await pressControl(p,'#parts [data-part="floor"]',60000)
 await pressControl(p,'#overhead',60000)
 await p.waitForFunction(()=>document.querySelector('#overhead').getAttribute('aria-pressed')==='true'&&document.querySelector('#parts [data-part="floor"]').getAttribute('aria-pressed')==='true')
 const viewTick=await p.evaluate(()=>veredas.state().tick)
 await p.waitForFunction(t=>veredas.state().tick>t+2,viewTick,{polling:100})
 let site=null;const probes=[]
 for(const [dx,dz] of [[-1.5,0],[0,-1.5],[-1.5,-1.5],[1.5,0],[0,1.5],[-1.5,1.5],[-3,0],[0,-3],[-3,-1.5],[1.5,-1.5],[1.5,1.5],[0,3],[-3,1.5],[0,-4.5],[3,0],[-4.5,0]]){
  const q=await p.evaluate(([dx,dz])=>{
   const player=veredas.state().player,wx=Math.round(player.x/1.5)*1.5+dx,wz=Math.round(player.z/1.5)*1.5+dz
   const at=veredas.screen(wx,wz),x=Math.round(at.x),y=Math.round(at.y)
   return {wx,wz,x,y,target:document.elementFromPoint(x,y)?.id??null}
  },[dx,dz])
  if(q.target!=='world'){probes.push(q);continue}
  const tick=await p.evaluate(()=>veredas.state().tick)
  await p.mouse.move(q.x-1,q.y-1);await p.mouse.move(q.x,q.y,{steps:2})
  const valid=await p.waitForFunction(({x,y,tick})=>{
   const n=document.querySelector('.travessia-game-cursor'),estimate=document.querySelector('#estimate')
   return veredas.state().tick>tick+2&&document.elementFromPoint(x,y)?.id==='world'&&
    n&&!n.hidden&&n.dataset.state==='invalid'&&estimate.classList.contains('invalid')&&estimate.textContent==='Fabrique mais tábuas'
  },{...q,tick},{polling:100,timeout:4500}).then(()=>true,e=>{if(e.name!=='TimeoutError')throw e;return false})
  probes.push({...q,valid,estimate:await p.locator('#estimate').textContent(),cursor:(await read()).state})
  if(valid){site=q;break}
 }
 receipt.constructionProbes=probes
 assert.ok(site,'No otherwise-valid floor site denied for missing boards: '+JSON.stringify(probes))
 assert.equal(await p.evaluate(({x,y})=>document.elementFromPoint(x,y)?.id,site),'world')
 receipt.build={cursor:await read(),estimate:await p.locator('#estimate').textContent(),invalid:await p.locator('#estimate').evaluate(n=>n.classList.contains('invalid'))}
 assert.equal(receipt.build.cursor.state,receipt.build.invalid?'invalid':'build')
 await shot('08-construction-context')
 stage='invalid-attempt';assert.equal(receipt.build.cursor.state,'invalid','fresh Veredas world has no construction materials')
 const oldBoards=await p.locator('#boards').textContent()
 await recordRelease();await recordOutcome('pointerup');await p.mouse.down();await p.mouse.up()
 receipt.invalidAffordance=await p.evaluate(()=>window.__cursorReleaseReceipt);receipt.invalidEffect=await p.evaluate(()=>window.__cursorOutcome)
 assert.equal(receipt.invalidAffordance.feedback,'invalid');assert.equal(receipt.invalidEffect.feedback,'denied');assert.equal(receipt.invalidEffect.animations,1);assert.equal(receipt.invalidEffect.burstAnimations,1)
 assert.ok(receipt.invalidEffect.duration<receipt['05-click-released'].duration)
 assert.notEqual(receipt.invalidEffect.color,receipt['05-click-released'].color)
 assert.equal(await p.locator('#boards').textContent(),oldBoards)
 await p.waitForFunction(()=>document.querySelector('#message').textContent==='Fabrique mais tábuas')
 receipt.invalidMessage=await p.locator('#message').textContent()
 await shot('08b-invalid-click');await p.click('#architect');await p.waitForSelector('#workshop',{state:'hidden'})
 stage='reduced';await p.emulateMedia({reducedMotion:'reduce'});await p.waitForFunction(()=>document.querySelector('.travessia-game-cursor').dataset.reduced==='true')
 await pressInventory('09-reduced-motion',false);await p.waitForSelector('#pack:visible')
 assert.equal(receipt['09-reduced-motion-pressed'].svgTransform,'none')
 await p.keyboard.press('Escape');await p.waitForSelector('#pack',{state:'hidden'})
 stage='touch';const inv=await p.locator('#inventory').boundingBox()
 await p.touchscreen.tap(inv.x+inv.width/2,inv.y+inv.height/2);await p.waitForSelector('#pack:visible')
 receipt.touch=await read();assert.ok(receipt.touch.hidden&&!receipt.touch.active)
 await shot('10-touch-native')
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
 await writeFile(join(out,'receipt.json'),JSON.stringify({passed:true,...receipt,errors,requests},null,2)+'\n')
 console.log('Native Veredas composed cursor: delayed physical pickups without cursor success, earned synchronous craft accepted, cancellation/denied/orbit/reduced/touch PASS')
}catch(error){
 let ui=null;try{ui=await read()}catch{}
 await shot('failure').catch(()=>{})
 await writeFile(join(out,'receipt.json'),JSON.stringify({passed:false,stage,error:String(error),...receipt,errors,requests,ui},null,2)+'\n');throw error
}finally{await p.close().catch(()=>{});await browser.close()}
