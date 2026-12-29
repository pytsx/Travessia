// Uninstrumented release bundles. Only normal controls and the public F9
// download are used here. Paired trajectories live in the separate harness.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {writeFile,readFile,mkdir} from 'node:fs/promises'
import {fresh,key} from '../games/divina-comedia/src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'

const out=resolve(process.argv[2]??'dist/reflections-release')
await mkdir(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
  for(const name of ['index','titanic']){
    const page=await newNativeAudioPage(browser,{viewport:{width:640,height:360},offline:true,acceptDownloads:true})
    page.setDefaultTimeout(180000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
    page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())})
    const data={...fresh('Rio'),origin:'fire',seeds:{0:234890,1:234891}}
    await page.addInitScript(({data,id})=>{
      Element.prototype.requestPointerLock=undefined
      localStorage.setItem(id,JSON.stringify(data))
      localStorage.setItem('comedia.names',JSON.stringify([data.name]))
      localStorage.setItem('comedia.settings',JSON.stringify({quality:1,vol:0,music:0,voices:false}))
    },{data,id:key(data.name,false)})
    await page.goto(pathToFileURL(resolve(process.env.RELEASE_DIR??'dist',name+'.html')).href+'?profile=1&gpuPasses=1&drawCategories=1')
    assert.equal(await page.evaluate(()=>!!window.lab),false)
    if(name==='index'){
      await page.getByRole('button',{name:'Campanha',exact:true}).click()
      await page.getByRole('button',{name:'Continuar · Selva Escura',exact:true}).click()
      await page.waitForFunction(()=>document.querySelector('#loading').hidden)
      await page.keyboard.press('Space')
    }else{
      await page.waitForFunction(()=>!document.querySelector('#primary').disabled)
      await page.locator('#primary').click()
    }
    await page.waitForFunction(()=>!document.querySelector('#hud').hidden)
    await page.keyboard.down('KeyW')
    try{
      // Optional keyboard clip is separate from all timed trajectories.
      if(process.env.RELEASE_CLIP) {
        for(let i=0;i<12;i++) {
          await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>done())))
          await page.screenshot({path:resolve(out,name+'-'+String(i).padStart(3,'0')+'.png')})
        }
      } else await page.evaluate(()=>new Promise(done=>{
        let count=0
        const step=()=>++count===12 ? done() : requestAnimationFrame(step)
        requestAnimationFrame(step)
      }))
    }finally{await page.keyboard.up('KeyW')}
    await page.screenshot({path:resolve(out,name+'.png')})
    const file=page.waitForEvent('download')
    await page.keyboard.press('F9')
    const report=JSON.parse(await readFile(await (await file).path(),'utf8'))
    await writeFile(resolve(out,name+'.json'),JSON.stringify(report))
    const receipts=[...report.stalls,report.last,report.unfinished].filter(f=>f?.events?.reflexos)
    assert.ok(receipts.length&&report.frames>0,name+' reflection telemetry')
    assert.ok(report.drawSubmissions.completeFrames>0)
    assert.ok(receipts.every(f=>f.events.reflexos.captures<=1))
    assert.deepEqual(errors,[])
    console.log(name,'release offline',report.frames,'F9 frames',receipts.length,'reflection decisions')
    await page.close()
  }
}finally{await browser.close()}
