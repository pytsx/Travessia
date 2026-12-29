// Real Chromium mobile emulation, native CDP touch input. Test build hooks
// are read-only receipts; all actions go through real menu and pointer input.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
import {fresh,key} from '../games/divina-comedia/src/memoria.js'
const out=resolve(process.env.SNAP_DIR||'dist/mobile-pilot-proof');mkdirSync(out,{recursive:true})
const modes=process.env.MOBILE_CASES?.split(',')??['divina','campaign','titanic','desktop']
for(const mode of modes){
  const mobile=mode!=='desktop',campaign=mode==='campaign',game=mode==='titanic'?'titanic':'divina'
  const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,
    args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
  try{
    const page=await newNativeAudioPage(browser,{viewport:{width:mobile?844:900,height:mobile?390:568},
      isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1,offline:true})
    page.setDefaultTimeout(90000)
    const errors=[],network=[],receipt={mode}
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|Feedback loop formed/.test(m.text()))errors.push(m.text())})
    page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
    const data={...fresh('Mobile prova',!campaign),...(campaign?{origin:'fire'}:{}),chapter:0,seeds:{0:234890}}
    await page.addInitScript(({game,data,k,mobile})=>{
      // Chromium headless-shell pointer-lock is not a physical desktop input
      // capability; exercise established fallback without claiming lock proof.
      if(!mobile)Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
      if(game==='divina'){
        localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]))
        localStorage.setItem('comedia.settings',JSON.stringify({quality:0,vol:0,music:0,voices:false,motion:false}))
      }
      window.touchEvents=[]
      for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])document.addEventListener(type,e=>{
        if(e.pointerType==='touch'&&window.touchEvents.length<400)window.touchEvents.push({type,id:e.pointerId,trusted:e.isTrusted,target:e.target.closest?.('[data-pad]')?.dataset.pad??e.target.id??'',gameTime:window.lab?.game?.time,charge:window.lab?.game?.p?.charge,mana:window.lab?.game?.p?.mana})
      },true)
    },{game,data,k:key(data.name,data.free),mobile})
    const name=game==='divina'?'test-index.html':'test-titanic.html'
    await page.goto(pathToFileURL(resolve('dist',name)).href) // normal entry, no opt-in
    const open=async locator=>mobile?locator.tap():locator.click()
    if(game==='divina'){
      if(campaign){
        await open(page.getByRole('button',{name:'Campanha',exact:true}))
        await open(page.getByRole('button',{name:'Continuar · Selva Escura',exact:true}))
        await page.waitForFunction(()=>document.querySelector('#loading').hidden)
        if(await page.evaluate(()=>!!lab.film))await page.locator('canvas').first().tap({force:true})
      }else{
        await open(page.getByRole('button',{name:'Modo livre',exact:true}))
        await open(page.getByRole('button',{name:'Abrir atlas de Mobile prova',exact:true}))
        await open(page.locator('.card').first())
      }
      await page.waitForFunction(()=>lab.game?.mode==='play'&&lab.game.entered>.65&&!lab.film)
    }else{
      await page.waitForFunction(()=>!document.querySelector('#secondary').disabled)
      await open(page.locator('#secondary'))
      await page.waitForFunction(()=>lab.status==='play'&&lab.game.time>.4)
    }
    const snap=()=>page.evaluate(game=>{
      const g=lab.game,p=game==='divina'?g.p:g.boat
      return {time:g.time,x:p.x,z:p.z,y:p.y??0,yaw:p.yaw,pitch:game==='divina'?p.pitch:lab.camera.pitch,
        cameraYaw:game==='divina'?p.yaw:lab.camera.yaw,vx:p.vx??0,vz:p.vz??0,vy:p.vy??0,speed:p.speed??0,
        mana:p.mana,charge:p.charge,equipped:p.equipped,energy:p.energy,mode:game==='divina'?g.mode:lab.status,
        overlay:!document.querySelector(game==='divina'?'#overlay':'#panel').hidden,
        locked:!!document.pointerLockElement}
    },game)
    const waitTicks=async delta=>{const t=(await snap()).time;await page.waitForFunction(({t,delta})=>lab.game.time>=t+delta,{t,delta})}
    const screenshot=label=>page.screenshot({path:join(out,mode+'-'+label+'.png'),animations:'disabled'})
    if(!mobile){
      assert.equal(await page.locator('.travessia-touch').count(),0)
      const before=await snap()
      await page.keyboard.down('KeyW')
      await waitTicks(.45);await page.keyboard.up('KeyW')
      const after=await snap();assert.ok(Math.hypot(after.x-before.x,after.z-before.z)>.25)
      receipt.desktop={before,after};await screenshot('desktop')
    }else{
      const controls=page.locator('.travessia-touch')
      await controls.waitFor({state:'visible'})
      assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('travessia-touch-playing')),true)
      const client=await page.context().newCDPSession(page)
      const point=async(selector,id)=>{
        const b=await page.locator(selector).boundingBox();assert.ok(b,selector)
        return {id,x:b.x+b.width/2,y:b.y+b.height/2,radiusX:4,radiusY:4,force:1}
      }
      const send=(type,points=[])=>client.send('Input.dispatchTouchEvent',{type,touchPoints:points})
      const button=i=>point('.travessia-touch button[data-pad="'+i+'"]',3)
      const hold=async(i,ticks)=>{const b=await button(i);await send('touchStart',[b]);await waitTicks(ticks);await send('touchEnd')}
      const move=await point('.travessia-touch-stick',1),look={id:2,x:540,y:120,radiusX:4,radiusY:4,force:1}
      console.log('mobile controls active',mode);const before=await snap();await send('touchStart',[move,look])
      await send('touchMove',[{...move,y:move.y-42},{...look,x:look.x+40,y:look.y-15}])
      await waitTicks(.45)
      const moving=await snap()
      assert.ok(Math.hypot(moving.x-before.x,moving.z-before.z)>(game==='divina'?.2:.05),JSON.stringify({before,moving}))
      assert.ok(Math.abs(moving.cameraYaw-before.cameraYaw)>.04&&Math.abs(moving.pitch-before.pitch)>.015)
      assert.equal(moving.locked,false)
      await screenshot('move-look');await send('touchEnd');console.log('native move/look passed',mode)
      if(game==='divina'){
        await waitTicks(.35)
        const jumpBefore=await snap();await hold(0,.12);const jump=await snap()
        assert.ok(jump.y>jumpBefore.y+.02||jump.vy>.1,JSON.stringify({jumpBefore,jump}))
        await waitTicks(.8)
        await hold(15,.05);await page.waitForFunction(()=>lab.game.p.equipped!=='sword')
        const chargeBefore=await snap(),chargePoint=await button(4)
        await send('touchStart',[chargePoint]);await page.waitForFunction(()=>lab.game.p.charge>.12)
        await send('touchCancel');await waitTicks(.15);const cancelled=await snap()
        const cancelEvent=await page.evaluate(()=>window.touchEvents.findLast(e=>e.type==='pointercancel'))
        assert.ok(cancelEvent?.charge>.08&&cancelEvent.charge<1,JSON.stringify({chargeBefore,cancelEvent,cancelled}))
        assert.equal(cancelled.charge,0);assert.equal(cancelled.mana,chargeBefore.mana)
        receipt.actions={jumpBefore,jump,chargeBefore,cancelEvent,cancelled}
        await screenshot('charge-cancelled');console.log('native charge cancel passed',mode,JSON.stringify(cancelEvent))
      }else{
        const speedBefore=(await snap()).speed,brakePoint=await button(1)
        await send('touchStart',[brakePoint]);await waitTicks(.6);const brake=await snap();await send('touchCancel')
        assert.ok(Math.abs(brake.speed)<Math.abs(speedBefore)+.05);receipt.actions={speedBefore,brake}
        const oldTarget=await page.evaluate(()=>lab.game.target.name)
        await hold(3,.05);assert.notEqual(await page.evaluate(()=>lab.game.target.name),oldTarget)
      }
      // Rotation during a held joystick must neutralize the old pointer.
      const held=await point('.travessia-touch-stick',1)
      await send('touchStart',[held]);await send('touchMove',[{...held,y:held.y-35}]);await waitTicks(.3)
      await page.setViewportSize({width:390,height:844})
      await waitTicks(.35)
      const rotated=await snap()
      await send('touchMove',[{...held,y:held.y-60}]);await waitTicks(.45);const stale=await snap()
      await send('touchEnd')
      if(game==='divina')assert.ok(Math.hypot(stale.vx,stale.vz)<.35,JSON.stringify({rotated,stale}))
      await screenshot('portrait')
      await page.setViewportSize({width:844,height:390});await waitTicks(.15)
      // Same visit: native touch pause while a movement contact is still held.
      const m=await point('.travessia-touch-stick',1),pause=await button(9)
      await send('touchStart',[m,pause]);await send('touchMove',[{...m,y:m.y-35},pause])
      await page.waitForFunction(game=>!document.querySelector(game==='divina'?'#overlay':'#panel').hidden,game)
      await controls.waitFor({state:'hidden'});assert.equal(await controls.isVisible(),false);await send('touchEnd')
      const paused=await snap();await page.waitForTimeout(120);assert.equal((await snap()).time,paused.time)
      await screenshot('pause');await open(game==='divina'?page.getByRole('button',{name:'Continuar',exact:true}):page.locator('#primary'))
      await controls.waitFor({state:'visible'});await waitTicks(.35);const resumed=await snap()
      if(game==='divina')assert.ok(Math.hypot(resumed.vx,resumed.vz)<.35,JSON.stringify({paused,resumed}))
      assert.equal(resumed.locked,false)
      const events=await page.evaluate(()=>window.touchEvents)
      assert.ok(events.length>15&&events.every(e=>e.trusted))
      assert.ok(events.some(e=>e.type==='pointercancel'))
      receipt.mobile={before,moving,rotated,stale,paused,resumed,events}
      await screenshot('resumed');await client.detach()
    }
    receipt.errors=errors;receipt.network=network
    writeFileSync(join(out,mode+'.json'),JSON.stringify(receipt,null,2))
    assert.deepEqual(errors,[]);assert.deepEqual(network,[])
    console.log('MOBILE NATIVE PASS',mode)
  }finally{await browser.close()}
}
