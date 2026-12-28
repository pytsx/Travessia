// Uninstrumented offline production HTML, public menu/atlas entry only.
// No window.lab, game inspection, renderer injection or authored state changes.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {fresh,key} from '../src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
const out=resolve(process.env.SNAP_DIR||'dist/terrain-activation-production-proof')
mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const results=[]
try{
  for(const [mode,chapter,query] of (process.env.REGIONAL_DEFAULTS==='1'?[...Array.from({length:8},(_,chapter)=>['chapter-'+chapter+'-default',chapter,'']),['selva-fallback',0,'?proceduralTerrain=0'],['aqueronte-fallback',1,'?proceduralTerrain=0'],['empireo-fallback',7,'?proceduralTerrain=0']]:[['selva-default',0,''],['selva-fallback',0,'?proceduralTerrain=0'],['aqueronte-direct',1,'']])){
    const p=await newNativeAudioPage(browser,{viewport:{width:900,height:568},offline:true});p.setDefaultTimeout(120000)
    const errors=[],network=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())})
    p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
    const data={...fresh('Terreno prova',true),chapter,seeds:Object.fromEntries(Array.from({length:8},(_,i)=>[i,234890+i]))}
    await p.addInitScript(({data,k})=>{
      if(!localStorage.getItem(k)){localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]))}
      document.addEventListener('DOMContentLoaded',()=>{document.querySelector('#world').requestPointerLock=undefined})
    },{data,k:key(data.name,data.free)})
    await p.goto(pathToFileURL(resolve('dist/index.html')).href+query)
    assert.equal(await p.evaluate(()=>typeof window.lab),'undefined')
    await p.getByRole('button',{name:'Modo livre',exact:true}).click()
    await p.getByRole('button',{name:'Abrir atlas de Terreno prova',exact:true}).click()
    await p.locator('.card').nth(chapter).click()
    await p.waitForFunction(()=>!document.querySelector('#hud').hidden&&document.querySelector('#loading').hidden)
    await p.keyboard.down('KeyW');try{await p.waitForTimeout(1200)}finally{await p.keyboard.up('KeyW')}
    await p.screenshot({path:join(out,mode+'.png')})
    assert.deepEqual(errors,[]);assert.deepEqual(network,[])
    results.push({mode,chapter,offline:true,lab:false,errors,network});console.log('Production',mode,'PASS')
    await p.close()
  }
  writeFileSync(join(out,'report.json'),JSON.stringify(results,null,2))
}finally{await browser.close()}
