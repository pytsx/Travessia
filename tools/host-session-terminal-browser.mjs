// Native test HTML: accelerate only actual fixed Voyage simulation until its
// own terminal predicate, then drive the normal replay menu by trusted input.
// No state/time assignment and no claim of real-time 240s playback.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {writeFileSync} from 'node:fs'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
const dirs=[['baseline',resolve(process.env.BASELINE_DIR)],['candidate',resolve('dist')]]
const results={}
for(const [label,dir] of dirs){
  const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
  try{
    const page=await newNativeAudioPage(browser,{viewport:{width:900,height:568},offline:true})
    page.setDefaultTimeout(30000)
    const errors=[],network=[]
    page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())})
    page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
    await page.addInitScript(()=>{
      Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
      window.terminalClicks=[];window.terminalAudio=[]
      document.addEventListener('click',e=>{if(e.target.closest('button'))terminalClicks.push({trusted:e.isTrusted,text:e.target.closest('button').textContent.trim()})},true)
      const Native=globalThis.AudioContext
      globalThis.AudioContext=new Proxy(Native,{construct(target,args,newTarget){const context=Reflect.construct(target,args,newTarget);window.terminalAudio.push(context);return context}})
    })
    await page.goto(pathToFileURL(join(dir,'test-titanic.html')).href)
    await page.waitForFunction(()=>!document.querySelector('#primary').disabled)
    assert.equal((await page.locator('#primary').textContent()).trim(),'Iniciar resgate')
    await page.locator('#primary').click()
    await page.waitForFunction(()=>lab.status==='play'&&terminalAudio.some(c=>c.state==='running'))
    const terminal=await page.evaluate(()=>{
      const game=lab.game;window.terminalOldVoyage=game
      const before={time:game.time,state:game.state,training:game.training}
      const dt=1/60
      let steps=0
      while(game.state==='play'&&steps<14460){game.tick(dt,{});steps++}
      return {before,steps,dt,time:game.time,state:game.state,training:game.training,integrity:game.integrity,people:game.people}
    })
    assert.equal(terminal.before.state,'play');assert.equal(terminal.training,false)
    assert.equal(terminal.state,'timeout');assert.ok(terminal.time>=240&&terminal.time<240+1/60+.0001)
    assert.ok(terminal.steps>14000&&terminal.steps<=14460)
    await page.waitForFunction(()=>lab.status==='timeout'&&document.querySelector('#title').textContent==='Tempo esgotado'&&terminalAudio.every(c=>c.state==='suspended'))
    assert.equal((await page.locator('#primary').textContent()).trim(),'Jogar novamente')
    assert.equal(await page.evaluate(()=>document.activeElement.id),'primary')
    await page.locator('#primary').click()
    await page.waitForFunction(()=>lab.status==='play'&&lab.game!==terminalOldVoyage&&terminalAudio.every(c=>c.state==='running'))
    const replay=await page.evaluate(()=>({newVoyage:lab.game!==terminalOldVoyage,state:lab.game.state,time:lab.game.time,training:lab.game.training,integrity:lab.game.integrity,people:lab.game.people,speed:lab.game.boat.speed,focus:document.activeElement.id,clicks:terminalClicks}))
    assert.ok(replay.newVoyage&&replay.time<2&&replay.state==='play'&&!replay.training)
    assert.equal(replay.integrity,100);assert.equal(replay.people,0);assert.equal(replay.speed,0);assert.equal(replay.focus,'sea')
    assert.deepEqual(replay.clicks,[{trusted:true,text:'Iniciar resgate'},{trusted:true,text:'Jogar novamente'}])
    assert.deepEqual(errors,[]);assert.deepEqual(network,[])
    results[label]={terminal,replay,errors,network,acceleratedFixedSimulation:true}
    console.log(label,'actual Voyage terminal and native replay PASS',terminal.steps,terminal.time,replay.time)
  }finally{await browser.close()}
}
writeFileSync(process.env.TERMINAL_RECEIPT,JSON.stringify(results,null,2))
