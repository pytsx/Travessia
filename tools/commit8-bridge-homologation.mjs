// Ordinary production bridge entry and reload of the real persisted checkpoint.
// Existing completedCampaignFixture is authored save setup, not a bridge win.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {resolve,join} from 'node:path'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
import {completedCampaignFixture} from '../games/divina-comedia/tests/campaign-link-fixtures.mjs'
import {key} from '../games/divina-comedia/src/memoria.js'
const out=resolve(process.env.SNAP_DIR??'dist/commit8-bridge-proof');mkdirSync(out,{recursive:true})
const profile=completedCampaignFixture(0),k=key(profile.name,false),browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const page=await newNativeAudioPage(browser,{viewport:{width:860,height:520},offline:true,acceptDownloads:true}),errors=[],requests=[]
page.setDefaultTimeout(180000);page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
try{
 await page.addInitScript(({profile,k})=>{
  if(!localStorage.getItem(k)){localStorage.setItem('comedia.names',JSON.stringify([profile.name]));localStorage.setItem(k,JSON.stringify(profile));localStorage.setItem('comedia.settings',JSON.stringify({quality:0,vol:0,music:0,voices:false}))}
  Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
  window.bridgeMeter={frames:[],enabled:false,prior:null};const tick=t=>{const m=bridgeMeter;if(m.enabled){if(m.prior!==null&&m.frames.length<4096)m.frames.push(t-m.prior);m.prior=t}else m.prior=null;requestAnimationFrame(tick)};requestAnimationFrame(tick)
 },{profile,k})
 await page.goto(pathToFileURL(resolve(process.env.HOMOLOGATION_HTML??'dist/index.html')).href)
 assert.equal(await page.evaluate(()=>typeof window.lab),'undefined');assert.equal(new URL(page.url()).search,'')
 async function boot(){await page.getByRole('button',{name:'Campanha',exact:true}).click();await page.getByRole('button',{name:'Continuar · Selva Escura',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#loading').hidden);if(await page.locator('#skip').isVisible())await page.locator('#skip').click();await page.waitForFunction(()=>!document.querySelector('#hud').hidden)}
 const saved=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),k)
 await boot();await page.waitForFunction(()=>document.querySelector('#task').textContent.includes('Atravesse o arco'));console.log('Native bridge completed mission loaded')
 const before=await saved();assert.ok(!before.connection)
 await page.evaluate(()=>{bridgeMeter.enabled=true;bridgeMeter.prior=null})
 await page.keyboard.down('Shift');await page.keyboard.down('KeyW')
 try{await page.waitForFunction(()=>document.querySelector('#task').textContent.includes('Atravesse a ponte'),{},{timeout:180000})}
 finally{await page.keyboard.up('KeyW');await page.keyboard.up('Shift')}
 const values=await page.evaluate(()=>{bridgeMeter.enabled=false;return [...bridgeMeter.frames]})
 const sorted=[...values].sort((a,b)=>a-b),q=p=>sorted[Math.ceil(p*sorted.length)-1]??null
 const entered=await saved();assert.equal(entered.chapter,0);assert.equal(entered.connection.id,'selva-aqueronte');assert.equal(entered.connection.checkpoint,'entry');assert.deepEqual(entered.connection.defeated,[])
 assert.ok(await page.locator('#loading').isHidden());console.log('Native bridge checkpoint entered',JSON.stringify(entered.connection))
 if(process.env.HOMOLOGATION_PHOTOS==='1')await page.screenshot({path:join(out,'01-native-entry.png')})
 const download=page.waitForEvent('download');await page.keyboard.press('F9');await (await download).saveAs(join(out,'default-f9.json'))
 const diagnostic=JSON.parse(readFileSync(join(out,'default-f9.json'),'utf8'))
 await page.reload();await boot()
 await page.waitForFunction(()=>document.querySelector('#task').textContent.includes('Atravesse a ponte'))
 const reopened=await saved();assert.equal(reopened.connection.id,entered.connection.id);assert.equal(reopened.connection.checkpoint,'entry');assert.deepEqual(reopened.connection.defeated,entered.connection.defeated);assert.equal(reopened.chapter,0);assert.equal(reopened.kills,entered.kills);assert.equal(reopened.deaths,entered.deaths)
 if(process.env.HOMOLOGATION_PHOTOS==='1')await page.screenshot({path:join(out,'02-native-reopen.png')})
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
 const report={production:true,viewport:[860,520],software:'SwiftShader wall rAF',before,entered,reopened,phase:{name:'ordinary-walk-to-bridge',n:values.length,p50:q(.5),p95:q(.95),p99:q(.99),raw:values},diagnostic:{frames:diagnostic.frames,last:diagnostic.last,heapBytes:diagnostic.heapBytes},errors,requests}
 writeFileSync(join(out,'proof.json'),JSON.stringify(report,null,2));console.log('Production checkpoint entry/reload PASS',JSON.stringify({checkpoint:reopened.connection,phase:{...report.phase,raw:undefined}}))
}catch(error){
 const state=await page.evaluate(k=>({task:document.querySelector('#task')?.textContent,loading:document.querySelector('#loading')?.hidden,hud:document.querySelector('#hud')?.hidden,save:JSON.parse(localStorage.getItem(k)||'null')}),k).catch(()=>null)
 console.error('Native bridge failure',JSON.stringify({state,errors,requests}));writeFileSync(join(out,'failure.json'),JSON.stringify({state,errors,requests},null,2))
 throw error
}finally{await browser.close()}
