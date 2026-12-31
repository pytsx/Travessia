import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {fresh} from '../src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
const [html='dist/test-index.html',out='dist/material-receiver-retry.json',mode='on']=process.argv.slice(2)
assert(['on','off'].includes(mode))
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const page=await newNativeAudioPage(browser,{viewport:{width:840,height:520},offline:true})
const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text().slice(0,600))})
page.setDefaultTimeout(180000)
try{
 await page.addInitScript(()=>{const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.receiverFreeze)fn(t)})})
 const url=pathToFileURL(html);url.searchParams.set('matter','2');if(mode==='on')url.searchParams.set('relations','1')
 await page.goto(url.href);console.log("Opened")
 await page.waitForFunction(()=>window.lab);console.log("Lab ready")
 await page.evaluate(data=>{lab.settings.quality=0;document.querySelector('#world').requestPointerLock=undefined;void lab.begin(data).then(()=>window.receiverStarted=true).catch(e=>console.error(e))}, {...fresh('Receiver retry proof'),origin:'fire',difficulty:.57,seeds:{0:234890,1:234891}})
 await page.waitForFunction(()=>lab.game&&document.querySelector('#loading').hidden);console.log('Chapter loaded');if(await page.evaluate(()=>!!lab.film))await page.keyboard.press('Space');await page.waitForFunction(()=>lab.game.mode==='play')
 const before=await page.evaluate(()=>{
  const {game:g,view:v}=lab;g.environment.update(6,.88);window.oldReceiver=g.environment;window.oldVisit=g.forestVisit
  window.readReceiver=()=>{
    const {game:g,view:v}=lab;v.draw(0,null);const out=[],renderer=v.display.gl
    v.scene.traverse(o=>{for(const m of Array.isArray(o.material)?o.material:[o.material]){
      if(m?.name!=='PBR / forest-bark')continue
      const key=m.customProgramCacheKey(),u=renderer.properties.get(m).uniforms?.surfaceSite?.value
      if(!out.some(x=>x.uuid===m.uuid))out.push({uuid:m.uuid,relations:key.includes('|relations-v1'),wet:u?.x??null})
    }})
    return {scene:v.scene.uuid,environment:g.environment.wet,old:window.oldReceiver.wet,owner:g.forestVisit===window.oldVisit,materials:out,mode:g.mode}
  }
  return readReceiver()
 })
 console.log('Before',JSON.stringify(before));assert(before.materials.length>0)
 await page.evaluate(()=>{window.receiverFreeze=false;lab.game.hurt(lab.game.p,5000,true)})
 console.log('Death dispatched');await page.getByRole('button',{name:'Retomar o capítulo',exact:true}).click();console.log('Retry clicked')
 await page.waitForFunction(()=>lab.game.forestVisit!==window.oldVisit&&document.querySelector('#loading').hidden)
 console.log('Retry loaded');if(await page.evaluate(()=>!!lab.film))await page.keyboard.press('Space');await page.waitForFunction(()=>lab.game.mode==='play')
 const after=await page.evaluate(()=>{window.receiverFreeze=true;return readReceiver()})
 const changed=await page.evaluate(()=>{lab.game.environment.update(1,.25);return readReceiver()})
 console.log('After',JSON.stringify(after));console.log('New receiver only',JSON.stringify(changed))
 assert.equal(after.scene,before.scene);assert.equal(after.owner,false);assert.ok(after.environment<before.environment*.5)
 const compiled=x=>x.materials.filter(m=>m.wet!==null)
 if(mode==='on'){assert(compiled(before).length>0);assert(compiled(after).length>0);assert(compiled(changed).length>0)}
 else assert([...before.materials,...after.materials,...changed.materials].every(x=>!x.relations&&x.wet===null))
 assert.deepEqual(errors,[])
 const stale=mode==='on'&&compiled(after).every(m=>Math.abs(m.wet-after.old)<1e-9)&&compiled(changed).every(m=>Math.abs(m.wet-changed.old)<1e-9)
 const corrected=mode==='on'&&compiled(after).every(m=>Math.abs(m.wet-after.environment)<1e-9)&&compiled(changed).every(m=>Math.abs(m.wet-changed.environment)<1e-9)
 writeFileSync(out,JSON.stringify({mode,before,after,changed,stale,corrected,errors},null,2));console.log({stale,corrected});if(mode==='on')assert(corrected&&!stale,'resident bark did not adopt the new weather receiver')
}finally{await browser.close()}
