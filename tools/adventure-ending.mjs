// Resume the actual save emitted by the travel replay, at the exit
// before the last interaction. No hooks or internal state edits in the HTML.
import {newNativeAudioPage,launchNativeAudioBrowser} from './native-browser-audio.mjs'
import {chromium} from 'playwright-core'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {storageScope} from '../games/divina-comedia/campaign.js'
const [file,save,out]=process.argv.slice(2)
const score=JSON.parse(readFileSync(file,'utf8').match(/id="adventure-data" type="application\/json">([^<]+)/)[1])
const data=JSON.parse(readFileSync(save)),prefix=storageScope(score)
assert.equal(data.chapter,7);assert.equal(data.done,false)
assert.ok(data.visit?.at.z<-40)
const key=prefix+'comedia.1.campanha.'+data.name.toLocaleLowerCase('pt-BR')
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
let page
try{
 page=await newNativeAudioPage(browser,{viewport:{width:900,height:540},deviceScaleFactor:.75,offline:true})
 const errors=[]
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
 page.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,180))})
 page.on('crash',()=>console.log('Chromium interrompeu o renderizador'))
 page.on('console',m=>{if(m.type()==='error'||m.text().startsWith('ESTADO'))console.log(m.text().slice(0,200))})
 page.setDefaultTimeout(260000)
 const shot=async n=>{console.log('Captura',n);await page.screenshot({path:out+'-'+n+'.png',timeout:65000});console.log(n)}
 await page.addInitScript(({prefix,key,data})=>{
   Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
   const changes=new MutationObserver(()=>{
     const visible=k=>document.getElementById(k)?.hidden===false
     const state=['loading','movie','hud','panel'].filter(visible).join(' ')
     if(state!==window.previous){console.warn('ESTADO',state,document.body?.innerText.slice(0,114));window.previous=state}
   })
   changes.observe(document,{subtree:true,attributes:true,attributeFilter:['hidden']})
   if(!localStorage.getItem(key)){
     localStorage.setItem(prefix+'comedia.names',JSON.stringify([data.name]))
     localStorage.setItem(key,JSON.stringify(data))
   }
 },{prefix,key,data})
 await page.goto(pathToFileURL(file).href)
 await page.getByRole('button',{name:score.menu.play,exact:true}).click()
 await shot('continuar')
 await page.getByRole('button',{name:'Continuar · '+score.regions[7].name,exact:true}).click()
 console.log('Menu retomado')
 await page.waitForFunction(()=>document.querySelector('#loading').hidden&&(!document.querySelector('#movie').hidden||!document.querySelector('#hud').hidden||document.body.innerText.includes('Não foi possível iniciar')),null,{polling:180})
 console.log('Após carregamento',(await page.innerText('body')).slice(0,290))
 if(await page.isVisible('#skip'))await page.locator('#skip').click()
 await page.locator('#hud').waitFor({state:'visible'})
 console.log((await page.innerText('#hud')).slice(0,200))
 await shot('empireo')
 await page.waitForTimeout(300)
 await page.keyboard.press('KeyE')
 console.log('Interação',(await page.innerText('body')).slice(0,190))
 await page.waitForFunction(()=>!document.querySelector('#movie').hidden||document.body.innerText.includes('De volta às estrelas'))
 if(await page.isVisible('#skip'))await page.locator('#skip').click()
 await page.getByText('De volta às estrelas',{exact:true}).first().waitFor()
 await shot('final')
 const final=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key)
 assert.equal(final.done,true);assert.deepEqual(final.choices,data.choices);assert.deepEqual(errors,[])
 writeFileSync(out+'.json',JSON.stringify({final,errors,epilogue:await page.innerText('body')},null,2))
}catch(error){
 console.log(error.message.slice(0,400))
 await Promise.race([page?.evaluate(()=>document.body.innerText.slice(0,650)).then(s=>console.log(s)).catch(()=>{}),new Promise(r=>setTimeout(r,1500))]);throw error
}finally{await browser.close()}
