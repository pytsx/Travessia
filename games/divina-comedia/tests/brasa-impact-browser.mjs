import { launchNativeAudioBrowser, newNativeAudioPage } from '../../../tools/native-browser-audio.mjs'
// Optional visual proof on a machine with working browser/GPU. The browser
// uses the actual compiled TEST entry point and visible, authored Selva NPC;
// the fixture only isolates an existing actor and sets the canonical seed.
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {fresh} from '../src/memoria.js'
import {mkdir} from 'node:fs/promises'
const output=process.env.BRASA_SCREENSHOTS
if(output)await mkdir(output,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{
  executablePath:process.env.CHROME_BIN||undefined,
  headless:process.env.BRASA_HEADED!=='1',
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage'],
})
try{
 const samples=[]
 for(const enabled of [false,true]){
  const page=await newNativeAudioPage(browser,{viewport:{width:860,height:520},offline:true})
  const issues=[]
  page.on('pageerror',e=>issues.push(e.message))
  page.setDefaultTimeout(90000)
  await page.goto(pathToFileURL('dist/test-index.html').href+'?brasa-impact='+(enabled?'1':'0'))
  // A real UI click unlocks the audio path before the isolated fixture.
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.evaluate(data=>{lab.settings.quality=0;return lab.begin(data)},{...fresh('Prova Brasa',true),seeds:{0:234890}})
  await page.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
  assert.equal(await page.evaluate(()=>lab.game.physicalBrasa),enabled)
  await page.evaluate(()=>{
   const g=lab.game,m=g.mobs.find(a=>a.kind==='onça')
   if(!m)throw Error('Canonical authored actor unavailable')
   g.friends=[];g.mobs=[m]
   Object.assign(m,{x:g.p.x,z:g.p.z-5,awake:false,stun:0,wait:2})
   g.p.yaw=0;g.p.pitch=0;g.equip('fire')
   window.__brasaProbe={m}
  })
  await page.waitForFunction(()=>{
   const {m}=window.__brasaProbe,s=lab.view.cast.slots.find(s=>s.actor===m)
   return s?.group.parent&&Math.abs(s.group.children[0].position.z-m.z)<.005
  })
  if(output)await page.screenshot({path:output+'/'+(enabled?'pilot':'baseline')+'-before.png'})
  await page.evaluate(()=>{
   const g=lab.game,p=window.__brasaProbe,prior=g.onCombatEffect
   p.beforeHp=p.m.hp;p.frames=[];p.at=null
   g.onCombatEffect=e=>{
    prior?.(e)
    if(e.type==='effect'&&e.command==='damage'&&e.target===p.m&&p.at===null){p.at=g.time;p.startZ=p.m.z}
   }
   const observe=()=>{
    const slot=lab.view.cast.slots.find(s=>s.actor===p.m),root=slot?.group.children[0]
    if(p.at!==null&&slot?.group.parent&&root&&g.time-p.at<=.32){
      p.frames.push({time:g.time-p.at,actorZ:p.m.z,renderZ:root.position.z})
    }
    if(p.at===null||g.time-p.at<.32)requestAnimationFrame(observe)
   }
   requestAnimationFrame(observe)
   g.action('primary') // real ability dispatch, projectile and game ticks
  })
  await page.waitForFunction(()=>{
   const p=window.__brasaProbe
   return p.at!==null&&lab.game.time-p.at>.32&&p.frames.length>1
  })
  if(output)await page.screenshot({path:output+'/'+(enabled?'pilot':'baseline')+'-after.png'})
  const result=await page.evaluate(()=>{
   const p=window.__brasaProbe
   return {hpLost:p.beforeHp-p.m.hp,startZ:p.startZ,frames:p.frames}
  })
  assert.deepEqual(issues,[])
  assert.ok(result.hpLost>0)
  const visualMotion=Math.max(0,...result.frames.map(f=>result.startZ-f.renderZ))
  const actualMotion=Math.max(0,...result.frames.map(f=>result.startZ-f.actorZ))
  assert.ok(result.frames.some(f=>Math.abs(f.actorZ-f.renderZ)<.05),'rendered rig follows simulation')
  if(enabled){assert.ok(actualMotion>.25&&visualMotion>.25,'opt-in physical recoil must be visible')}
  else assert.ok(visualMotion<.1,'baseline must not invent a physical recoil')
  samples.push({enabled,hpLost:result.hpLost,visualMotion,actualMotion,frames:result.frames.length})
  await page.close()
 }
 assert.equal(samples[0].hpLost,samples[1].hpLost)
 console.log(JSON.stringify(samples))
}finally{await browser.close()}
