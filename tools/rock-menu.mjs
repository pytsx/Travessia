import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {resolve,join} from 'node:path'
const [project,folder='temp/menu',html='dist/research-preview.html']=process.argv.slice(2)
mkdirSync(folder,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,
 args:['--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const p=await newNativeAudioPage(browser,{viewport:{width:1120,height:870},offline:true})
 const errors=[]
 p.setDefaultTimeout(360000)
 p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text())){
  errors.push(m.text());console.error(m.text().slice(-700))}})
 p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 await p.addInitScript(()=>Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true}))
 await p.goto(pathToFileURL(resolve(html)).href+'?matter=2&relations=1')
 const button=name=>p.getByRole('button',{name,exact:true})
 await button('Opções').click()
 await button('Rochas · experimental').click()
 await p.locator('#panel input[type=file]').setInputFiles(project)
 await p.getByText(/anos · 10 afloramentos/).waitFor()
 await p.screenshot({path:join(folder,'visit.png')})
 console.log('Historia admitida')
 await button('Formações variadas').click()
 await p.waitForFunction(()=>document.querySelector('#loading').hidden&&!document.querySelector('#hud').hidden,null,{polling:100})
 await p.screenshot({path:join(folder,'play.png')})
 await p.keyboard.press('Escape')
 await p.waitForFunction(()=>!document.querySelector('#overlay').hidden,null,{polling:200,timeout:60000})
 const slots=await p.evaluate(()=>Object.keys(localStorage).filter(k=>localStorage.getItem(k)?.includes('rockStudy')))
 assert.deepEqual(slots,[])
 assert.deepEqual(errors,[])
 console.log('Sem exceções, rede ou slot novo da expedição')
}finally{await browser.close()}
