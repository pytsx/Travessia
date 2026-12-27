import { launchNativeAudioBrowser, newNativeAudioPage } from '../../../tools/native-browser-audio.mjs'
// Local before/after visual proof. Set BASELINE_HTML to exact pre-fix test HTML.
// No external access; uses actual Game.tick/equip/cast, actual character and camera.
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { mkdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'
import { fresh } from '../src/memoria.js'
const out=process.env.SNAP_DIR??'arm-proof'
mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
  for(const [label,html] of [['baseline',process.env.BASELINE_HTML],['fixed','dist/test-index.html']]){
    if(!html)continue
    const page=await newNativeAudioPage(browser,{viewport:{width:1024,height:640},offline:true})
    const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(120000)
    await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.armFixtureFrozen)fn(t)})})
    console.log(label,'opening')
    await page.goto(pathToFileURL(resolve(html)).href,{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>window.lab)
    await page.evaluate(()=>{lab.settings.quality=0;document.querySelector('#world').requestPointerLock=undefined})
    console.log(label,'entry loaded')
    await page.getByRole('button',{name:'Modo livre',exact:true}).click()
    await page.evaluate(data=>{void lab.begin(data)},{...fresh('Prova de cotovelo',true),seeds:{0:234890}})
    console.log(label,'begin dispatched')
    await page.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
    console.log(label,'ready')
    const setup=await page.evaluate(()=>{
      window.armFixtureFrozen=true
      const g=lab.game,v=lab.view,p=g.p,dt=1/60
      g.friends=[];g.mobs=[];g.equip('fire');v.settings.third=true
      // Pick a real clear sloping point on the authored height field close
      // to spawn. This is fixture placement, not an alteration to the rig.
      let best=null
      for(let x=-8;x<=8;x+=.5)for(let z=p.z-8;z<=p.z+4;z+=.5){
        if(g.obstacles.some(o=>Math.hypot(x-o.x,z-o.z)<(o.r||0)+1.4))continue
        const rise=Math.hypot(g.field.height(x+.4,z)-g.field.height(x-.4,z),g.field.height(x,z+.4)-g.field.height(x,z-.4))/.8
        if(rise>.20&&rise<.55&&(!best||Math.abs(rise-.38)<Math.abs(best.rise-.38)))best={x,z,rise}
      }
      if(!best)throw Error('No clear sloped native terrain')
      Object.assign(p,{x:best.x,z:best.z,y:0,yaw:0,pitch:.28,vx:0,vz:0,vy:0,grounded:true})
      g.view.free=true;g.view.yaw=-1.85;g.view.pitch=-.25;v.follow.reset()
      const probe=window.armProbe={samples:[],max:0,minFlex:1,maxLateral:0,prev:new Map(),ticks:0}
      probe.step=(input={},render=false)=>{
        g.tick(dt,{free:!!v.settings.third,...input});v.age+=dt;v.camera(dt,null)
        v.cast.draw(v.age,v.cam,v.outside);v.effects(dt)
        const hero=v.cast.hero.group,chain=['upperarm_','lowerarm_','hand_'].map(name=>hero.getObjectByName(name+'r'))
        if(chain.some(b=>!b))throw Error('Native right arm missing')
        const q=chain.map(b=>b.quaternion.clone()),pos=chain.map(b=>b.getWorldPosition(v.cam.position.clone()))
        const flex=pos[2].clone().sub(pos[1]).normalize().applyQuaternion(chain[0].getWorldQuaternion(q[0].clone()).invert())
        if(probe.prev.has('right'))probe.max=Math.max(probe.max,...q.map((b,i)=>b.angleTo(probe.prev.get('right')[i])))
        probe.prev.set('right',q)
        if(p.cast>0||p.charge>0){probe.minFlex=Math.min(probe.minFlex,flex.z);probe.maxLateral=Math.max(probe.maxLateral,Math.abs(flex.x))}
        probe.ticks++;probe.samples.push({cast:p.cast,charge:p.charge,phase:p.cast>0?1-p.cast/p.castDuration:null,flex:flex.toArray()})
        if(render)v.draw(0,null)
      }
      for(let i=0;i<70;i++)probe.step()
      v.draw(0,null)
      return {slope:best.rise,x:best.x,z:best.z}
    })
    const capture=async(name)=>{await page.evaluate(()=>lab.view.draw(0,null));await page.screenshot({path:join(out,`${label}-${name}.png`)})}
    console.log(label,'setup',setup)
    await capture('idle')
    await page.evaluate(()=>{for(let i=0;i<55;i++)armProbe.step({secondary:true})})
    await capture('hold')
    for(const [name,frames] of [['release',1],['release-mid',5],['recovery',9],['idle-return',28]]){
      await page.evaluate(n=>{for(let i=0;i<n;i++)armProbe.step()},frames)
      await capture(name)
    }
    const result=await page.evaluate(()=>({spells:lab.game.data.spells,max:armProbe.max,minFlex:armProbe.minFlex,maxLateral:armProbe.maxLateral,ticks:armProbe.ticks}))
    assert.equal(result.spells,1);assert.deepEqual(errors,[])
    console.log(label,JSON.stringify({setup,...result}))
    if(label==='fixed'){assert.ok(result.minFlex>0.15);assert.ok(result.maxLateral<.45);assert.ok(result.max<.75)}
    await page.close()
  }
}finally{await browser.close()}
