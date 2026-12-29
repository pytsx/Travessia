// Uninstrumented offline production HTML, public menu/atlas entry only.
// No window.lab, game inspection, renderer injection or authored state changes.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {fresh,key} from '../src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
const out=resolve(process.env.SNAP_DIR||'dist/campaign-procedural-tree-production-proof')
mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const results=[]
try{
  for(const [mode,chapter,query] of [['selva-default',0,''],['garden-default',5,'']]){
    const p=await newNativeAudioPage(browser,{viewport:{width:900,height:568},offline:true});p.setDefaultTimeout(120000)
    const errors=[],network=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())})
    p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
    const data={...fresh('Árvore prova',true),chapter,seeds:Object.fromEntries(Array.from({length:8},(_,i)=>[i,234890]))}
    await p.addInitScript(({data,k})=>{
      if(!localStorage.getItem(k)){localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]))}
      document.addEventListener('DOMContentLoaded',()=>{document.querySelector('#world').requestPointerLock=undefined})
    },{data,k:key(data.name,data.free)})
    await p.goto(pathToFileURL(resolve(process.env.CAMPAIGN_PAGE||'dist/index.html')).href+query)
    assert.equal(await p.evaluate(()=>typeof window.lab),'undefined')
    await p.getByRole('button',{name:'Modo livre',exact:true}).click()
    await p.getByRole('button',{name:'Abrir atlas de Árvore prova',exact:true}).click()
    await p.locator('.card').nth(chapter).click()
    await p.waitForFunction(()=>!document.querySelector('#hud').hidden&&document.querySelector('#loading').hidden)
    await p.keyboard.down('KeyW')
    try{
      await p.waitForTimeout(650)
      await p.keyboard.down('ArrowRight')
      await p.waitForTimeout(900)
    }finally{await p.keyboard.up('ArrowRight');await p.keyboard.up('KeyW')}
    await p.screenshot({path:join(out,mode+'.png')})
    assert.deepEqual(errors,[]);assert.deepEqual(network,[])
    results.push({mode,chapter,offline:true,lab:false,keys:['KeyW','ArrowRight'],errors,network});console.log('Production',mode,'PASS')
    await p.close()
  }
  writeFileSync(join(out,'report.json'),JSON.stringify(results,null,2))
}finally{await browser.close()}
