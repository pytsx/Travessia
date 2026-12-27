import { launchNativeAudioBrowser, newNativeAudioPage } from '../../../tools/native-browser-audio.mjs'
// Native game + DOM composition. Optional pre-change HTML for real A/B:
// WOUND_BASELINE_HTML=/path/to/test-index.html CHROME_BIN=... node .../player-wound-browser.mjs
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import assert from 'node:assert/strict'
import {fresh} from '../src/memoria.js'
const out=process.env.SNAP_DIR??'wound-proof'
mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
  for(const [label,html] of [['before',process.env.WOUND_BASELINE_HTML],['after','dist/test-index.html']]){
    if(!html)continue
    const page=await newNativeAudioPage(browser,{viewport:{width:860,height:520},offline:true})
    const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(120000)
    await page.addInitScript(()=>{const raw=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raw(function next(t){if(window.freezeWoundFixture)raw(next);else fn(t)})})
    await page.goto(pathToFileURL(resolve(html)).href,{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>window.lab)
    await page.evaluate(()=>{lab.settings.quality=0;document.querySelector('#world').requestPointerLock=undefined})
    await page.getByRole('button',{name:'Modo livre',exact:true}).click()
    await page.evaluate(data=>{void lab.begin(data)},{...fresh('Dano',true),seeds:{0:234890}})
    await page.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
    await page.evaluate(()=>{
      const g=lab.game,p=g.p,v=lab.view,source=g.alive[0]
      g.friends=[];g.mobs=[];g.shots=[];g.warnings=[];g.equip('sword')
      let spot
      for(let x=-6;x<=6&&!spot;x+=.5)for(let z=24;z<38&&!spot;z+=.5){
        if(g.obstacles.some(o=>Math.abs(x-o.x)<(o.r||0)+1&&o.z<z+3&&o.z>z-14))continue
        if(Math.abs(g.field.height(x,z)-g.field.height(x,z-6))>1.6)continue
        spot={x,z}
      }
      if(!spot)throw Error('No native safe fixture point')
      const reset=third=>{
        Object.assign(p,{...spot,y:0,yaw:0,pitch:0,vx:0,vz:0,vy:0,support:0,grounded:true,hp:p.max,hurt:0,dash:0})
        g.view.free=false;g.view.yaw=0;g.view.pitch=0;v.settings.third=third
        v.follow.reset();v.playerImpact.reset();v.cameraGait.reset();g.playerImpacts.length=0
        source.x=p.x;source.z=p.z-2
      }
      window.woundProof={reset,source}
    })
    for(const third of [false,true]){
      const name=third?'3p':'1p'
      await page.evaluate(t=>{window.freezeWoundFixture=false;woundProof.reset(t)},third)
      await page.waitForFunction(t=>lab.view.outside===t,third)
      const result=await page.evaluate(wantBlood=>new Promise((resolve,reject)=>{
        const g=lab.game,p=g.p,v=lab.view,wound=document.querySelector('#wound')
        const timeout=setTimeout(()=>{observer.disconnect();reject(Error('damage HUD/particle frame not observed'))},15000)
        const observer=new MutationObserver(()=>{
          const opacity=Number(wound.style.opacity)
          const blood=v.magic.bloodStats?.count??0
          if(opacity<.12||p.hurt>.36||(wantBlood&&blood<=0))return
          observer.disconnect();clearTimeout(timeout);window.freezeWoundFixture=true
          let orange=0;v.cast.hero.group.traverse(o=>{if(o.isSprite&&o.material.color?.getHex()===0xff4617)orange++})
          resolve({hp:p.hp,hurt:p.hurt,woundOpacity:opacity,blood,orange,
            hud:document.querySelector('#hp').firstElementChild.style.width,background:getComputedStyle(wound).backgroundImage,
            gl:v.gl.getContext().getError()})
        })
        observer.observe(wound,{attributes:true,attributeFilter:['style']})
        g.hurt(woundProof.source,24)
      }),label==='after')
      assert.equal(result.hp,76);assert.equal(result.hud,'76%');assert.equal(result.gl,0)
      if(label==='after'){assert.equal(result.orange,0);assert.ok(result.blood>=1&&result.blood<=10);assert.match(result.background,/radial-gradient/)}
      else assert.ok(result.orange>0)
      await page.screenshot({path:join(out,label+'-'+name+'.png')})
      // Same frozen WebGL/frame/HUD; only peripheral CSS is hidden. The
      // resulting pair can be compared pixel-for-pixel in the centre.
      await page.evaluate(()=>document.querySelector('#wound').style.visibility='hidden')
      await page.screenshot({path:join(out,label+'-'+name+'-without-vignette.png')})
      await page.evaluate(()=>{document.querySelector('#wound').style.visibility='';window.freezeWoundFixture=false})
      writeFileSync(join(out,label+'-'+name+'.json'),JSON.stringify(result,null,2))
      console.log(label,name,JSON.stringify(result))
    }
    assert.deepEqual(errors,[])
    await page.close()
  }
}finally{await browser.close()}
