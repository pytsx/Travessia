import assert from 'node:assert/strict'

// Observe the actual fixed-tick input accepted by the production hosts;
// no movement/HP/physics setter or alternate controller in this proof.
export async function checkControlSession(page,{canvas,forward}){
 // Titanic adds a CSS pseudo-element to its primary button's accessible
 // name; require the actual visible button and unchanged exact label.
 const resume=canvas==='sea'?page.locator('#primary'):page.getByRole('button',{name:'Continuar',exact:true})
 const paused=async()=>{await resume.waitFor({state:'visible'});assert.equal((await resume.textContent()).trim(),'Continuar')}
 const waiting=fn=>page.waitForFunction(fn,null,{polling:100})
 await page.waitForFunction(()=>lab.game&&!document.querySelector('#hud').hidden)
 assert.equal(await page.evaluate(()=>window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW',key:'w',ctrlKey:true,bubbles:true,cancelable:true}))),true,'browser retains Ctrl+W; do not actually close test tab')
 await page.evaluate(field=>{
  const game=lab.game,tick=game.tick,trace=[]
  game.tick=function(dt,input={}){trace.push(Number(input[field]??0));return tick.call(this,dt,input)}
  const locks=[],observeLock=()=>locks.push(document.pointerLockElement?.id??null)
  document.addEventListener('pointerlockchange',observeLock)
  window.__controlProof={trace,locks,restore(){document.removeEventListener('pointerlockchange',observeLock);game.tick=tick;delete window.__controlProof}}
 },forward)
 let pausedAt,heldTrace,releasedTrace,actualLockLoss=false
 try{
  await page.keyboard.down('w');await waiting(()=>__controlProof.trace.some(v=>v>.5))
  await page.keyboard.press('p');await paused()
  pausedAt=await page.evaluate(()=>({time:lab.game.time,count:__controlProof.trace.length}))
  await page.waitForTimeout(250)
  assert.deepEqual(await page.evaluate(()=>({time:lab.game.time,count:__controlProof.trace.length})),pausedAt,'no fixed ticks during pause')
  await resume.click();await page.waitForFunction(id=>document.activeElement?.id===id&&!document.querySelector('#hud').hidden,canvas)
  const mark=await page.evaluate(()=>__controlProof.trace.length)
  // OS-style repeated W while still physically held cannot rearm on resume.
  await page.keyboard.down('w');await page.waitForFunction(n=>__controlProof.trace.length>=n+4,mark)
  heldTrace=await page.evaluate(n=>__controlProof.trace.slice(n),mark);assert.ok(heldTrace.every(v=>v===0),JSON.stringify(heldTrace))
  await page.keyboard.up('w')
  const next=await page.evaluate(()=>__controlProof.trace.length)
  await page.keyboard.down('w');await page.waitForFunction(n=>__controlProof.trace.slice(n).some(v=>v>.5),next);await page.keyboard.up('w')
  releasedTrace=await page.evaluate(n=>__controlProof.trace.slice(n),next);assert.ok(releasedTrace.some(v=>v>.5))
  // Actual host focus-loss event; the browser need not physically switch OS
  // windows. Native pointer-lock loss is checked when platform grants lock.
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));await paused()
  // The browser updates pointerLockElement before dispatching the change
  // event. Do not race the native acquisition handler with immediate exit.
  await page.waitForFunction(()=>document.pointerLockElement===null)
  const lockMark=await page.evaluate(()=>__controlProof.locks.length)
  await resume.click();await page.waitForFunction(id=>document.activeElement?.id===id&&!document.querySelector('#hud').hidden,canvas)
  if(await page.evaluate(id=>document.pointerLockElement?.id===id,canvas)){
   await page.waitForFunction(({id,n})=>__controlProof.locks.slice(n).includes(id),{id:canvas,n:lockMark})
   actualLockLoss=true;await page.evaluate(()=>document.exitPointerLock());await paused()
   await resume.click();await page.waitForFunction(id=>document.activeElement?.id===id&&!document.querySelector('#hud').hidden,canvas)
  }
  // Headless tabs may all remain visible. Drive the host visibility listener
  // with a temporary own-property shadow in the test page only, then restore.
  const hiddenAt=await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));return {time:lab.game.time,count:__controlProof.trace.length}})
  try {
   await page.waitForTimeout(250)
   assert.deepEqual(await page.evaluate(()=>({time:lab.game.time,count:__controlProof.trace.length})),hiddenAt,'no fixed ticks while hidden')
  } finally { await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))}) }
  if(await resume.isVisible())await resume.click()
  await page.waitForFunction(id=>document.activeElement?.id===id&&!document.querySelector('#hud').hidden,canvas)
  console.log('Shared native control session',JSON.stringify({canvas,pausedAt,heldTicks:heldTrace.length,heldMax:Math.max(...heldTrace),freshInput:Math.max(...releasedTrace),hiddenTicks:0,actualLockLoss,focus:await page.evaluate(()=>document.activeElement?.id)}))
 }finally{await page.keyboard.up('w').catch(()=>{});await page.evaluate(()=>window.__controlProof?.restore())}
}

export async function checkPreferenceReload(page){
 // Use the actual gameplay shortcut, never seed the desired preference.
 if(await page.evaluate(()=>lab.settings.postprocessing))await page.keyboard.press('b')
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('comedia.settings')).postprocessing),false)
 // Legacy saved record without a motion choice inherits the real OS media
 // query; an explicit later UI choice stays authoritative after reload.
 await page.emulateMedia({reducedMotion:'reduce'})
 await page.evaluate(()=>{const saved=JSON.parse(localStorage.getItem('comedia.settings'));delete saved.motion;localStorage.setItem('comedia.settings',JSON.stringify(saved))})
 await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.lab)
 assert.equal(await page.evaluate(()=>lab.settings.postprocessing),false,'saved off survives real reload')
 assert.equal(await page.evaluate(()=>lab.settings.motion),false,'missing choice inherits actual reduced-motion media preference')
 await page.getByRole('button',{name:'Opções',exact:true}).click()
 await page.getByLabel('Pós-processamento HDR (quando disponível)').check()
 await page.getByLabel('Balanço da câmera').check()
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('comedia.settings')).postprocessing),true)
 await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.lab)
 assert.deepEqual(await page.evaluate(()=>[lab.settings.postprocessing,lab.settings.motion,matchMedia('(prefers-reduced-motion: reduce)').matches]),[true,true,true],'explicit saved choices survive real reload independent of media default')
 console.log('Divina actual HDR/reduced-motion: off/OS default reload, explicit UI on reload, existing key')
}
