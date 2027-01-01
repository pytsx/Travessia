import {newNativeAudioPage} from '../../tools/native-browser-audio.mjs'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {readFile,mkdir} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
const out='dist/proof/',errors=[]
await mkdir(out,{recursive:true})
const launch=()=>chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
let browser=await launch()
const page=()=>browser.newPage({offline:true,viewport:{width:1280,height:800},deviceScaleFactor:.48,acceptDownloads:true})
const watch=p=>{
 p.setDefaultTimeout(300000)
 p.on('pageerror',e=>{errors.push(e.message);console.log('error',e.message.slice(0,240))})
 p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
 p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,240))})
}
const p=await page();watch(p)
const shot=async (name,tab=p)=>{await tab.screenshot({path:out+name+'.png',scale:'css'});console.log(name)}
const click=async s=>{console.log(s);await p.locator(s).first().click({timeout:30000})}
const save=async (button,name)=>{
 const [d]=await Promise.all([p.waitForEvent('download'),click('#lab-'+button)])
 await d.saveAs(out+name)
}
const get=async name=>JSON.parse(await readFile(out+name+'.json','utf8'))
const ready=()=>p.waitForFunction(()=>document.querySelector('#adv-surface [data-key=guide]')||document.querySelector('#adv-note')?.textContent.includes('indisponível'))
const act=k=>click('#adv [data-act="'+k+'"]:visible')
const set=async(path,text)=>{
 const el=p.locator('[data-field="'+path+'"]')
 await el.fill(text);await el.press('Tab')
}
p.on('dialog',async d=>{console.log(d.message());await d.accept()})
const line='Na mata, a primeira luz se acende com o seu nome.'
try{
 if(!process.env.RELEASE_ONLY){
 await p.goto(pathToFileURL('dist/studio.html').href)
 await p.waitForFunction(()=>document.querySelector('#lab-panel')?.workspacePort?.snapshot().canEdit)
 await click('#ws-file');await click('#adv-example');await ready();console.log(await p.innerText('#adv-note'))
 await shot('01-cena');await click('[data-key=guide]');await shot('02-guia')
 await save('save','original.json')
 await save('publish','original.html')
 await act('movie');await set('recordings/v0/3',line);await shot('03-planos')
 await act('done');await act('graph');await shot('04-arvore')
 await act('edit:0');await act('cue');await p.selectOption('[data-field="regions/0/cues/0/when"]','item:0')
 await set('regions/0/cues/0/line','Acendeu a primeira chama, {n}.')
 await shot('05-efeito');await act('done')
 await save('save','alterado.json')
 const d=await get('alterado');assert.equal(d.regions[0].cues[0].when,'item:0');assert.equal(d.recordings.v0[3],line)
 await click('#ws-file')
 const [chooser]=await Promise.all([p.waitForEvent('filechooser'),click('#lab-open')])
 await chooser.setFiles(out+'alterado.json');await p.waitForTimeout(900);await ready()
 await click('[data-key=guide]');await act('movie')
 assert.equal(await p.inputValue('[data-field="recordings/v0/3"]'),line)
 await set('recordings/v0/3',line+' Volte.')
 await click('#lab-play')
 const f=p.frameLocator('#adv-player')
 await f.getByText('Campanha',{exact:true}).first().waitFor()
 await shot('06-play');await click('#ws-stop')
 assert.equal(await p.inputValue('[data-field="recordings/v0/3"]'),line+' Volte.')
 assert.equal(await p.isDisabled('#lab-undo'),false)
 await save('save','retorno.json')
 await click('#lab-undo');await ready();await save('save','reaberto.json')
 assert.deepEqual(await get('reaberto'),d)
 await save('publish','alterado.html')
 await p.close()
 await browser.close()
 browser=await launch()
 }else await p.close()
 const q=await newNativeAudioPage(browser,{offline:true,viewport:{width:1000,height:640},deviceScaleFactor:.65});watch(q)
 await q.addInitScript(()=>Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true}))
 console.log('Jogo publicado')
 await q.goto(pathToFileURL(out+'alterado.html').href)
 await q.getByText('Campanha',{exact:true}).first().click()
 await q.getByText('Iniciar campanha',{exact:true}).click()
 await q.waitForFunction(()=>document.querySelector('#loading').hidden&&!document.querySelector('#movie').hidden)
 const firstLine=await q.innerText('body')
 console.log('Legenda',firstLine.includes(line))
 assert.ok(firstLine.includes(line))
 await shot('07-voz',q);console.log('fala',await q.innerText('#movie'))
 if(await q.isVisible('#skip'))await q.locator('#skip').click();await q.waitForFunction(()=>!document.querySelector('#hud').hidden)
 await shot('08-jogo',q);assert.deepEqual(errors,[]);console.log('OK')
}catch(e){
 if(!p.isClosed()){console.log((await p.innerText('body')).slice(0,520));await shot('failure')}
 console.error(e.message.slice(0,650));process.exitCode=1
}finally{await browser.close()}
