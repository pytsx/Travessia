import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {blank,validate} from '../world.js'
import {authorChapter} from '../authoring/chapters.js'
import {landscape} from '../authoring/landscape.js'
import {campaignData,checkCampaign,sceneDoc} from '../campaign.js'
import {publishedSnapshot} from '../../tools/studio-published-test.mjs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {mkdir,readFile,writeFile} from 'node:fs/promises'

const initial=blank(),edit=(type,extra={})=>authorChapter(initial,{type,id:'duas-pontes',title:'Dois vales',chapter:'Primeira margem',...extra})
const reach=(z,reward)=>({when:'reach',title:'Cruzar',x:0,z,radius:1.5,reward})
landscape(initial,'river',{width:6,biome:'dark-forest',amplitude:6})
edit('start');edit('mission',{mission:reach(initial.playerSpawn.z-20,'A')})
edit('append',{chapter:'Segunda margem',location:'bridge'})
edit('mission',{chapter:'Segunda margem',mission:reach(initial.playerSpawn.z-10,'B')})
validate(initial);checkCampaign(campaignData(initial))
if(process.argv.includes('--validate-only')){console.log('VALID',JSON.stringify(initial));process.exit(0)}
const out=resolve(process.env.MULTI_BRIDGE_DIR??'dist/multiple-bridges-proof')
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output'],timeout:180000})
const errors=[],requests=[],receipt={};let stage='setup',page
async function open(file){
 const p=await browser.newPage({viewport:{width:1280,height:720},offline:true,acceptDownloads:true})
 page=p;p.setDefaultTimeout(120000);p.on('pageerror',e=>errors.push(e.message));p.on('crash',()=>errors.push('page crash'));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
 await p.goto(pathToFileURL(resolve(file)).href);return p
}
const download=async(p,selector)=>(await Promise.all([p.waitForEvent('download'),p.click(selector)]))[0]
const save=async(p,name)=>{const file=join(out,name);await(await download(p,'#lab-save')).saveAs(file);return JSON.parse(await readFile(file,'utf8'))}
const snapshot=(p,name)=>p.screenshot({path:join(out,name+'.png')})
const check=async(p)=>{for(const id of ['#story-error','#story-bridge-error'])assert.equal(await p.locator(id).evaluate(n=>n.value),'')}
const input=async(p,s,v)=>p.fill(s,String(v))
const loaded=async(p,name,doc)=>{await p.setInputFiles('#lab-file',{name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await p.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.')}
async function append(p,title,location){
 await input(p,'#story-next',title);await p.selectOption('#story-location',location)
 await p.click('#story-append')
 await p.waitForFunction(t=>document.querySelector('#story-chapter').value===t||document.querySelector('#story-error').value||document.querySelector('#story-bridge-error').value,title,{polling:100})
 await check(p);assert.equal(await p.inputValue('#story-chapter'),title)
}
async function mission(p,title,reward){
 await input(p,'#story-quest',title);await input(p,'#story-reward',reward)
 await p.click('#story-save');await check(p)
}
const state=()=>{const m=document.querySelector('#lab-player-motion'),h=document.querySelector('#journey-hud');if(!m||m.hidden||!h||h.hidden)return null;return {x:+m.dataset.x,z:+m.dataset.z,tick:+m.dataset.tick,grounded:m.dataset.grounded==='true',water:+m.dataset.waterDepth,feet:+m.dataset.feetHeight,ground:+m.dataset.groundHeight,chapter:h.dataset.chapter,region:h.dataset.region,complete:h.dataset.complete==='true',hud:h.textContent}}
async function walk(p,source,target,label){
 stage='walk-'+label
 await p.focus('#lab-canvas')
 await p.keyboard.down('Shift');await p.keyboard.down('KeyW')
 let row
 try{
   // Numeric polling in the driver; host telemetry is read-only.
   const start=Date.now(),trace=[]
   while(Date.now()-start<180000){
    row=await p.evaluate(state)
    if(row){
     if(!trace.length||trace.at(-1).tick!==row.tick||trace.at(-1).chapter!==row.chapter)trace.push(row)
     if(target?row.chapter===target:row.complete)break
    }
    await new Promise(r=>setTimeout(r,100))
   }
   receipt[label]=trace
   assert.ok(row&&(target?row.chapter===target:row.complete),'chapter progression did not complete')
 }finally{await p.keyboard.up('KeyW');await p.keyboard.up('Shift')}
 await snapshot(p,label)
 const trace=receipt[label]
 assert.ok(trace.length>2)
 return trace
}
try{
 stage='load';const p=await open(process.env.STUDIO_HTML??'dist/studio.html');await p.waitForSelector('#ws:not([inert])');await p.click('#ws-panels')
 await loaded(p,'Primeiro-par.json',initial);await p.click('#ws-story');await p.waitForSelector('#lab-story:not([hidden])')
 stage='append-valley';await append(p,'Segundo vale','river-valley')
 const valley=await save(p,'novo-vale.json')
 assert.ok(valley.terrainProfile?.valley&&valley.riverCrossing&&!valley.bridgeCourse&&!valley.sceneSegments)
 await snapshot(p,'01-second-valley')
 await mission(p,'Atravesse o segundo vale','C')
 stage='append-bridge';await append(p,'Quarta margem','bridge')
 await mission(p,'Alcance a clareira','D')
 await p.click('#story-menu');await p.click('#story-check');await check(p)
 assert.match(await p.locator('#story-report').evaluate(n=>n.value),/2 ponte\(s\) contínua\(s\) e 1 corte\(s\)/)
 await snapshot(p,'02-four-chapters')
 await p.click('#lab-chapters button:first-child')
 const authored=await save(p,'dois-vales.json'),data=campaignData(authored),order=data.collection.order
 assert.deepEqual(data.document.transitions.map(t=>t.mode),['continuous','discrete','continuous'])
 stage='reopen';await loaded(p,'dois-vales.json',authored);assert.deepEqual(await save(p,'reaberto.json'),authored)
 stage='export';const html=join(out,'dois-vales.html');await(await download(p,'#lab-publish')).saveAs(html)
 await p.close()
 stage='offline';const q=await open(html);await q.waitForSelector('#lab-session-action-play:not([hidden])')
 const embedded=await publishedSnapshot(q,authored)
 await q.click('#lab-session-action-play');await q.waitForSelector('#journey-hud:not([hidden])')
 for(let i=0;i<4;i++){
  const trace=await walk(q,order[i],order[i+1],String(i+1)+'-passage')
  if(i===0||i===2){
   const center=sceneDoc(data.document,order[i]).world.bridgeCourse.center
   const middle=trace.filter(r=>r.chapter===order[i]&&Math.abs(r.z-center)<1&&Math.abs(r.x)<1)
   assert.ok(middle.length>=1&&middle.every(r=>r.grounded&&r.water===0&&Math.abs(r.feet-r.ground)<.08),'no real dry ground contact on bridge deck')
   for(let j=1;j<trace.length;j++){const a=trace[j-1],b=trace[j];assert.ok(b.tick>=a.tick&&Math.hypot(b.x-a.x,b.z-a.z)<=(b.tick-a.tick)*8/60+.09,'unexpected cut on continuous bridge')}
   assert.ok(trace.some(r=>r.chapter===order[i+1]&&r.grounded),'no real destination support')
  }
 }
 assert.match(await q.locator('#journey-hud').textContent(),/Inventário · A · B · C · D/)
 await publishedSnapshot(q,authored,embedded)
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
 await writeFile(join(out,'receipt.json'),JSON.stringify({passed:true,...receipt,errors,requests},null,2)+'\n')
 console.log('Native Studio second valley authoring, two real bridge crossings + one explicit cut, offline PASS')
}catch(error){
 const ui=await page?.evaluate(()=>({hud:document.querySelector('#journey-hud')?.textContent,motion:{...document.querySelector('#lab-player-motion')?.dataset},status:document.querySelector('#lab-status')?.textContent,storyError:document.querySelector('#story-error')?.value,bridgeError:document.querySelector('#story-bridge-error')?.value})).catch(()=>null)
 await page?.screenshot({path:join(out,'failure.png')}).catch(()=>{})
 await writeFile(join(out,'receipt.json'),JSON.stringify({passed:false,stage,error:String(error),...receipt,errors,requests,ui},null,2)+'\n')
 throw error
}finally{await browser.close()}
