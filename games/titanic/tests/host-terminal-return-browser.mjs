// Optional continuation of the existing native compiled normal route.
// Only terminal/return lifecycle is new. The reused route helper drives
// documented native fixed-step inputs, not a claim of a fully trusted pilot.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {checkObjectiveRoute} from './objective-route-browser.mjs'

const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const errors=[],network=[]
try{
  const page=await newNativeAudioPage(browser,{viewport:{width:860,height:520},offline:true})
  page.setDefaultTimeout(90000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await page.goto(pathToFileURL('dist/test-titanic.html').href)
  await page.waitForFunction(()=>lab.sea.ready&&!document.querySelector('#primary').disabled)
  await page.locator('#primary').click()
  await page.waitForFunction(()=>lab.status==='play'&&lab.game.time>0)
  const terminal=await checkObjectiveRoute(page)
  assert.equal(terminal.state,'won');assert.equal(terminal.people,9)
  assert.equal(await page.locator('#primary').textContent(),'Jogar novamente')
  // Read-only identity observation: retain references to detect stale ticks,
  // never write the old or new runtime, objective, clock, or player state.
  await page.evaluate(()=>{window.__coreHostTerminal=lab.game})
  await page.locator('#primary').click()
  await page.waitForFunction(()=>lab.status==='play'&&lab.game!==window.__coreHostTerminal&&lab.game.time>0)
  const restarted=await page.evaluate(()=>{
    window.__coreHostRestart=lab.game
    const g=lab.game,old=window.__coreHostTerminal
    return {newOwner:g!==old,time:g.time,training:g.training,people:g.people,integrity:g.integrity,
      objective:g.objectiveState,oldTime:old.time,oldState:old.state,oldPeople:old.people}
  })
  assert.equal(restarted.newOwner,true);assert.equal(restarted.training,false)
  assert.equal(restarted.people,0);assert.equal(restarted.integrity,100)
  assert.equal(restarted.objective.current,'rescue');assert.deepEqual(restarted.objective.completed,[])
  assert.equal(restarted.oldTime,terminal.time);assert.equal(restarted.oldState,'won');assert.equal(restarted.oldPeople,9)
  await page.waitForFunction(t=>lab.game.time>t,restarted.time)
  await page.keyboard.press('p')
  await page.waitForFunction(()=>lab.status==='pause')
  const pauseTime=await page.evaluate(()=>lab.game.time)
  assert.ok(pauseTime>restarted.time)
  assert.equal(await page.locator('#secondary').textContent(),'Voltar ao início')
  await page.locator('#secondary').click()
  await page.waitForFunction(()=>lab.status==='menu'&&lab.game!==window.__coreHostRestart)
  await page.evaluate(()=>new Promise((resolve,reject)=>{
    let frames=0,r
    const timer=setTimeout(()=>{cancelAnimationFrame(r);reject(Error('No native menu frame'))},12000)
    const step=()=>{if(++frames===3){clearTimeout(timer);resolve()}else r=requestAnimationFrame(step)}
    r=requestAnimationFrame(step)
  }))
  const home=await page.evaluate(()=>{
    const g=lab.game,old=window.__coreHostTerminal,restart=window.__coreHostRestart
    return {newOwner:g!==old&&g!==restart,time:g.time,people:g.people,state:lab.status,objective:g.objectiveState,
      oldTime:old.time,restartTime:restart.time}
  })
  assert.equal(home.newOwner,true);assert.equal(home.time,0);assert.equal(home.people,0);assert.equal(home.state,'menu')
  assert.equal(home.objective.current,'rescue');assert.equal(home.oldTime,terminal.time);assert.equal(home.restartTime,pauseTime)
  await page.evaluate(()=>{delete window.__coreHostTerminal;delete window.__coreHostRestart})
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  console.log('Titanic native terminal/restart/home',JSON.stringify({terminal:{ticks:terminal.ticks,time:terminal.time,people:terminal.people},
    restarted,home,pausedTime:pauseTime,menuFrames:3}))
}finally{await browser.close()}
