// Actual public Veredas: no test hook, no forged selections, no game writes.
// Optional recordVideo captures the same real DOM pointer and game actions.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
const out=resolve(process.env.CURSOR_PROOF_DIR??'dist/veredas-cursor-proof')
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
   window.__cursorOutcome={trusted:e.isTrusted,event:e.type,feedback:n.dataset.feedback,animations:r.length,burstAnimations:b.length,color:burst.style.color,duration:b[0]?.effect.getTiming().duration??null,frames:b[0]?.effect.getKeyframes()??[]}
  },{once:true,passive:true})
 },type)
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
 stage='boot';await p.goto(pathToFileURL(resolve(process.env.VEREDAS_HTML??'dist/veredas.html')).href)
 await p.waitForSelector('#loading',{state:'hidden'})
 assert.equal(await p.locator('.travessia-game-cursor').count(),1)
 assert.equal(await p.evaluate(()=>typeof window.veredas),'undefined','public artifact not test hook')
 stage='rest';const rest=await hover('.brand','default');receipt.rest=rest.row;await shot('01-rest')
 await recordRelease();await p.mouse.down();await p.mouse.up();receipt.neutral=await p.evaluate(()=>window.__cursorReleaseReceipt)
 assert.equal(receipt.neutral.feedback,'neutral');assert.equal(receipt.neutral.animations,1);assert.equal(receipt.neutral.burstAnimations,0)
 stage='world';await p.mouse.move(640,350);await p.waitForFunction(()=>{const n=document.querySelector('.travessia-game-cursor');return n&&!n.hidden&&document.elementFromPoint(640,350)?.id==='world'})
 receipt.world=await read();await shot('02-world')
 stage='hover';receipt.action=(await hover('#inventory','action')).row;await shot('03-hover-action')
 assert.ok(await p.locator('#place').isDisabled());receipt.invalid=(await hover('#place','invalid')).row;await shot('04-hover-invalid')
 stage='click';await pressInventory('05-click',true);await p.waitForSelector('#pack:visible');await shot('06-inventory-open')
 stage='native-editable';await p.click('#mapBtn');await p.waitForSelector('#map:visible')
 const input=await p.locator('#newSeed').boundingBox();await p.mouse.move(input.x+input.width/2,input.y+input.height/2)
 await p.waitForFunction(()=>document.querySelector('.travessia-game-cursor').hidden)
 receipt.editable={cursor:await p.locator('#newSeed').evaluate(n=>getComputedStyle(n).cursor),overlay:await read()}
 assert.equal(receipt.editable.cursor,'text');assert.equal(receipt.editable.overlay.active,false)
 await p.click('#mapBtn');await p.waitForSelector('#map',{state:'hidden'})
 stage='accepted-resource';const resource='0:0:0'
 const before=await savedWorld(),pin=p.locator('#pins [data-id="'+resource+'"]')
 await pin.waitFor({state:'visible'})
 const target=await hover('#pins [data-id="'+resource+'"]','action')
 assert.equal(await p.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#pins button')?.dataset.id,{x:target.x,y:target.y}),resource)
 await recordRelease();await recordOutcome('click');await p.mouse.down();await p.mouse.up()
 receipt.acceptedAffordance=await p.evaluate(()=>window.__cursorReleaseReceipt);receipt.acceptedResult=await p.evaluate(()=>window.__cursorOutcome)
 assert.equal(receipt.acceptedAffordance.feedback,'admissible')
 assert.equal(receipt.acceptedResult.feedback,'accepted')
 assert.equal(receipt.acceptedResult.animations,1);assert.equal(receipt.acceptedResult.burstAnimations,1)
 assert.notEqual(receipt.acceptedResult.color,receipt['05-click-released'].color)
 await p.waitForFunction(id=>{const k=Object.keys(localStorage).find(k=>k.startsWith('travessia:veredas:'));return k&&JSON.parse(localStorage.getItem(k)).removed.includes(id)},resource,{polling:100})
 const after=await savedWorld()
 assert.deepEqual(after.removed,[...(before?.removed??[]),resource].sort())
 const bag=before?.bag??{},changed=[...new Set([...Object.keys(bag),...Object.keys(after.bag)])].filter(k=>(bag[k]??0)!==(after.bag[k]??0))
 assert.equal(changed.length,1);assert.ok(after.bag[changed[0]]>(bag[changed[0]]??0))
 receipt.acceptedSave={before:bag,after:after.bag,removed:after.removed}
 await shot('06b-accepted-resource')
 stage='orbit';await p.mouse.move(640,350)
 await p.evaluate(()=>document.addEventListener('pointerdown',e=>{window.__cursorOrbitPointer=e.pointerId},{capture:true,once:true,passive:true}))
 await p.mouse.down({button:'right'});await p.mouse.move(670,350);await p.waitForFunction(()=>document.querySelector('.travessia-game-cursor').dataset.state==='drag')
 receipt.drag=await read();assert.equal(receipt.drag.pressed,'true')
 assert.equal(await p.evaluate(()=>document.querySelector('#world').hasPointerCapture(window.__cursorOrbitPointer)),true)
 await shot('07-real-orbit-drag');await p.mouse.up({button:'right'})
 await p.waitForFunction(()=>document.querySelector('.travessia-game-cursor').dataset.pressed==='false'&&document.querySelector('.travessia-game-cursor').dataset.state!=='drag')
 stage='construction';await p.click('#architect');await p.waitForSelector('#workshop:visible')
 await p.mouse.move(640,350);await p.waitForFunction(()=>{const n=document.querySelector('.travessia-game-cursor');return n&&!n.hidden&&['build','invalid'].includes(n.dataset.state)})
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
 await p.waitForFunction(()=>document.querySelector('#message').textContent.length>0)
 receipt.invalidMessage=await p.locator('#message').textContent()
 await shot('08b-invalid-click');await p.click('#architect');await p.waitForSelector('#workshop',{state:'hidden'})
 stage='reduced';await p.emulateMedia({reducedMotion:'reduce'});await p.waitForFunction(()=>document.querySelector('.travessia-game-cursor').dataset.reduced==='true')
 await pressInventory('09-reduced-motion',false);await p.waitForSelector('#pack:visible')
 assert.equal(receipt['09-reduced-motion-pressed'].svgTransform,'none')
 await p.click('#inventory');await p.waitForSelector('#pack',{state:'hidden'})
 stage='touch';const inv=await p.locator('#inventory').boundingBox()
 await p.touchscreen.tap(inv.x+inv.width/2,inv.y+inv.height/2);await p.waitForSelector('#pack:visible')
 receipt.touch=await read();assert.ok(receipt.touch.hidden&&!receipt.touch.active)
 await shot('10-touch-native')
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
 await writeFile(join(out,'receipt.json'),JSON.stringify({passed:true,...receipt,errors,requests},null,2)+'\n')
 console.log('Native Veredas cursor, actual durable accepted gathering, denied construction, menu affordance, real orbit, reduced-motion and touch PASS')
}catch(error){
 let ui=null;try{ui=await read()}catch{}
 await shot('failure').catch(()=>{})
 await writeFile(join(out,'receipt.json'),JSON.stringify({passed:false,stage,error:String(error),...receipt,errors,requests,ui},null,2)+'\n');throw error
}finally{await p.close().catch(()=>{});await browser.close()}

