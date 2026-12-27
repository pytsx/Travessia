import { launchNativeAudioBrowser, newNativeAudioPage } from '../../../tools/native-browser-audio.mjs'
// Explicit local opt-in proof: node tools/build.mjs --test divina-comedia;
// CHROME_BIN=/path/to/chrome SNAP_DIR=/optional/path node games/divina-comedia/tests/bridge-pilot-browser.mjs
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const errors=[]
const page=await newNativeAudioPage(browser,{viewport:{width:1024,height:640},offline:true})
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500))})
page.setDefaultTimeout(120000)
const out=process.env.SNAP_DIR
if(out)mkdirSync(out,{recursive:true})
async function snap(name){if(out)await page.screenshot({path:join(out,name+'.png')})}
try{
  await page.goto(pathToFileURL('dist/test-index.html').href+'?bridgePrototype=1')
  await page.waitForFunction(()=>window.lab)
  await page.evaluate(()=>{lab.settings.quality=0;document.querySelector('#world').requestPointerLock=undefined})
  await page.getByRole('button',{name:'Prévia · ponte contínua'}).click()
  await page.waitForFunction(()=>lab.view?.bridgePrototype&&document.querySelector('#loading').hidden)
  await page.evaluate(()=>{window.bridgeProof={actor:lab.game.p,camera:lab.view.cam,scene:lab.view.scene,maxStep:0,maxCamera:0,loading:false}})
  await snap('01-entry')
  // Use actual 60Hz Game inputs, never set a position, enemy HP or collision
  // state. Render between small batches and await real resource preparation.
  async function drive(goal,fight=false) {
    const result=await page.evaluate(async({goal,fight})=>{
      const g=lab.game,v=lab.view,b=v.bridgePrototype,proof=window.bridgeProof,dt=1/60
      let tick=0
      for(;tick<3600&&g.mode==='play'&&b.progress<goal;tick++){
        b.update()
        if(tick%12===0)await b.stream.settle()
        const p=g.p,s=b.progress
        const enemy=fight?g.alive.filter(m=>Math.hypot(m.x-p.x,m.z-p.z)<12).sort((a,c)=>Math.hypot(a.x-p.x,a.z-p.z)-Math.hypot(c.x-p.x,c.z-p.z))[0]:null
        const target=enemy??b.route.stationAt(s+2.3).point
        const d=Math.hypot(target.x-p.x,target.z-p.z)
        const wanted=Math.atan2(target.x-p.x,p.z-target.z)
        const delta=Math.atan2(Math.sin(wanted-p.yaw),Math.cos(wanted-p.yaw))
        const look=Math.max(-1,Math.min(1,delta/(dt*2.15)))
        const guard=!!enemy&&enemy.wind>0&&d<4&&p.swing<=0
        const old={x:p.x,z:p.z}
        g.tick(dt,{look,z:Math.abs(delta)<.65&&(!enemy||d>1.9)?1:0,run:!enemy,primary:!!enemy&&d<2.8&&Math.abs(delta)<.55&&!guard,secondary:guard})
        b.update()
        proof.maxStep=Math.max(proof.maxStep,Math.hypot(p.x-old.x,p.z-old.z))
        if(tick%6===0){
          const camera=v.cam.position.clone()
          v.draw(dt*6,null)
          proof.maxCamera=Math.max(proof.maxCamera,camera.distanceTo(v.cam.position))
          proof.loading ||= !document.querySelector('#loading').hidden
        }
      }
      v.draw(dt,null)
      return {s:b.progress,length:b.route.length,hp:g.p.hp,kills:g.data.kills,assists:g.data.assists,alive:g.alive.length,
        cleared:b.cleared,arrived:b.arrived,active:b.stream.active,events:b.events,tick,
        sameActor:proof.actor===g.p,sameCamera:proof.camera===v.cam,sameScene:proof.scene===v.scene,
        maxStep:proof.maxStep,maxCamera:proof.maxCamera,loading:proof.loading}
    },{goal,fight})
    console.log('drive',goal,result)
    assert.equal(result.sameActor,true);assert.equal(result.sameCamera,true);assert.equal(result.sameScene,true)
    assert.equal(result.loading,false)
    assert.ok(result.maxStep<.24,'position discontinuity')
    assert.ok(result.maxCamera<1.4,'camera discontinuity')
    assert.ok(result.hp>0,'player must survive')
    return result
  }
  await drive(30)
  await snap('02-bridge')
  await drive(48,true)
  await snap('03-combat')
  const length=await page.evaluate(()=>lab.view.bridgePrototype.route.length)
  const finish=await drive(length-3,true)
  assert.equal(finish.cleared,true);assert.equal(finish.arrived,true)
  assert.ok(finish.kills+finish.assists>=2,'actual encounters were defeated')
  assert.ok(finish.events.some(([e,id])=>e==='release'&&id==='selva'))
  assert.ok(finish.events.some(([e,id])=>e==='activate'&&id==='aqueronte'))
  assert.ok(finish.events.some(([e,id])=>e==='release'&&id==='bridge'))
  await snap('04-arrival')
  assert.deepEqual(errors,[])
}finally{await browser.close()}
